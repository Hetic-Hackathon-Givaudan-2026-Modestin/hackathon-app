import { createHash } from 'node:crypto';
import { Router, type Request } from 'express';
import type pg from 'pg';
import nodemailer from 'nodemailer';
import type { MockState } from './mockChat.js';

type ManualSelection = {
  flavors: string[];
  constraints: string[];
  note: string;
};

type Snapshot = {
  fullName: string;
  company: string;
  role: string;
  email: string;
  description: string;
  budgetPerKg: number | null;
  workedWithGivaudan: boolean;
  score: number | null;
  scoreSimulated: boolean;
  state: MockState | null;
  messages: { role: string; content: string }[];
  manualSelection?: ManualSelection;
};

type Order = {
  quantity_kg: string;
  snapshot: Snapshot;
  sender: string;
  team_recipient: string;
  customer_attempted_at: Date | null;
  team_attempted_at: Date | null;
  customer_sent_at: Date | null;
  team_sent_at: Date | null;
};

function mayRetry(order: Pick<Order, 'customer_attempted_at' | 'team_attempted_at' | 'customer_sent_at' | 'team_sent_at'>) {
  return (['customer', 'team'] as const).some((recipient) => {
    const attempted = recipient === 'customer' ? order.customer_attempted_at : order.team_attempted_at;
    const sent = recipient === 'customer' ? order.customer_sent_at : order.team_sent_at;
    return !sent && (!attempted || Date.now() - attempted.getTime() < 23 * 60 * 60 * 1000);
  });
}

export type Mail = { from: string; to: string; subject: string; html: string; text: string; key: string };
export type Mailer = (mail: Mail) => Promise<void>;

export function createResendMailer(apiKey: string): Mailer {
  return async ({ key, ...mail }) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(mail),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Service e-mail : HTTP ${response.status}`);
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object' || !('id' in result) || typeof result.id !== 'string')
      throw new Error('Réponse du service e-mail invalide.');
  };
}

export function createGmailMailer(user: string, password: string): Mailer {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass: password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 15_000,
  });
  return async ({ key: _key, ...mail }) => {
    const result = await transport.sendMail(mail);
    if (result.accepted.length === 0 || result.rejected.length > 0) {
      throw new Error('Le serveur SMTP n’a pas accepté le destinataire.');
    }
  };
}

export function createOrderMailConfig(env: NodeJS.ProcessEnv): {
  sender: string; team: string; mailer: Mailer; styled?: boolean;
} | null {
  const { ORDER_EMAIL_PROVIDER, ORDER_EMAIL_FROM, ORDER_EMAIL_TEAM, RESEND_API_KEY } = env;
  if (ORDER_EMAIL_PROVIDER && ORDER_EMAIL_PROVIDER !== 'resend' && ORDER_EMAIL_PROVIDER !== 'gmail') {
    throw new Error('ORDER_EMAIL_PROVIDER doit être resend ou gmail.');
  }
  if (ORDER_EMAIL_PROVIDER === 'gmail') {
    if (env.NODE_ENV !== 'development') {
      throw new Error('Le mode Gmail est réservé à la démonstration locale (NODE_ENV=development).');
    }
    if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD || !ORDER_EMAIL_FROM || !ORDER_EMAIL_TEAM) {
      throw new Error('Le mode Gmail exige GMAIL_USER, GMAIL_APP_PASSWORD, ORDER_EMAIL_FROM et ORDER_EMAIL_TEAM.');
    }
    return {
      sender: ORDER_EMAIL_FROM,
      team: ORDER_EMAIL_TEAM,
      mailer: createGmailMailer(env.GMAIL_USER, env.GMAIL_APP_PASSWORD),
      styled: true,
    };
  }
  return RESEND_API_KEY && ORDER_EMAIL_FROM && ORDER_EMAIL_TEAM
    ? { sender: ORDER_EMAIL_FROM, team: ORDER_EMAIL_TEAM, mailer: createResendMailer(RESEND_API_KEY) }
    : null;
}

function credentials(req: Request) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('Authorization') ?? '');
  const id = req.params.id;
  if (!token || typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { id, hash: createHash('sha256').update(token[1]!).digest('hex') };
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function isManualSelection(value: unknown): value is ManualSelection {
  if (!value || typeof value !== 'object' ||
      !('flavors' in value) || !Array.isArray(value.flavors) ||
      !('constraints' in value) || !Array.isArray(value.constraints) ||
      !('note' in value) || typeof value.note !== 'string') return false;
  const allowedConstraints = ['Naturel', 'Vegan', 'Halal', 'Casher', 'Sans allergènes', 'Bio'];
  return value.flavors.length <= 3 &&
    value.flavors.every((flavor: unknown) =>
      typeof flavor === 'string' && flavor.trim().length > 0 && flavor.length <= 80) &&
    new Set(value.flavors).size === value.flavors.length &&
    value.constraints.length <= allowedConstraints.length &&
    value.constraints.every((constraint: unknown) =>
      typeof constraint === 'string' && allowedConstraints.includes(constraint)) &&
    new Set(value.constraints).size === value.constraints.length &&
    value.note.length <= 1000;
}

export function orderMail(order: Order, projectId: string, recipient: 'customer' | 'team', styled = false): Mail {
  const { snapshot } = order;
  const quantity = Number(order.quantity_kg);
  const price = snapshot.budgetPerKg === null ? 'Indisponible : budget non renseigné'
    : `${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(quantity * snapshot.budgetPerKg)} (budget indicatif × quantité)`;
  const state = snapshot.state;
  const lines = [
    `Référence : ${projectId}`,
    `Client : ${snapshot.fullName}`,
    `Entreprise : ${snapshot.company}`,
    `Rôle : ${snapshot.role}`,
    `E-mail : ${snapshot.email}`,
    `Déjà client : ${snapshot.workedWithGivaudan ? 'Oui' : 'Non'}`,
    `Score : ${snapshot.score === null ? 'Non défini' : `${snapshot.score}/100${snapshot.scoreSimulated ? ' (simulé)' : ''}`}`,
    `Quantité simulée : ${quantity} kg d’arôme`,
    `Estimation indicative : ${price}`,
    snapshot.description,
    ...(state ? [
      `Saveur : ${state.saveur ?? 'Non définie'}`,
      `Sensation : ${state.emotion ?? 'Non définie'}`,
      `Public cible : ${state.cible ?? 'Non défini'}`,
      `Contraintes : ${state.contraintes.join(', ') || 'Non définies'}`,
      `Application : ${state.application ?? 'Non définie'}`,
      `pH : ${state.ph ?? 'Non défini'}`,
      `Référence : ${state.reference ?? 'Non définie'}`,
      `Réglages simulés : sucre ${state.sliders.sucre}, acidité ${state.sliders.acidite}, floral ${state.sliders.floral}`,
    ] : []),
    ...(snapshot.manualSelection ? [
      `Sélection manuelle — saveurs : ${snapshot.manualSelection.flavors.join(', ') || 'Non définies'}`,
      `Sélection manuelle — contraintes demandées : ${snapshot.manualSelection.constraints.join(', ') || 'Non définies'}`,
      ...(snapshot.manualSelection.constraints.some((constraint) => constraint === 'Bio' || constraint === 'Sans allergènes')
        ? ['Bio et sans allergènes : critères non vérifiés dans le catalogue.'] : []),
      ...(snapshot.manualSelection.note ? [`Précision du client : ${snapshot.manualSelection.note}`] : []),
    ] : []),
    'Conversation :',
    ...snapshot.messages.map((message) => `${message.role === 'user' ? 'Client' : 'GivBot'} : ${message.content}`),
  ];
  const disclaimer = 'Simulation uniquement : aucune commande réelle, aucun paiement ni tarif garanti. L’estimation est approximative et des frais supplémentaires peuvent s’ajouter.';
  const row = (label: string, value: string) =>
    `<tr><td style="padding:11px 0;border-bottom:1px solid #eee2df;color:#806a6a;font-size:13px;vertical-align:top">${escapeHtml(label)}</td><td style="padding:11px 0 11px 16px;border-bottom:1px solid #eee2df;color:#34232b;font-size:14px;line-height:1.5;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(value)}</td></tr>`;
  const summary = [
    ['Référence', projectId],
    ['Client', snapshot.fullName],
    ['Entreprise', snapshot.company],
    ['Rôle', snapshot.role],
    ['E-mail', snapshot.email],
    ['Déjà client', snapshot.workedWithGivaudan ? 'Oui' : 'Non'],
    ['Score', snapshot.score === null ? 'Non défini' : `${snapshot.score}/100${snapshot.scoreSimulated ? ' (simulé)' : ''}`],
  ];
  const details = [
    ...(state ? [
      ['Saveur', state.saveur ?? 'Non définie'],
      ['Sensation', state.emotion ?? 'Non définie'],
      ['Public cible', state.cible ?? 'Non défini'],
      ['Contraintes', state.contraintes.join(', ') || 'Non définies'],
      ['Application', state.application ?? 'Non définie'],
      ['pH', String(state.ph ?? 'Non défini')],
      ['Référence', state.reference ?? 'Non définie'],
      ['Réglages simulés', `Sucre ${state.sliders.sucre}, acidité ${state.sliders.acidite}, floral ${state.sliders.floral}`],
    ] : []),
    ...(snapshot.manualSelection ? [
      ['Saveurs choisies', snapshot.manualSelection.flavors.join(', ') || 'Non définies'],
      ['Contraintes demandées', snapshot.manualSelection.constraints.join(', ') || 'Non définies'],
      ...(snapshot.manualSelection.constraints.some((constraint) => constraint === 'Bio' || constraint === 'Sans allergènes')
        ? [['À vérifier', 'Bio et sans allergènes : critères non vérifiés dans le catalogue.']] : []),
      ...(snapshot.manualSelection.note ? [['Précision du client', snapshot.manualSelection.note]] : []),
    ] : []),
  ];
  const table = (entries: string[][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${entries.map(([label, value]) => row(label!, value!)).join('')}</table>`;
  const heading = (number: string, title: string) => `<p style="margin:30px 0 8px;color:#9b6b52;font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">${number} &nbsp; ${title}</p>`;
  const conversation = snapshot.messages.length
    ? snapshot.messages.map((message) => `<div style="margin:10px 0;padding:14px 16px;background:${message.role === 'user' ? '#f5ebe7' : '#f8f5f2'};border-left:3px solid ${message.role === 'user' ? '#ba8b64' : '#8a1538'}"><p style="margin:0 0 6px;color:#8a1538;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase">${message.role === 'user' ? 'Vous' : 'GivBot'}</p><p style="margin:0;color:#45353b;font-size:14px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(message.content)}</p></div>`).join('')
    : '<p style="color:#806a6a;font-size:14px">Aucun échange enregistré.</p>';
  const html = styled ? `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Votre projet Givaudan</title></head><body style="margin:0;padding:0;background:#f3ece8;font-family:Arial,sans-serif;color:#34232b"><div style="display:none;font-size:1px;color:#f3ece8;max-height:0;overflow:hidden">Votre projet prend son envol. Retrouvez le récapitulatif de votre simulation.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f3ece8"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;border-collapse:collapse;background:#fffaf7"><tr><td style="padding:36px 32px;background:#74132f;color:#fff7ee"><p style="margin:0 0 30px;color:#edc58e;font-size:11px;font-weight:bold;letter-spacing:3px">GIVAUDAN &nbsp; ✦ &nbsp; FLAVOUR STUDIO</p><p style="margin:0 0 12px;color:#edc58e;font-size:11px;letter-spacing:2px;text-transform:uppercase">Une idée. Une création.</p><h1 style="margin:0;font-family:Georgia,serif;font-size:34px;font-weight:normal;line-height:1.12">Votre projet<br>prend son envol.</h1><p style="margin:18px 0 0;color:#f1d8cc;font-size:14px;line-height:1.6">Merci ${escapeHtml(snapshot.fullName)}, voici le récapitulatif de votre simulation.</p></td></tr><tr><td style="padding:28px 32px"><div style="padding:16px 18px;background:#f7ecdb;border-left:3px solid #c69a62;color:#644b3d;font-size:13px;line-height:1.6">${escapeHtml(disclaimer)}</div>${heading('01', 'Votre simulation')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0;background:#f4e8e5"><tr><td style="padding:18px"><p style="margin:0 0 5px;color:#8a1538;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase">Quantité simulée</p><p style="margin:0;color:#34232b;font-family:Georgia,serif;font-size:24px">${escapeHtml(String(quantity))} kg</p></td><td style="padding:18px"><p style="margin:0 0 5px;color:#8a1538;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase">Estimation indicative</p><p style="margin:0;color:#34232b;font-size:14px;line-height:1.4">${escapeHtml(price)}</p></td></tr></table>${heading('02', 'Votre projet')}${table(summary)}<p style="margin:18px 0 0;color:#806a6a;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase">Votre brief</p><p style="color:#45353b;font-size:14px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(snapshot.description)}</p>${details.length ? `${heading('03', 'Votre univers')}${table(details)}` : ''}${heading(details.length ? '04' : '03', 'Votre conversation')}${conversation}</td></tr><tr><td style="padding:24px 32px;background:#f2e7e2;color:#846b67;font-size:11px;line-height:1.6"><strong style="color:#8a1538;letter-spacing:1px">GIVAUDAN · FLAVOUR STUDIO</strong><br>Une expérience de démonstration · Aucune commande commerciale</td></tr></table></td></tr></table></body></html>`
    : `<div style="background:#f8f2f1;padding:32px;font-family:Arial,sans-serif;color:#302129"><div style="max-width:640px;margin:auto;background:#fff;border-radius:16px;overflow:hidden"><div style="background:#8a1538;color:#fff;padding:28px"><p style="color:#e8c081">GIVAUDAN · DÉMONSTRATION</p><h1>Merci pour votre projet</h1><p>Votre commande simulée et votre brief</p></div><div style="padding:28px"><p style="background:#fff3dc;padding:16px;border-radius:8px">${escapeHtml(disclaimer)}</p>${lines.map((line) => `<p style="line-height:1.55;border-bottom:1px solid #eee;padding-bottom:8px;white-space:pre-wrap">${escapeHtml(line)}</p>`).join('')}</div></div></div>`;
  return {
    from: order.sender,
    to: recipient === 'customer' ? snapshot.email : order.team_recipient,
    subject: 'Votre commande simulée · récapitulatif du projet',
    text: `${disclaimer}\n\n${lines.join('\n')}`,
    html,
    key: `simulated-order/${projectId}/${recipient}`,
  };
}

export function ordersRouter(
  db: pg.Pool, config: { sender: string; team: string; mailer: Mailer; styled?: boolean } | null, mockMode: boolean,
): Router {
  const router = Router();
  const attempts = new Map<string, { count: number; expires: number }>();
  router.use('/projects/:id/order', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/projects/:id/order', async (req, res) => {
    const auth = credentials(req);
    if (!auth) { res.status(401).json({ error: 'Accès au projet refusé.' }); return; }
    const { rows } = await db.query(
      `SELECT p.status, o.customer_sent_at, o.team_sent_at, o.project_id AS order_id,
         o.quantity_kg::float8 AS quantity_kg, o.customer_attempted_at, o.team_attempted_at
       FROM projects p LEFT JOIN simulated_orders o ON o.project_id = p.id
       WHERE p.id = $1 AND p.access_token_hash = $2`, [auth.id, auth.hash]);
    if (!rows[0]) { res.status(401).json({ error: 'Accès au projet refusé.' }); return; }
    if (rows[0].status !== 'accepted') { res.status(403).json({ error: 'Projet non accepté.' }); return; }
    const row = rows[0];
    res.json({ exists: !!row.order_id, quantityKg: row.quantity_kg,
      customerSent: !!row.customer_sent_at, teamSent: !!row.team_sent_at,
      retryAllowed: !row.order_id || mayRetry(row) });
  });
  router.post('/projects/:id/order', async (req, res) => {
    const auth = credentials(req);
    if (!auth) { res.status(401).json({ error: 'Accès au projet refusé.' }); return; }
    const quantity: unknown = req.body?.quantityKg;
    const manualSelection: unknown = req.body?.manualSelection;
    if (!req.is('application/json') || typeof quantity !== 'number' || !Number.isFinite(quantity) ||
        quantity <= 0 || quantity > 1_000_000_000 || req.body?.confirmed !== true) {
      res.status(400).json({ error: 'Indiquez une quantité valide et confirmez la simulation.' }); return;
    }
    if (manualSelection !== undefined && !isManualSelection(manualSelection)) {
      res.status(400).json({ error: 'La sélection manuelle ou la précision est invalide.' }); return;
    }
    if (!config) { res.status(503).json({ error: 'Le service d’e-mail n’est pas configuré.' }); return; }
    const client = await db.connect();
    let locked = false;
    try {
      const lock = await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked', [auth.id]);
      locked = lock.rows[0].locked;
      if (!locked) { res.status(409).json({ error: 'Validation déjà en cours. Réessayez dans quelques instants.' }); return; }
      const project = await client.query(
        `SELECT status, full_name AS "fullName", company, role, email, description,
           budget_per_kg::float8 AS "budgetPerKg", worked_with_givaudan AS "workedWithGivaudan",
           score, score_simulated AS "scoreSimulated",
           mock_chat_state AS state
         FROM projects WHERE id = $1 AND access_token_hash = $2`, [auth.id, auth.hash]);
      if (!project.rows[0]) { res.status(401).json({ error: 'Accès au projet refusé.' }); return; }
      if (project.rows[0].status !== 'accepted') { res.status(403).json({ error: 'Projet non accepté.' }); return; }
      const now = Date.now();
      for (const [id, attempt] of attempts) if (attempt.expires <= now) attempts.delete(id);
      const attempt = attempts.get(auth.id) ?? { count: 0, expires: now + 15 * 60 * 1000 };
      if (attempt.count >= 10) {
        res.set('Retry-After', String(Math.ceil((attempt.expires - now) / 1000)));
        res.status(429).json({ error: 'Trop de tentatives. Réessayez plus tard.' }); return;
      }
      attempt.count++;
      attempts.set(auth.id, attempt);
      let result = await client.query('SELECT * FROM simulated_orders WHERE project_id = $1', [auth.id]);
      if (!result.rows[0]) {
        const history = await client.query(
          `SELECT role, content FROM ${mockMode ? 'mock_project_messages' : 'project_messages'} WHERE project_id = $1 ORDER BY id`, [auth.id]);
        const snapshot: Snapshot = {
          ...project.rows[0], state: mockMode ? project.rows[0].state : null, messages: history.rows,
          ...(isManualSelection(manualSelection) && (manualSelection.flavors.length ||
            manualSelection.constraints.length || manualSelection.note.trim()) ? {
              manualSelection: {
                flavors: manualSelection.flavors.map((flavor) => flavor.trim()),
                constraints: manualSelection.constraints,
                note: manualSelection.note.trim(),
              },
            } : {}),
        };
        if (JSON.stringify(snapshot).length > 150_000) {
          res.status(400).json({ error: 'La conversation est trop longue pour être envoyée par e-mail.' }); return;
        }
        result = await client.query(
          `INSERT INTO simulated_orders (project_id, quantity_kg, snapshot, sender, team_recipient)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [auth.id, quantity, JSON.stringify(snapshot), config.sender, config.team]);
      }
      const order: Order = result.rows[0];
      if (Number(order.quantity_kg) !== quantity) {
        res.status(409).json({ error: 'Cette simulation a déjà été validée avec une autre quantité.' }); return;
      }
      for (const recipient of ['customer', 'team'] as const) {
        const attempted = recipient === 'customer' ? order.customer_attempted_at : order.team_attempted_at;
        const sent = recipient === 'customer' ? order.customer_sent_at : order.team_sent_at;
        if (sent) continue;
        // Resend ne garantit la déduplication que pendant 24 heures.
        if (attempted && Date.now() - attempted.getTime() >= 23 * 60 * 60 * 1000) continue;
        await client.query(
          `UPDATE simulated_orders SET ${recipient}_attempted_at = COALESCE(${recipient}_attempted_at, now()) WHERE project_id = $1`, [auth.id]);
        try {
          await config.mailer(orderMail(order, auth.id, recipient, config.styled));
        } catch (error) {
          console.error('Échec de transmission au service e-mail', error instanceof Error ? error.message : 'erreur inconnue');
          continue;
        }
        await client.query(`UPDATE simulated_orders SET ${recipient}_sent_at = now() WHERE project_id = $1`, [auth.id]);
        if (recipient === 'customer') order.customer_sent_at = new Date();
        else order.team_sent_at = new Date();
      }
      res.status(order.customer_sent_at && order.team_sent_at ? 200 : 202).json({
        exists: true, quantityKg: Number(order.quantity_kg), customerSent: !!order.customer_sent_at,
        teamSent: !!order.team_sent_at,
        retryAllowed: mayRetry(order),
      });
    } finally {
      if (locked) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [auth.id]);
      client.release();
    }
  });
  return router;
}
