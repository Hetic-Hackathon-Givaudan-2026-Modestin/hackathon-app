import assert from 'node:assert/strict';
import { createHash, randomUUID, scryptSync } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import pg from 'pg';
import express from 'express';
import nodemailer from 'nodemailer';
import { projectsRouter } from '../dist/projects.js';
import { createClaudeScorer, createScorer, mockScorer } from '../dist/scoring.js';
import { retryNextProject, startEvaluationRetries } from '../dist/evaluationRetry.js';
import { chatRouter } from '../dist/chat.js';
import { initialMockState, mockChat } from '../dist/mockChat.js';
import { createGmailMailer, createOrderMailConfig, createResendMailer } from '../dist/orders.js';
import { importCatalogue, parseCatalogue } from '../dist/importCatalogue.js';
import { assertProductionSchema, validateProductionDatabaseUrl } from '../dist/productionMigration.js';
import { createDatabasePool } from '../dist/database.js';

const execFileAsync = promisify(execFile);

const catalogueHeader = 'ref;nom;famille;role;naturel;vegan;halal;casher;dosage_boisson_lactee;notes;profil_knowde';
const catalogueRow = 'TEST-1;"Arôme; fictif";Fraise;Arôme;True;False;True;True;0.1 %;;profil fictif';

test('chat simulé : reconnaît les variantes, les répétitions et demande une précision si nécessaire', () => {
  const state = initialMockState('boisson');
  const chat = (message, current = state) => mockChat({
    session_id: 'test', client: { name: '', company: '', sector: '', role: '' },
    message, trigger: 'chat', state: current,
  });
  assert.deepEqual(chat('Une boisson à la mangue, rafraîchissante, biologique et pour les enfants').patch, {
    saveur: 'mangue', emotion: 'fraîcheur', cible: 'enfants', contraintes: ['Bio'],
  });
  assert.equal(chat('Je veux un arôme citron vert').patch.saveur, 'citron vert');
  assert.equal(chat('une saveur fraies').patch.saveur, 'fraise');
  assert.deepEqual(chat('quelque chose de frais').patch, { emotion: 'fraîcheur' });
  assert.deepEqual(chat('pas de fraise ni de vanille, sans sucre').patch, { contraintes: ['Sans sucre'] });
  assert.deepEqual(chat('pas de saveur fraise, plutôt mangue').patch, { saveur: 'mangue' });
  const multiple = chat('fraise et citron');
  assert.equal(multiple.patch.saveur, undefined);
  assert.match(multiple.next_question, /saveur principale/);
  const repeat = chat('mangue', { ...state, saveur: 'mangue' });
  assert.deepEqual(repeat.patch, {});
  assert.match(repeat.reply, /déjà/);
  assert.deepEqual(chat('Quel est le prix ?').patch, {});
  assert.deepEqual(chat('Est-ce que la vanille est bio ?').patch, {});
  assert.match(chat('Est-ce que la vanille est bio ?').reply, /démonstration/);
});

test('le service e-mail utilise HTTPS et la clé de déduplication, et signale les refus', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'mail-id' }));
  const mailer = createResendMailer('test-key');
  const mail = { from: 'demo@example.com', to: 'client@example.com', subject: 'Test',
    html: '<p>Test</p>', text: 'Test', key: 'order/test/customer' };
  await mailer(mail);
  const [url, options] = send.mock.calls[0].arguments;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.headers['Idempotency-Key'], mail.key);
  assert.equal(JSON.parse(options.body).to, mail.to);
  send.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(mailer(mail), /HTTP 503/);
});

test('Gmail est explicite, réservé au local et exige une configuration complète', () => {
  const gmail = {
    NODE_ENV: 'development', ORDER_EMAIL_PROVIDER: 'gmail', GMAIL_USER: 'demo@example.com', GMAIL_APP_PASSWORD: 'test-password',
    ORDER_EMAIL_FROM: 'Demo <demo@example.com>', ORDER_EMAIL_TEAM: 'team@example.com',
  };
  assert.throws(() => createOrderMailConfig({ ...gmail, NODE_ENV: 'production' }), /réservé/);
  assert.throws(() => createOrderMailConfig({ ...gmail, GMAIL_APP_PASSWORD: '' }), /exige/);
  assert.throws(() => createOrderMailConfig({ ORDER_EMAIL_PROVIDER: 'inconnu' }), /resend ou gmail/);
  assert.equal(createOrderMailConfig({}), null);
  assert.equal(createOrderMailConfig(gmail).sender, gmail.ORDER_EMAIL_FROM);
});

test('Nodemailer transmet le mail et signale un refus SMTP', async (t) => {
  const createTransport = nodemailer.createTransport.bind(nodemailer);
  const messages = [];
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    socket.write('220 localhost test\r\n');
    let buffer = '';
    let data = false;
    let content = '';
    socket.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data) {
          if (line === '.') {
            messages.push(content);
            content = '';
            data = false;
            socket.write('250 Message accepted\r\n');
          } else content += `${line}\n`;
        } else if (line.startsWith('EHLO ')) socket.write('250 localhost\r\n');
        else if (line.startsWith('MAIL FROM:') || line.startsWith('RCPT TO:')) socket.write('250 OK\r\n');
        else if (line === 'DATA') { data = true; socket.write('354 Continue\r\n'); }
        else if (line === 'QUIT') socket.end('221 Bye\r\n');
        else socket.write('500 Unexpected command\r\n');
      }
    });
  });
  const port = await listen(server);
  const create = t.mock.method(nodemailer, 'createTransport', (options) =>
    createTransport({ ...options, host: '127.0.0.1', port, secure: false, auth: undefined, ignoreTLS: true }));
  try {
    const mailer = createGmailMailer('demo@example.com', 'test-password');
    await mailer({
      from: 'demo@example.com', to: 'client@example.com', subject: 'Demo',
      text: 'Récapitulatif', html: '<p>Bonjour</p>', key: 'test/customer',
    });
    assert.equal(create.mock.calls[0].arguments[0].host, 'smtp.gmail.com');
    assert.equal(create.mock.calls[0].arguments[0].port, 465);
    assert.equal(create.mock.calls[0].arguments[0].secure, true);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /<p>Bonjour<\/p>/);
    create.mock.mockImplementation(() => ({ sendMail: async () => ({ accepted: [], rejected: ['client@example.com'] }) }));
    await assert.rejects(createGmailMailer('demo@example.com', 'test-password')({
      from: 'demo@example.com', to: 'client@example.com', subject: 'Demo',
      text: 'Test', html: '<p>Test</p>', key: 'test/customer',
    }), /pas accepté/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('le catalogue d’arômes est protégé et applique uniquement les contraintes vérifiées', async () => {
  const projectId = '550e8400-e29b-41d4-a716-446655440000';
  const accessToken = 'a'.repeat(43);
  const tokenHash = createHash('sha256').update(accessToken).digest('hex');
  let projectStatus = 'accepted';
  let catalogueQuery;
  const db = {
    query: async (sql, values) => {
      if (sql.includes('SELECT status FROM projects')) {
        return { rows: projectStatus && values[1] === tokenHash ? [{ status: projectStatus }] : [] };
      }
      catalogueQuery = { sql, values };
      return { rows: [{
        ref: 'FRAISE-1', nom: 'Arôme fraise', famille: 'Fraise', role: 'Arôme',
        naturel: true, vegan: true, halal: null, casher: null, dosageBoissonLactee: 0.1, total: 15,
      }] };
    },
  };
  const app = express();
  app.use('/api', chatRouter(db, async () => { throw new Error('appel inattendu'); }));
  const server = http.createServer(app);
  const port = await listen(server);
  const url = `http://127.0.0.1:${port}/api/projects/${projectId}/aromas`;
  const request = (query, token = accessToken) => fetch(`${url}?${query}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  try {
    assert.equal((await request('flavor=Fraise', 'b'.repeat(43))).status, 401);
    assert.equal((await fetch(`${url}?flavor=Fraise`)).status, 401);
    assert.equal((await request('flavor=Fraise&flavor=Citron&flavor=Vanille&flavor=Menthe')).status, 400);
    projectStatus = 'rejected';
    assert.equal((await request('flavor=Fraise')).status, 403);
    projectStatus = 'accepted';
    const response = await request('flavor=Fraise&constraint=Vegan&constraint=Bio');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      aromas: [{
        ref: 'FRAISE-1', nom: 'Arôme fraise', famille: 'Fraise', role: 'Arôme',
        naturel: true, vegan: true, halal: null, casher: null, dosageBoissonLactee: 0.1,
      }],
      total: 15,
      unverifiedConstraints: ['Bio'],
    });
    assert.deepEqual(catalogueQuery.values.slice(0, 5), [['fraise'], false, true, false, false]);
    assert.match(catalogueQuery.sql, /vegan IS TRUE/);
    assert.match(catalogueQuery.sql, /LIMIT 12/);
    assert.equal(catalogueQuery.values.includes('Bio'), false);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('le catalogue fictif est réservé aux projets acceptés et ne vérifie aucune contrainte', async () => {
  const projectId = '550e8400-e29b-41d4-a716-446655440000';
  const token = 'a'.repeat(43);
  let status = 'accepted';
  const db = {
    query: async (sql) => {
      assert.match(sql, /SELECT status FROM projects/);
      return { rows: [{ status }] };
    },
  };
  const app = express();
  app.use('/api', chatRouter(db, async () => { throw new Error('appel inattendu'); }, false, true));
  const server = http.createServer(app);
  const port = await listen(server);
  const request = () => fetch(`http://127.0.0.1:${port}/api/projects/${projectId}/aromas?flavor=Fraise&flavor=Citron&constraint=Vegan`, {
    headers: { authorization: `Bearer ${token}` },
  });
  try {
    const response = await request();
    const result = await response.json();
    assert.equal(result.demo, true);
    assert.equal(result.total, 2);
    assert.deepEqual(result.unverifiedConstraints, ['Vegan']);
    assert.deepEqual(result.aromas.map((aroma) => aroma.famille), ['Fraise', 'Citron']);
    assert.ok(result.aromas.every((aroma) => aroma.vegan === null && aroma.nom.includes('fictif')));
    status = 'rejected';
    assert.equal((await request()).status, 403);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('la connexion Supabase utilise le schéma privé et exige TLS et son certificat', async () => {
  const env = {
    DATABASE_TARGET: 'supabase',
    SUPABASE_DATABASE_URL: 'postgresql://user:password@db.example/app?sslmode=verify-full',
    NODE_EXTRA_CA_CERTS: fileURLToPath(new URL('../package.json', import.meta.url)),
  };
  const db = createDatabasePool(env);
  assert.equal(db.options.options, '-c search_path=hackathon_private,pg_catalog');
  await db.end();
  assert.throws(() => createDatabasePool({ ...env, SUPABASE_DATABASE_URL: 'postgresql://user:password@db.example/app' }), /verify-full/);
  assert.throws(() => createDatabasePool({ ...env, SUPABASE_DATABASE_URL: '', DATABASE_URL: 'postgres://localhost/app' }), /SUPABASE_DATABASE_URL/);
  assert.throws(() => createDatabasePool({ ...env, NODE_EXTRA_CA_CERTS: '' }), /NODE_EXTRA_CA_CERTS/);
  assert.throws(() => createDatabasePool({ ...env, NODE_EXTRA_CA_CERTS: 'certificat-inexistant' }), /inaccessible/);
  assert.throws(() => createDatabasePool({ ...env, DATABASE_TARGET: 'invalide' }), /DATABASE_TARGET/);
});

test('la migration de production exige TLS vérifié et un schéma privé', async () => {
  validateProductionDatabaseUrl('postgresql://user:password@db.example/app?sslmode=verify-full');
  for (const url of [
    'postgresql://user:password@db.example/app',
    'postgresql://user:password@db.example/app?sslmode=require',
    'postgresql://user:password@db.example/app?sslmode=verify-full&sslmode=disable',
    'postgresql://user:password@db.example/app?sslmode=verify-full&options=unsafe',
  ]) {
    assert.throws(() => validateProductionDatabaseUrl(url), /DATABASE_URL/);
  }
  const safe = {
    schemas: ['hackathon_private', 'pg_catalog'],
    anon_exists: true,
    authenticated_exists: true,
    anon_access: false,
    authenticated_access: false,
    can_create: true,
  };
  const client = (state) => ({ query: async () => ({ rows: [state] }) });
  await assertProductionSchema(client(safe));
  for (const change of [
    { schemas: ['public', 'pg_catalog'] },
    { anon_exists: false },
    { anon_access: true },
    { authenticated_access: true },
    { can_create: false },
  ]) {
    await assert.rejects(assertProductionSchema(client({ ...safe, ...change })), /schéma/);
  }
});

test('import catalogue : validation du CSV et conservation des valeurs inconnues', () => {
  const rows = parseCatalogue(`\ufeff${catalogueHeader}\n${catalogueRow}\n`);
  assert.equal(rows[0].nom, 'Arôme; fictif');
  assert.equal(rows[0].vegan, false);
  assert.equal(rows[0].dosage_boisson_lactee, 0.1);
  assert.equal(rows[0].notes, null);
  assert.equal(parseCatalogue(`${catalogueHeader}\n${catalogueRow.replace('True;False', ';False')}`).at(0).naturel, null);
  assert.throws(() => parseCatalogue(`${catalogueHeader}\n${catalogueRow}\n${catalogueRow}`), /double/);
  assert.throws(() => parseCatalogue(`${catalogueHeader}\n${catalogueRow.replace('0.1 %', 'n/a')}`), /dosage invalide/);
  assert.throws(() => parseCatalogue(`${catalogueHeader}\n${catalogueRow.replace('True;False', 'inconnu;False')}`), /booléen invalide/);
  assert.throws(() => parseCatalogue('ref;nom\nTEST;test'), /colonnes CSV incorrectes/);
});

test('le scoring utilise un délai de 120 secondes et signale les erreurs', async (t) => {
  const project = {
    fullName: 'Test', company: 'Exemple', email: 'test@example.com',
    role: 'marketing', salesZone: 'europe', market: 'agro', quantity: 'small',
    positioning: 'mid', productType: 'boisson gazeuse', budgetPerKg: 5,
    annualVolumeKg: 100, projectStage: 'testing', launchTiming: '6-12-months',
    workedWithGivaudan: false, description: 'Un projet de démonstration.',
  };
  const timeout = t.mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('{"score":65}'));
  const score = createScorer('http://localhost:8000');
  assert.equal(await score(project), 65);
  assert.equal(await score({ ...project, annualVolumeKg: 100, positioning: 'entry' }), 55);
  assert.equal(await score({ ...project, annualVolumeKg: 5000, positioning: 'premium' }), 55);
  assert.equal(await score({ ...project, annualVolumeKg: 100, positioning: 'premium' }), 65);
  assert.equal(await score({ ...project, annualVolumeKg: 5000, positioning: 'mid' }), 65);
  assert.equal(await score({ ...project, annualVolumeKg: null, positioning: 'entry' }), 65);
  const firstRequest = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
  assert.equal(firstRequest.quantity, null);
  assert.equal(firstRequest.annualVolumeKg, 100);
  assert.equal(firstRequest.projectStage, 'Prototype');
  assert.equal(firstRequest.launchTiming, '6 à 12 mois');
  assert.equal('fullName' in firstRequest, false);
  assert.equal('email' in firstRequest, false);
  assert.equal('company' in firstRequest, false);
  assert.equal(JSON.parse(fetchMock.mock.calls.at(-1).arguments[1].body).annualVolumeKg, null);
  assert.equal(timeout.mock.calls[0].arguments[0], 120_000);
  fetchMock.mock.mockImplementation(async () => { throw new Error('Délai dépassé'); });
  await assert.rejects(score(project), /Délai dépassé/);
});

test('le scoring simulé accepte aussi les projets soumis à la pénalité provisoire', async () => {
  assert.equal(await mockScorer({ company: 'Exemple', annualVolumeKg: null, positioning: 'mid' }), 75);
  assert.equal(await mockScorer({ company: 'Exemple', annualVolumeKg: 100, positioning: 'entry' }), 65);
  assert.equal(await mockScorer({ company: 'Exemple', annualVolumeKg: 5000, positioning: 'premium' }), 65);
  assert.equal(await mockScorer({ company: ' Kwnode ', annualVolumeKg: null, positioning: 'mid' }), 40);
  assert.equal(await mockScorer({ company: 'Knowde', annualVolumeKg: null, positioning: 'mid' }), 40);
});

test('le scoring data traduit les choix sans inventer les anciennes réponses ambiguës', async (t) => {
  const project = {
    fullName: 'Test', company: 'Exemple', email: 'test@example.com',
    role: 'marketing', salesZone: 'europe', market: 'agro', quantity: 'medium',
    positioning: 'mid', productType: 'boisson', budgetPerKg: 5,
    annualVolumeKg: 500, projectStage: 'idea', launchTiming: 'under-3-months',
    workedWithGivaudan: false, description: 'Un projet de démonstration.',
  };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('{"score":65}'));
  const score = createScorer('http://localhost:8000');
  for (const [input, expected] of [
    ['idea', 'Idée'], ['research-development', 'Recherche et développement'],
    ['testing', 'Prototype'], ['validation', 'Validation'],
    ['industrialisation', 'Industrialisation'], ['unknown', null],
  ]) {
    await score({ ...project, projectStage: input });
    assert.equal(JSON.parse(fetchMock.mock.calls.at(-1).arguments[1].body).projectStage, expected);
  }
  for (const [input, expected] of [
    ['under-3-months', 'Moins de 3 mois'], ['3-6-months', '3 à 6 mois'],
    ['6-12-months', '6 à 12 mois'], ['over-12-months', 'Plus de 12 mois'],
    ['1-2-years', 'Plus de 12 mois'], ['over-2-years', 'Plus de 12 mois'], ['unknown', null],
  ]) {
    await score({ ...project, launchTiming: input });
    assert.equal(JSON.parse(fetchMock.mock.calls.at(-1).arguments[1].body).launchTiming, expected);
  }
  const before = fetchMock.mock.calls.length;
  for (const projectStage of ['development', 'ready', 'launched']) {
    await assert.rejects(score({ ...project, projectStage }), /clarification nécessaire/);
  }
  await assert.rejects(score({ ...project, launchTiming: 'under-6-months' }), /clarification nécessaire/);
  assert.equal(fetchMock.mock.calls.length, before);
});

test('le scoring Claude envoie les seuls critères et lit le JSON du modèle', async (t) => {
  const project = {
    fullName: 'Test', company: 'Exemple', email: 'test@example.com',
    role: 'marketing', salesZone: 'europe', market: 'agro', quantity: 'small',
    positioning: 'mid', productType: 'boisson gazeuse', budgetPerKg: 5,
    annualVolumeKg: 100, projectStage: 'testing', launchTiming: '6-12-months',
    workedWithGivaudan: false, description: 'Un projet de démonstration.',
  };
  const replies = ['{"score": 72}', '```json\n{"score": 72}\n```'];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.equal(_url, 'https://api.anthropic.com/v1/messages');
    assert.equal(init.headers['x-api-key'], 'claude-key');
    assert.equal(init.headers['anthropic-version'], '2023-06-01');
    const body = JSON.parse(init.body);
    const criteria = JSON.parse(body.messages[0].content);
    assert.equal('fullName' in criteria, false);
    assert.equal('email' in criteria, false);
    assert.equal('company' in criteria, false);
    assert.equal(body.model, 'test-model');
    return new Response(JSON.stringify({ content: [{ type: 'text', text: replies.shift() }] }));
  });
  const score = createClaudeScorer('claude-key', 'test-model');
  assert.equal(await score(project), 72);
  assert.equal(await score(project), 72);
  assert.equal(fetchMock.mock.calls.length, 2);
});

test('le scoring Claude réessaie les indisponibilités temporaires et signale les autres erreurs', async (t) => {
  const project = {
    fullName: 'Test', company: 'Exemple', email: 'test@example.com',
    role: 'marketing', salesZone: 'europe', market: 'agro', quantity: 'small',
    positioning: 'mid', productType: 'boisson gazeuse', budgetPerKg: 5,
    annualVolumeKg: 100, projectStage: 'testing', launchTiming: '6-12-months',
    workedWithGivaudan: false, description: 'Un projet de démonstration.',
  };
  const statuses = [503, 529, 200, 503, 503, 503, 401];
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    const status = statuses.shift();
    return new Response(status === 200 ? JSON.stringify({
      content: [{ type: 'text', text: '{"score": 72}' }],
    }) : '', { status });
  });
  const score = createClaudeScorer('claude-key', 'test-model');

  assert.equal(await score(project), 72);
  assert.equal(fetchMock.mock.calls.length, 3);
  await assert.rejects(score(project), /Claude scoring : HTTP 503/);
  assert.equal(fetchMock.mock.calls.length, 6);
  await assert.rejects(score(project), /Claude scoring : HTTP 401/);
  assert.equal(fetchMock.mock.calls.length, 7);
});

test('le mode démo accepte sans scoring et ne modifie pas le comportement normal', async () => {
  const project = {
    fullName: 'Test', company: 'Exemple', email: 'test@example.com',
    role: 'marketing', salesZone: 'europe', market: 'agro',
    positioning: 'mid', productType: 'boisson gazeuse', budgetPerKg: 5,
    annualVolumeKg: 100, projectStage: 'testing', launchTiming: '6-12-months',
    workedWithGivaudan: false,
  };
  for (const demoMode of [true, false]) {
    let saved;
    let scoringCalls = 0;
    const db = { query: async (_sql, values) => {
      saved = values;
      return { rows: [{ id: 'test', status: values[16] }] };
    } };
    const app = express();
    app.use(express.json());
    app.use('/api', projectsRouter(db, async () => { scoringCalls++; return 40; }, demoMode));
    const server = http.createServer(app);
    const port = await listen(server);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project),
      });
      assert.equal(response.status, 201);
      const body = await response.json();
      assert.equal(body.status, demoMode ? 'accepted' : 'rejected');
      assert.equal(body.demoMode, demoMode ? true : undefined);
      assert.equal(scoringCalls, demoMode ? 0 : 1);
      assert.equal(saved[17], demoMode ? null : 40);
      assert.equal(saved[18], demoMode ? null : 'score');
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
});

test('un score simulé est marqué lors de la création du projet', async () => {
  const project = {
    fullName: 'Test', company: 'Exemple', email: 'test@example.com',
    role: 'marketing', salesZone: 'europe', market: 'agro',
    positioning: 'entry', productType: 'boisson', budgetPerKg: 5,
    annualVolumeKg: 100, projectStage: 'testing', launchTiming: '6-12-months',
    workedWithGivaudan: false,
  };
  let saved;
  const db = { query: async (_sql, values) => {
    saved = values;
    return { rows: [{ id: 'test', status: values[16] }] };
  } };
  const app = express();
  app.use(express.json());
  app.use('/api', projectsRouter(db, mockScorer, false, true));
  const server = http.createServer(app);
  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/projects`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(project),
    });
    const body = await response.json();
    assert.equal(body.status, 'accepted');
    assert.equal(body.score, 65);
    assert.equal(body.scoreSimulated, true);
    assert.equal(saved[19], true);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

async function availablePort() {
  const server = net.createServer();
  const port = await listen(server);
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForApi(url, child, output) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`L'API s'est arrêtée avant de démarrer : ${output()}`);
    }
    try {
      const response = await fetch(`${url}/api/health`);
      if (response.ok) return;
    } catch {
      // L'API peut ne pas encore écouter pendant son démarrage.
    }
    await delay(100);
  }
  throw new Error(`Délai de démarrage de l'API dépassé : ${output()}`);
}

test('API : base PostgreSQL et service IA simulé', { timeout: 60000 }, async (t) => {
  assert.ok(process.env.DATABASE_URL, 'DATABASE_URL est requis pour les tests');
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  let mock;
  let scoring;
  let child;
  let schemaCreated = false;
  let output = '';

  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    schemaCreated = true;
    const databaseUrl = new URL(process.env.DATABASE_URL);
    databaseUrl.searchParams.set('options', `-c search_path=${schema}`);
    const db = new pg.Pool({ connectionString: databaseUrl.toString() });
    try {
      const sql = await readFile(new URL('../../db/init/001-schema.sql', import.meta.url), 'utf8');
      await db.query(sql);
      await db.query("INSERT INTO questions (question, answer) VALUES ('existant', 'conservé')");
      const projectsMigration = await readFile(new URL('../../db/migrations/003-projects.sql', import.meta.url), 'utf8');
      await db.query(projectsMigration);
      const legacy = await db.query(`INSERT INTO projects
        (access_token_hash, full_name, company, role, email, sales_zone, market,
         quantity, positioning, worked_with_givaudan, description, status)
        VALUES ('ancien-test', 'Test', 'Test', 'marketing', 'test@example.fr',
          'europe', 'agro', 'medium', 'mid', false, 'Test', 'pending') RETURNING id`);
      for (let i = 0; i < 2; i++) {
        await execFileAsync(process.execPath, ['dist/migrate.js'], {
          cwd: new URL('..', import.meta.url),
          env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
        });
      }
      const preserved = await db.query('SELECT question, answer FROM questions');
      assert.deepEqual(preserved.rows, [{ question: 'existant', answer: 'conservé' }]);
      await db.query('BEGIN');
      try {
        await db.query('DROP TABLE questions');
        await db.query(await readFile(new URL('../../db/migrations/009-questions.sql', import.meta.url), 'utf8'));
        await db.query("INSERT INTO questions (question, answer) VALUES ('nouveau', 'réponse')");
      } finally {
        await db.query('ROLLBACK');
      }
      await db.query('DELETE FROM questions');
      const legacyId = legacy.rows[0].id;
      const scheduled = await db.query('SELECT evaluation_retry_at FROM projects WHERE id = $1', [legacyId]);
      assert.ok(scheduled.rows[0].evaluation_retry_at);
      await db.query('UPDATE projects SET evaluation_retry_at = NULL WHERE id = $1', [legacyId]);
      await db.query(await readFile(new URL('../../db/migrations/006-project-evaluation-retry.sql', import.meta.url), 'utf8'));
      const unchanged = await db.query('SELECT evaluation_retry_at FROM projects WHERE id = $1', [legacyId]);
      assert.equal(unchanged.rows[0].evaluation_retry_at, null);
      assert.equal(await importCatalogue(db, `${catalogueHeader}\n${catalogueRow}`), 1);
      assert.equal(await importCatalogue(db, `${catalogueHeader}\n${catalogueRow.replace('Fraise', 'Citron')}`), 1);
      const imported = await db.query('SELECT ref, nom, famille, vegan, dosage_boisson_lactee FROM knowde_catalogue');
      assert.equal(imported.rows.length, 1);
      assert.equal(imported.rows[0].famille, 'Citron');
      assert.equal(imported.rows[0].vegan, false);
      assert.equal(Number(imported.rows[0].dosage_boisson_lactee), 0.1);
      await assert.rejects(importCatalogue(db, `${catalogueHeader}\n${catalogueRow}\n${catalogueRow}`), /double/);
      assert.equal((await db.query('SELECT famille FROM knowde_catalogue')).rows[0].famille, 'Citron');
      await db.query("UPDATE projects SET evaluation_retry_at = now() - interval '1 second' WHERE id = $1", [legacyId]);
      const restarted = new pg.Pool({ connectionString: databaseUrl.toString() });
      const stop = startEvaluationRetries(restarted, async () => 70);
      try {
        for (let attempt = 0; attempt < 50; attempt++) {
          const current = await db.query('SELECT status FROM projects WHERE id = $1', [legacyId]);
          if (current.rows[0].status === 'accepted') break;
          await delay(50);
        }
      } finally {
        stop();
        await restarted.end();
      }
      const recovered = await db.query('SELECT status, evaluation_auto_attempts FROM projects WHERE id = $1', [legacyId]);
      assert.equal(recovered.rows[0].status, 'accepted');
      assert.equal(recovered.rows[0].evaluation_auto_attempts, 1);
    } finally {
      await db.end();
    }

    const requests = [];
    let failAi = false;
    mock = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      requests.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        body: JSON.parse(Buffer.concat(chunks).toString()),
      });
      res.setHeader('content-type', 'application/json');
      if (failAi) {
        res.writeHead(503);
        res.end(JSON.stringify({ error: 'Service indisponible' }));
        return;
      }
      res.end(JSON.stringify({ choices: [{ message: { content: 'Paris.' } }] }));
    });
    const mockPort = await listen(mock);
    const scoringRequests = [];
    const chatRequests = [];
    let chatFailure = false;
    let malformedChat = false;
    let scoringResponse = { status: 200, body: { score: 80 } };
    scoring = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (req.url === '/ask') {
        chatRequests.push({
          authorization: req.headers.authorization,
          body: JSON.parse(Buffer.concat(chunks).toString()),
        });
        res.setHeader('content-type', 'application/json');
        if (chatFailure) {
          res.writeHead(503);
          res.end(JSON.stringify({ error: 'indisponible' }));
        } else if (malformedChat) {
          res.end(JSON.stringify({ conversation_id: 123, answer: '' }));
        } else {
          res.end(JSON.stringify({
            conversation_id: chatRequests.at(-1).body.conversation_id ?? 123,
            answer: 'Quel parfum souhaitez-vous ?',
          }));
        }
        return;
      }
      scoringRequests.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        body: JSON.parse(Buffer.concat(chunks).toString()),
      });
      res.setHeader('content-type', 'application/json');
      res.writeHead(scoringResponse.status);
      res.end(JSON.stringify(scoringResponse.body));
    });
    const scoringPort = await listen(scoring);
    const port = await availablePort();
    const apiUrl = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ['dist/index.js'], {
      cwd: new URL('..', import.meta.url),
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl.toString(),
        DATABASE_TARGET: 'local',
        AI_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
        AI_MODEL: 'test-model',
        AI_API_KEY: 'test-key',
        SCORING_BASE_URL: `http://127.0.0.1:${scoringPort}/`,
        SCORING_API_KEY: 'scoring-key',
        SCORING_PROVIDER: '',
        ANTHROPIC_API_KEY: '',
        DEMO_ACCEPT_PROJECTS: 'false',
        CHAT_PROVIDER: '',
        PORT: String(port),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (data) => { output += data.toString(); });
    child.stderr.on('data', (data) => { output += data.toString(); });
    await waitForApi(apiUrl, child, () => output);

    await t.test('vérifie la connexion à la base', async () => {
      const response = await fetch(`${apiUrl}/api/health`);
      const data = await response.json();
      assert.equal(response.status, 200);
      assert.equal(data.status, 'ok');
      assert.match(data.db, /PostgreSQL/);
    });

    const registration = {
      fullName: '  Camille Exemple  ',
      email: '  Camille@Exemple.fr ',
      company: ' Exemple ',
      sector: 'flavors',
      role: 'rd',
      password: 'mot-de-passe-test',
    };
    const register = (body) => fetch(`${apiUrl}/api/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    await t.test('crée un compte avec un mot de passe haché', async () => {
      const response = await register(registration);
      assert.equal(response.status, 201);
      const user = await response.json();
      assert.equal(user.fullName, 'Camille Exemple');
      assert.equal(user.email, 'camille@exemple.fr');
      assert.equal(user.company, 'Exemple');
      assert.ok(user.id);
      assert.ok(user.createdAt);
      assert.equal('password' in user, false);
      assert.equal('password_hash' in user, false);

      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      try {
        const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
        const [algorithm, n, r, p, salt, hash] = rows[0].password_hash.split('$');
        assert.equal(algorithm, 'scrypt');
        const actual = scryptSync(registration.password, Buffer.from(salt, 'hex'), 64, {
          N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
        });
        assert.equal(actual.toString('hex'), hash);
        assert.notEqual(rows[0].password_hash, registration.password);
      } finally {
        await db.end();
      }
    });

    await t.test('refuse un email déjà utilisé même avec une casse différente', async () => {
      const response = await register({ ...registration, email: 'CAMILLE@EXEMPLE.FR' });
      assert.equal(response.status, 409);
      assert.deepEqual(await response.json(), { error: 'Cette adresse email est déjà utilisée.' });
    });

    await t.test('refuse les données invalides', async () => {
      for (const value of [
        null,
        { ...registration, email: 'invalide' },
        { ...registration, fullName: ' ' },
        { ...registration, company: '' },
        { ...registration, sector: 'inconnu' },
        { ...registration, role: 'inconnu' },
        { ...registration, password: 'court' },
        { ...registration, password: 'x'.repeat(257) },
        { ...registration, email: 123 },
      ]) {
        const response = await register(value);
        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), { error: "Les informations d'inscription sont invalides." });
      }
      const malformed = await fetch(`${apiUrl}/api/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{',
      });
      assert.equal(malformed.status, 400);
      assert.deepEqual(await malformed.json(), { error: "Les informations d'inscription sont invalides." });
    });

    await t.test('empêche deux inscriptions simultanées pour le même email', async () => {
      const body = { ...registration, email: 'nouveau@exemple.fr' };
      const responses = await Promise.all([register(body), register(body)]);
      assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
    });

    const login = (body, cookie) => fetch(`${apiUrl}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
    const session = (cookie) => fetch(`${apiUrl}/api/session`, {
      headers: cookie ? { cookie } : {},
    });
    const logout = (cookie) => fetch(`${apiUrl}/api/session`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', cookie },
      body: '{}',
    });
    let cookie;

    await t.test('refuse les identifiants invalides sans révéler si le compte existe', async () => {
      const wrong = await login({ email: registration.email, password: 'incorrect' });
      const missing = await login({ email: 'absent@example.fr', password: 'incorrect' });
      assert.equal(wrong.status, 401);
      assert.equal(missing.status, 401);
      assert.deepEqual(await wrong.json(), await missing.json());
      assert.equal((await session()).status, 401);
    });

    await t.test('connecte, crée une session de 12 h et retourne le profil', async () => {
      const response = await login({ email: registration.email, password: registration.password });
      assert.equal(response.status, 204);
      const setCookie = response.headers.get('set-cookie');
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Strict/i);
      assert.match(setCookie, /Max-Age=43200/i);
      cookie = setCookie.split(';')[0];
      const profile = await session(cookie);
      assert.equal(profile.status, 200);
      assert.equal(profile.headers.get('cache-control'), 'no-store');
      const user = await profile.json();
      assert.equal(user.email, 'camille@exemple.fr');
      assert.equal(user.fullName, 'Camille Exemple');
      assert.equal('password_hash' in user, false);
      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      try {
        const { rows } = await db.query('SELECT token_hash, expires_at, created_at FROM user_sessions');
        assert.equal(rows.length, 1);
        assert.notEqual(rows[0].token_hash, cookie.split('=')[1]);
        const duration = rows[0].expires_at - rows[0].created_at;
        assert.ok(duration > 43199000 && duration <= 43200000);
      } finally {
        await db.end();
      }
    });

    await t.test('renouvelle la session et invalide l’ancien cookie', async () => {
      const previous = cookie;
      const response = await login({ email: registration.email, password: registration.password }, previous);
      assert.equal(response.status, 204);
      cookie = response.headers.get('set-cookie').split(';')[0];
      assert.notEqual(cookie, previous);
      assert.equal((await session(previous)).status, 401);
      assert.equal((await session(cookie)).status, 200);
    });

    await t.test('refuse les requêtes de déconnexion cross-site', async () => {
      const response = await fetch(`${apiUrl}/api/session`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', cookie },
        body: '{}',
      });
      assert.equal(response.status, 403);
      assert.equal((await session(cookie)).status, 200);
    });

    await t.test('déconnecte et invalide le cookie côté serveur', async () => {
      const response = await logout(cookie);
      assert.equal(response.status, 204);
      assert.match(response.headers.get('set-cookie'), /Expires=/i);
      assert.equal((await session(cookie)).status, 401);
    });

    await t.test('refuse une session expirée', async () => {
      const response = await login({ email: registration.email, password: registration.password });
      cookie = response.headers.get('set-cookie').split(';')[0];
      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      try {
        await db.query("UPDATE user_sessions SET expires_at = now() - interval '1 second'");
      } finally {
        await db.end();
      }
      assert.equal((await session(cookie)).status, 401);
    });

    await t.test('limite les tentatives de connexion', async () => {
      for (let i = 0; i < 10; i++) {
        assert.equal((await login({ email: registration.email, password: 'incorrect' })).status, 401);
      }
      const response = await login({ email: registration.email, password: registration.password });
      assert.equal(response.status, 429);
      assert.ok(Number(response.headers.get('retry-after')) > 0);
    });

    await t.test('refuse une question vide sans appeler l’IA', async () => {
      const response = await fetch(`${apiUrl}/api/questions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: '  ' }),
      });
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: 'Question manquante' });
      assert.equal(requests.length, 0);
    });

    await t.test('enregistre et retrouve une réponse', async () => {
      const response = await fetch(`${apiUrl}/api/questions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: '  Capitale ?  ' }),
      });
      assert.equal(response.status, 201);
      const saved = await response.json();
      assert.equal(saved.question, 'Capitale ?');
      assert.equal(saved.answer, 'Paris.');
      assert.deepEqual(requests[0], {
        method: 'POST',
        url: '/v1/chat/completions',
        authorization: 'Bearer test-key',
        body: {
          model: 'test-model',
          messages: [{ role: 'user', content: 'Capitale ?' }],
        },
      });

      const list = await fetch(`${apiUrl}/api/questions`);
      assert.equal(list.status, 200);
      const rows = await list.json();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].id, saved.id);
      assert.equal(rows[0].answer, 'Paris.');
    });

    await t.test('ne sauvegarde rien si le service IA échoue', async () => {
      failAi = true;
      const response = await fetch(`${apiUrl}/api/questions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: 'Autre question' }),
      });
      assert.equal(response.status, 500);
      const list = await fetch(`${apiUrl}/api/questions`);
      assert.equal((await list.json()).length, 1);
    });

    const project = {
      fullName: ' Camille Exemple ',
      company: 'Exemple SA',
      role: 'marketing',
      email: 'Camille@Exemple.fr',
      salesZone: 'europe',
      market: 'perfume',
      productType: "parfum d'intérieur",
      budgetPerKg: 5,
      annualVolumeKg: 75,
      positioning: 'premium',
      projectStage: 'testing',
      launchTiming: '6-12-months',
      workedWithGivaudan: false,
    };
    const createProject = (body) => fetch(`${apiUrl}/api/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const readProject = (id, token) => fetch(`${apiUrl}/api/projects/${id}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    const projectRow = async (id) => {
      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      try {
        return (await db.query('SELECT * FROM projects WHERE id = $1', [id])).rows[0];
      } finally {
        await db.end();
      }
    };

    await t.test('conserve le marqueur de simulation après rechargement du projet', async () => {
      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      const app = express();
      app.use(express.json());
      app.use('/api', projectsRouter(db, mockScorer, false, true));
      const server = http.createServer(app);
      const port = await listen(server);
      try {
        const createdResponse = await fetch(`http://127.0.0.1:${port}/api/projects`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(project),
        });
        const created = await createdResponse.json();
        assert.equal(createdResponse.status, 201);
        assert.equal(created.scoreSimulated, true);
        const response = await fetch(`http://127.0.0.1:${port}/api/projects/${created.id}`, {
          headers: { authorization: `Bearer ${created.accessToken}` },
        });
        const restored = await response.json();
        assert.equal(restored.scoreSimulated, true);
        assert.equal(restored.score, 75);
      } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        await db.end();
      }
    });

    await t.test('accepte un projet dont le score dépasse le seuil de 60', async () => {
      scoringResponse = { status: 200, body: { score: 65 } };
      const response = await createProject(project);
      assert.equal(response.status, 201);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const created = await response.json();
      assert.equal(created.status, 'accepted');
      assert.equal(created.score, 65);
      assert.ok(created.accessToken.length >= 40);
      assert.deepEqual(Object.keys(created).sort(), ['accessToken', 'id', 'score', 'status']);

      const call = scoringRequests.at(-1);
      assert.equal(call.url, '/score');
      assert.equal(call.authorization, 'Bearer scoring-key');
      assert.equal(call.body.market, 'perfume');
      assert.equal(call.body.productType, "parfum d'intérieur");
      assert.equal(call.body.budgetPerKg, 5);
      assert.equal(call.body.annualVolumeKg, 75);
      assert.equal(call.body.quantity, null);
      assert.equal(call.body.projectStage, 'Prototype');
      assert.equal(call.body.launchTiming, '6 à 12 mois');
      assert.match(call.body.description, /Volume annuel d'arôme acheté : 75 kg\/an/);
      assert.equal(call.body.workedWithGivaudan, false);
      assert.equal('email' in call.body, false);
      assert.equal('fullName' in call.body, false);
      assert.equal('company' in call.body, false);

      const row = await projectRow(created.id);
      assert.equal(row.score, 65);
      assert.equal(row.decision_reason, 'score');
      assert.equal(row.email, 'camille@exemple.fr');
      assert.equal(row.product_type, "parfum d'intérieur");
      assert.equal(Number(row.budget_per_kg), 5);
      assert.equal(Number(row.annual_volume_kg), 75);
      assert.notEqual(row.access_token_hash, created.accessToken);
      assert.ok(row.decided_at);
    });

    await t.test('refuse un projet dont le score est inférieur à 60', async () => {
      scoringResponse = { status: 200, body: { score: 59 } };
      const created = await (await createProject(project)).json();
      assert.equal(created.status, 'rejected');
      assert.equal(created.score, 59);
      assert.equal((await projectRow(created.id)).score, 59);
    });

    await t.test('applique la pénalité provisoire faible volume et entrée de gamme', async () => {
      scoringResponse = { status: 200, body: { score: 66 } };
      const created = await (await createProject({
        ...project, annualVolumeKg: 100, positioning: 'entry',
      })).json();
      assert.equal(created.status, 'rejected');
      assert.equal(created.score, 56);
      assert.equal((await projectRow(created.id)).score, 56);
    });

    await t.test('valide directement un client existant sans appeler le scoring', async () => {
      const before = scoringRequests.length;
      const created = await (await createProject({
        ...project, workedWithGivaudan: true, annualVolumeKg: null, budgetPerKg: null,
      })).json();
      assert.equal(created.status, 'accepted');
      assert.equal(created.score, null);
      assert.equal(scoringRequests.length, before);
      const row = await projectRow(created.id);
      assert.equal(row.decision_reason, 'existing-client');
      assert.equal(row.score, null);
      assert.equal(row.quantity, 'medium');
      assert.equal(row.annual_volume_kg, null);
      assert.equal(row.budget_per_kg, null);
    });

    await t.test('conserve le projet en attente si le scoring échoue', async () => {
      for (const failure of [
        { status: 503, body: { error: 'indisponible' } },
        { status: 200, body: { score: 101 } },
        { status: 200, body: { score: 'élevé' } },
      ]) {
        scoringResponse = failure;
        const response = await createProject(project);
        assert.equal(response.status, 201);
        const created = await response.json();
        assert.equal(created.status, 'pending');
        const row = await projectRow(created.id);
        assert.equal(row.score, null);
        assert.equal(row.decided_at, null);
        assert.ok(row.evaluation_retry_at);
        assert.equal(row.evaluation_auto_attempts, 0);
      }
    });

    await t.test('réévalue le même projet avec son jeton et empêche les accès concurrents', async () => {
      scoringResponse = { status: 503, body: {} };
      const created = await (await createProject(project)).json();
      const retry = (token = created.accessToken) => fetch(`${apiUrl}/api/projects/${created.id}/retry`, {
        method: 'POST', headers: { authorization: `Bearer ${token}` },
      });
      assert.equal((await retry('a'.repeat(43))).status, 401);
      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      const lock = await db.connect();
      try {
        await lock.query('BEGIN');
        await lock.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [created.id]);
        assert.equal((await retry()).status, 409);
        await lock.query('ROLLBACK');
        const failed = await retry();
        assert.deepEqual(await failed.json(), { id: created.id, status: 'pending', score: null });
        const failedRow = await projectRow(created.id);
        assert.equal(failedRow.evaluation_auto_attempts, 0);
        assert.ok(failedRow.evaluation_retry_at.getTime() > Date.now() + 50_000);
        scoringResponse = { status: 200, body: { score: 70 } };
        const response = await retry();
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { id: created.id, status: 'accepted', score: 70 });
        assert.equal('id' in scoringRequests.at(-1).body, false);
        assert.equal('status' in scoringRequests.at(-1).body, false);
        const row = await projectRow(created.id);
        assert.equal(row.score, 70);
        assert.equal(row.evaluation_retry_at, null);
        assert.equal((await retry()).status, 409);
      } finally {
        lock.release();
        await db.end();
      }
    });

    await t.test('limite les reprises automatiques et conserve la reprise manuelle', async () => {
      scoringResponse = { status: 503, body: {} };
      const created = await (await createProject(project)).json();
      const db = new pg.Pool({ connectionString: databaseUrl.toString() });
      const fail = async () => { throw new Error('test indisponible'); };
      try {
        for (let attempt = 1; attempt <= 2; attempt++) {
          await db.query("UPDATE projects SET evaluation_retry_at = now() - interval '1 second' WHERE id = $1", [created.id]);
          assert.equal(await retryNextProject(db, fail), true);
          const row = await projectRow(created.id);
          assert.equal(row.evaluation_auto_attempts, attempt);
          assert.equal(row.status, 'pending');
          if (attempt === 1) {
            assert.ok(row.evaluation_retry_at.getTime() > Date.now() + 50_000);
          } else {
            assert.equal(row.evaluation_retry_at, null);
          }
        }
        assert.equal(await retryNextProject(db, fail), false);
        scoringResponse = { status: 200, body: { score: 50 } };
        const response = await fetch(`${apiUrl}/api/projects/${created.id}/retry`, {
          method: 'POST', headers: { authorization: `Bearer ${created.accessToken}` },
        });
        assert.deepEqual(await response.json(), { id: created.id, status: 'rejected', score: 50 });
        assert.equal((await projectRow(created.id)).evaluation_auto_attempts, 2);
      } finally {
        await db.end();
      }
    });

    await t.test('refuse un projet invalide sans le scorer ni l’enregistrer', async () => {
      const before = scoringRequests.length;
      const response = await createProject({
        ...project,
        market: 'inconnu',
        email: 'pas-un-email',
        productType: '',
        workedWithGivaudan: 'oui',
      });
      assert.equal(response.status, 400);
      const body = await response.json();
      assert.deepEqual(body.fields.sort(), ['email', 'market', 'productType', 'workedWithGivaudan']);
      assert.equal(scoringRequests.length, before);
      const badNumbers = await createProject({
        ...project, budgetPerKg: -1, annualVolumeKg: 0,
      });
      assert.equal(badNumbers.status, 400);
      assert.deepEqual((await badNumbers.json()).fields.sort(), ['annualVolumeKg', 'budgetPerKg']);
    });

    await t.test('retrouve le statut avec le jeton secret uniquement', async () => {
      scoringResponse = { status: 200, body: { score: 90 } };
      const created = await (await createProject(project)).json();

      const ok = await readProject(created.id, created.accessToken);
      assert.equal(ok.status, 200);
      const data = await ok.json();
      assert.equal(data.status, 'accepted');
      assert.equal(data.score, 90);
      assert.equal('email' in data, false);

      assert.equal((await readProject(created.id)).status, 401);
      assert.equal((await readProject(created.id, 'mauvais-jeton')).status, 401);
      assert.equal((await readProject('pas-un-uuid', created.accessToken)).status, 401);
      const other = await (await createProject(project)).json();
      assert.equal((await readProject(created.id, other.accessToken)).status, 401);
    });

    await t.test('chat réservé aux projets acceptés et protégé par leur jeton', async () => {
      const accepted = await (await createProject({ ...project, workedWithGivaudan: true })).json();
      const acceptedProject = await projectRow(accepted.id);
      scoringResponse = { status: 200, body: { score: 30 } };
      const rejected = await (await createProject(project)).json();
      scoringResponse = { status: 503, body: { error: 'indisponible' } };
      const pending = await (await createProject(project)).json();
      const chat = (access, method = 'GET', message = 'Bonjour') => fetch(
        `${apiUrl}/api/projects/${access.id}/chat`,
        {
          method,
          headers: { authorization: `Bearer ${access.accessToken}`, 'content-type': 'application/json' },
          ...(method === 'POST' ? { body: JSON.stringify({ message }) } : {}),
        },
      );
      assert.equal((await chat({ ...accepted, accessToken: rejected.accessToken })).status, 401);
      assert.equal((await fetch(`${apiUrl}/api/projects/${accepted.id}/chat`)).status, 401);
      assert.equal((await chat(rejected)).status, 403);
      assert.equal((await chat(rejected, 'POST')).status, 403);
      assert.equal((await chat(pending)).status, 403);
      assert.equal((await chat(pending, 'POST')).status, 403);
      assert.equal((await chat(accepted, 'POST', '   ')).status, 400);
      const first = await chat(accepted, 'POST', ' Bonjour ');
      assert.equal(first.status, 200);
      assert.equal((await first.json()).answer, 'Quel parfum souhaitez-vous ?');
      assert.equal(chatRequests.at(-1).body.question, 'Bonjour');
      assert.equal(chatRequests.at(-1).body.conversation_id, null);
      assert.equal(chatRequests.at(-1).body.context, acceptedProject.description);
      assert.equal(chatRequests.at(-1).authorization, 'Bearer scoring-key');
      assert.equal('email' in chatRequests.at(-1).body, false);
      assert.equal((await chat(accepted, 'POST', 'Une pêche.')).status, 200);
      assert.equal(chatRequests.at(-1).body.conversation_id, 123);
      const history = await (await chat(accepted)).json();
      assert.deepEqual(history.messages.map(({ role }) => role), ['user', 'assistant', 'user', 'assistant']);
      assert.equal(history.project.description, acceptedProject.description);
      chatFailure = true;
      assert.equal((await chat(accepted, 'POST', 'Autre question')).status, 502);
      assert.equal((await (await chat(accepted)).json()).messages.length, 4);
      chatFailure = false;
      malformedChat = true;
      assert.equal((await chat(accepted, 'POST', 'Autre question')).status, 502);
      assert.equal((await (await chat(accepted)).json()).messages.length, 4);
      malformedChat = false;
    });

    await t.test('chat simulé persiste le brief et isole son historique du chat réel', async () => {
      const accepted = await (await createProject({ ...project, workedWithGivaudan: true })).json();
      scoringResponse = { status: 200, body: { score: 30 } };
      const rejected = await (await createProject(project)).json();
      const pool = new pg.Pool({ connectionString: databaseUrl.toString() });
      const app = express();
      app.use(express.json());
      let actualCalls = 0;
      app.use('/api', chatRouter(pool, async () => { actualCalls++; throw new Error('appel inattendu'); }, true));
      const server = http.createServer(app);
      const mockPort = await listen(server);
      const chat = (access, method = 'GET', body) => fetch(
        `http://127.0.0.1:${mockPort}/api/projects/${access.id}/chat`,
        { method, headers: { authorization: `Bearer ${access.accessToken}`, 'content-type': 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}) },
      );
      try {
        assert.equal((await chat({ ...accepted, accessToken: 'b'.repeat(43) })).status, 401);
        assert.equal((await chat(rejected, 'POST', { trigger: 'chat', message: 'Bonjour' })).status, 403);
        const first = await chat(accepted, 'POST', {
          trigger: 'chat', message: 'Une pêche fraîche bio pour des ados',
        });
        assert.equal(first.status, 200);
        const result = await first.json();
        assert.deepEqual(result.patch, { saveur: 'peche', emotion: 'fraîcheur', cible: 'adolescents', contraintes: ['Bio'] });
        assert.deepEqual(result.references, []);
        assert.deepEqual(result.events, []);
        assert.equal(result.lead_score.value, null);
        assert.equal(actualCalls, 0);
        const same = await (await chat(accepted, 'POST', {
          trigger: 'chat', message: 'pêche bio',
        })).json();
        assert.deepEqual(same.patch, {});
        assert.equal((await chat(accepted, 'POST', {
          trigger: 'slider', message: '', sliders: { sucre: 101, acidite: 40, floral: 50 },
        })).status, 400);
        const sliders = { sucre: 20, acidite: 40, floral: 60 };
        const changed = await (await chat(accepted, 'POST', { trigger: 'slider', message: '', sliders })).json();
        assert.deepEqual(changed.patch, { sliders });
        const loaded = await (await chat(accepted)).json();
        assert.equal(loaded.mock, true);
        assert.equal(loaded.state.saveur, 'peche');
        assert.deepEqual(loaded.state.sliders, sliders);
        assert.equal(loaded.messages.length, 4);
        const real = await fetch(`${apiUrl}/api/projects/${accepted.id}/chat`, {
          headers: { authorization: `Bearer ${accepted.accessToken}` },
        });
        assert.deepEqual((await real.json()).messages, []);
      } finally {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
        await pool.end();
      }
    });
  } finally {
    if (scoring?.listening) {
      scoring.closeAllConnections();
      await new Promise((resolve, reject) =>
        scoring.close((error) => (error ? reject(error) : resolve())),
      );
    }
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    if (mock?.listening) {
      mock.closeAllConnections();
      await new Promise((resolve, reject) =>
        mock.close((error) => (error ? reject(error) : resolve())),
      );
    }
    try {
      if (schemaCreated) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
  }
});
