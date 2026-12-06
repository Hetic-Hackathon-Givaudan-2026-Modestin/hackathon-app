import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { test } from 'node:test';
import express from 'express';
import pg from 'pg';
import { orderMail, ordersRouter } from '../dist/orders.js';

test('le récapitulatif HTML conserve les données et échappe le contenu du client', () => {
  const mail = orderMail({
    quantity_kg: '2',
    sender: 'demo@example.com',
    team_recipient: 'team@example.com',
    snapshot: {
      fullName: '<Camille>', company: 'Exemple', role: 'marketing', email: 'client@example.com',
      description: 'Un projet <test>', budgetPerKg: 5, workedWithGivaudan: false,
      score: null, scoreSimulated: false, state: null,
      manualSelection: { flavors: ['Fraise'], constraints: ['Bio'], note: 'Une note <douce>' },
      messages: [{ role: 'user', content: '<script>test</script>' }],
    },
  }, 'reference-test', 'customer', true);
  assert.equal(mail.to, 'client@example.com');
  assert.match(mail.html, /Votre projet<br>prend son envol/);
  assert.match(mail.html, /&lt;Camille&gt;/);
  assert.match(mail.html, /Un projet &lt;test&gt;/);
  assert.match(mail.html, /Une note &lt;douce&gt;/);
  assert.match(mail.html, /&lt;script&gt;test&lt;\/script&gt;/);
  assert.doesNotMatch(mail.html, /<script>/);
  assert.match(mail.html, /Bio et sans allergènes : critères non vérifiés/);
  assert.match(mail.text, /Simulation uniquement/);
  assert.match(mail.text, /Conversation/);
});

test('la commande simulée conserve son récapitulatif et ne retente que les envois non confirmés', async () => {
  assert.ok(process.env.DATABASE_URL, 'DATABASE_URL est requis pour les tests');
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  let db;
  let server;
  let created = false;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.set('options', `-c search_path=${schema}`);
    db = new pg.Pool({ connectionString: url.toString() });
    for (const migration of ['003-projects.sql', '004-project-chat.sql', '005-guided-project-brief.sql',
      '007-mock-chat-state.sql', '010-simulated-score.sql', '011-simulated-orders.sql']) {
      await db.query(await readFile(new URL(`../../db/migrations/${migration}`, import.meta.url), 'utf8'));
    }
    const id = randomUUID();
    const token = 'a'.repeat(43);
    const hash = createHash('sha256').update(token).digest('hex');
    await db.query(`INSERT INTO projects (id, access_token_hash, full_name, company, role, email,
      sales_zone, market, quantity, positioning, worked_with_givaudan, description, status, budget_per_kg)
      VALUES ($1, $2, '<Camille>', 'Exemple', 'marketing', 'camille@example.com',
      'europe', 'agro', 'medium', 'mid', true, 'Projet de test', 'accepted', 5)`, [id, hash]);
    await db.query(`INSERT INTO mock_project_messages (project_id, role, content)
      VALUES ($1, 'user', 'Pêche et <fleur>')`, [id]);
    const sent = [];
    let failTeam = true;
    const app = express();
    app.use(express.json());
    app.use('/api', ordersRouter(db, {
      sender: 'demo@example.com', team: 'team@example.com',
      mailer: async (mail) => {
        sent.push(mail);
        if (mail.to === 'team@example.com' && failTeam) throw new Error('test');
      },
    }, true));
    server = http.createServer(app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const request = (method, body, accessToken = token) => fetch(
      `http://127.0.0.1:${server.address().port}/api/projects/${id}/order`, {
        method, headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    assert.equal((await request('GET', undefined, 'b'.repeat(43))).status, 401);
    assert.equal((await request('POST', { quantityKg: 0, confirmed: true })).status, 400);
    assert.equal((await request('POST', { quantityKg: 2 })).status, 400);
    const manualSelection = { flavors: ['Pêche', 'Fraise'], constraints: ['Vegan', 'Bio'], note: 'Une note <douce>' };
    assert.equal((await request('POST', {
      quantityKg: 2, confirmed: true, manualSelection: { ...manualSelection, flavors: ['A', 'B', 'C', 'D'] },
    })).status, 400);
    assert.equal((await request('POST', {
      quantityKg: 2, confirmed: true, manualSelection: { ...manualSelection, note: 'x'.repeat(1001) },
    })).status, 400);
    const first = await request('POST', { quantityKg: 2, confirmed: true, manualSelection });
    assert.equal(first.status, 202);
    assert.deepEqual(await first.json(), {
      exists: true, quantityKg: 2, customerSent: true, teamSent: false, retryAllowed: true,
    });
    assert.match(sent[0].html, /&lt;Camille&gt;/);
    assert.match(sent[0].html, /&lt;fleur&gt;/);
    assert.match(sent[0].html, /Une note &lt;douce&gt;/);
    assert.match(sent[0].text, /saveurs : Pêche, Fraise/);
    assert.match(sent[0].text, /contraintes demandées : Vegan, Bio/);
    assert.match(sent[0].text, /Bio et sans allergènes : critères non vérifiés/);
    assert.match(sent[0].text, /10,00/);
    assert.equal(sent[0].to, 'camille@example.com');
    assert.equal(sent[1].to, 'team@example.com');
    assert.equal((await request('POST', { quantityKg: 3, confirmed: true })).status, 409);
    await db.query("UPDATE projects SET company = 'Modifiée après validation' WHERE id = $1", [id]);
    failTeam = false;
    assert.equal((await request('POST', { quantityKg: 2, confirmed: true })).status, 200);
    assert.equal(sent.length, 3);
    assert.equal(sent[1].key, sent[2].key);
    assert.equal(sent[1].html, sent[2].html);
    assert.deepEqual(await (await request('GET')).json(), {
      exists: true, quantityKg: 2, customerSent: true, teamSent: true, retryAllowed: false,
    });
    await request('POST', { quantityKg: 2, confirmed: true });
    assert.equal(sent.length, 3);
    await db.query(`UPDATE simulated_orders SET team_sent_at = NULL,
      team_attempted_at = now() - interval '24 hours' WHERE project_id = $1`, [id]);
    assert.equal((await (await request('GET')).json()).retryAllowed, false);
    assert.equal((await request('POST', { quantityKg: 2, confirmed: true })).status, 202);
    assert.equal(sent.length, 3);
    let limited;
    for (let i = 0; i < 30; i++) {
      const response = await request('POST', { quantityKg: 2, confirmed: true });
      if (response.status === 429) { limited = response; break; }
      assert.ok([202, 409].includes(response.status));
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(limited, 'La limitation doit finir par bloquer les tentatives.');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  } finally {
    if (server?.listening) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    if (db) await db.end();
    if (created) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
});
