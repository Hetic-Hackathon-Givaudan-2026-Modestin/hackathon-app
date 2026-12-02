import { createHash } from 'node:crypto';
import { Router, type Request } from 'express';
import type pg from 'pg';
import { initialMockState, isSliders, mockChat, type MockState } from './mockChat.js';

type ChatAnswer = { conversationId: number; answer: string };
type ChatService = (question: string, context: string, conversationId: number | null) => Promise<ChatAnswer>;

export function createChatService(baseUrl: string | undefined, apiKey: string): ChatService {
  return async (question, context, conversationId) => {
    if (!baseUrl) throw new Error("SCORING_BASE_URL n'est pas configuré.");
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ question, context, conversation_id: conversationId }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`Chat : HTTP ${response.status}`);
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object' ||
        !('answer' in result) || typeof result.answer !== 'string' || !result.answer.trim() ||
        !('conversation_id' in result) || typeof result.conversation_id !== 'number' ||
        !Number.isSafeInteger(result.conversation_id) || result.conversation_id < 1 ||
        (conversationId !== null && result.conversation_id !== conversationId)) {
      throw new Error('Chat : réponse invalide.');
    }
    return { answer: result.answer.trim(), conversationId: result.conversation_id };
  };
}

function credentials(req: Request): { id: string; tokenHash: string } | null {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('Authorization') ?? '');
  const id = req.params.id;
  if (!match || typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { id, tokenHash: createHash('sha256').update(match[1]).digest('hex') };
}

function queryValues(value: unknown): string[] | null {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
  return null;
}

export function chatRouter(db: pg.Pool, ask: ChatService, mockMode = false, demoCatalogue = false): Router {
  const router = Router();
  router.use(['/projects/:id/chat', '/projects/:id/aromas'], (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/projects/:id/aromas', async (req, res) => {
    const auth = credentials(req);
    if (!auth) {
      res.status(401).json({ error: 'Accès au projet refusé.' });
      return;
    }

    const flavors = queryValues(req.query.flavor);
    const constraints = req.query.constraint === undefined
      ? [] : queryValues(req.query.constraint);
    const verifiedConstraints = ['Naturel', 'Vegan', 'Halal', 'Casher'];
    const unverifiedConstraints = ['Bio', 'Sans allergènes'];
    if (!flavors || flavors.length < 1 || flavors.length > 3 ||
        flavors.some((flavor) => !flavor.trim() || flavor.length > 80) ||
        !constraints || constraints.length > 6 ||
        constraints.some((constraint) =>
          ![...verifiedConstraints, ...unverifiedConstraints].includes(constraint))) {
      res.status(400).json({ error: 'Sélectionnez jusqu’à trois saveurs et des contraintes valides.' });
      return;
    }

    const project = await db.query(
      'SELECT status FROM projects WHERE id = $1 AND access_token_hash = $2',
      [auth.id, auth.tokenHash],
    );
    if (!project.rows[0]) {
      res.status(401).json({ error: 'Accès au projet refusé.' });
      return;
    }
    if (project.rows[0].status !== 'accepted') {
      res.status(403).json({ error: 'Le catalogue est réservé aux projets acceptés.' });
      return;
    }

    if (demoCatalogue) {
      const aromas = [...new Set(flavors.map((flavor) => flavor.trim()))].map((flavor, index) => ({
        ref: `DEMO-${index + 1}`,
        nom: `Arôme ${flavor} fictif`,
        famille: flavor,
        role: 'Simulation',
        naturel: null,
        vegan: null,
        halal: null,
        casher: null,
        dosageBoissonLactee: null,
      }));
      res.json({ aromas, total: aromas.length, unverifiedConstraints: constraints, demo: true });
      return;
    }

    const requested = new Set(constraints);
    const { rows } = await db.query(
      `SELECT ref, nom, famille, role, naturel, vegan, halal, casher,
          dosage_boisson_lactee::float8 AS "dosageBoissonLactee",
          count(*) OVER()::int AS total
       FROM knowde_catalogue
       WHERE lower(famille) = ANY($1::text[])
         AND (NOT $2::boolean OR naturel IS TRUE)
         AND (NOT $3::boolean OR vegan IS TRUE)
         AND (NOT $4::boolean OR halal IS TRUE)
         AND (NOT $5::boolean OR casher IS TRUE)
       ORDER BY famille, nom, ref
       LIMIT 12`,
      [
        flavors.map((flavor) => flavor.trim().toLocaleLowerCase('fr')),
        requested.has('Naturel'),
        requested.has('Vegan'),
        requested.has('Halal'),
        requested.has('Casher'),
      ],
    );
    res.json({
      aromas: rows.map(({ total: _total, ...aroma }) => aroma),
      total: rows[0] ? Number(rows[0].total) : 0,
      unverifiedConstraints: constraints.filter((constraint) => unverifiedConstraints.includes(constraint)),
    });
  });

  router.get('/projects/:id/chat', async (req, res) => {
    const auth = credentials(req);
    if (!auth) {
      res.status(401).json({ error: 'Accès au projet refusé.' });
      return;
    }
    const project = await db.query(
      `SELECT status, market, product_type AS "productType",
         budget_per_kg::float8 AS "budgetPerKg",
         annual_volume_kg::float8 AS "annualVolumeKg",
         sales_zone AS "salesZone", positioning, project_stage AS "projectStage",
         launch_timing AS "launchTiming", description, mock_chat_state
       FROM projects WHERE id = $1 AND access_token_hash = $2`,
      [auth.id, auth.tokenHash],
    );
    if (!project.rows[0]) {
      res.status(401).json({ error: 'Accès au projet refusé.' });
      return;
    }
    if (project.rows[0].status !== 'accepted') {
      res.status(403).json({ error: 'Le chat est réservé aux projets acceptés.' });
      return;
    }
    const messages = await db.query(
      `SELECT role, content FROM ${mockMode ? 'mock_project_messages' : 'project_messages'} WHERE project_id = $1 ORDER BY id`,
      [auth.id],
    );
    const {
      market, productType, budgetPerKg, annualVolumeKg, salesZone,
      positioning, projectStage, launchTiming, description,
    } = project.rows[0];
    res.json({
      project: {
        market, productType, budgetPerKg, annualVolumeKg, salesZone,
        positioning, projectStage, launchTiming, description,
      },
      messages: messages.rows,
      ...(mockMode ? { mock: true, state: project.rows[0].mock_chat_state ?? initialMockState(productType) } : {}),
    });
  });

  router.post('/projects/:id/chat', async (req, res) => {
    const auth = credentials(req);
    if (!auth) {
      res.status(401).json({ error: 'Accès au projet refusé.' });
      return;
    }
    const message: unknown = req.body?.message;
    const trigger: unknown = req.body?.trigger;
    const sliders: unknown = req.body?.sliders;
    if (!req.is('application/json') || typeof message !== 'string' ||
        message.length > 4000 ||
        (!mockMode && !message.trim()) ||
        (mockMode && (trigger !== 'chat' && trigger !== 'slider' ||
          (trigger === 'chat' && !message.trim()) ||
          (trigger === 'slider' && (message !== '' || !isSliders(sliders)))))) {
      res.status(400).json({ error: 'Indiquez un message de 1 à 4000 caractères.' });
      return;
    }
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT status, description, chat_conversation_id, product_type, mock_chat_state,
          full_name, company, market, role FROM projects
         WHERE id = $1 AND access_token_hash = $2 FOR UPDATE`,
        [auth.id, auth.tokenHash],
      );
      if (!rows[0] || rows[0].status !== 'accepted') {
        await client.query('ROLLBACK');
        res.status(rows[0] ? 403 : 401).json({ error: rows[0] ? 'Le chat est réservé aux projets acceptés.' : 'Accès au projet refusé.' });
        return;
      }
      if (mockMode) {
        const state: MockState = rows[0].mock_chat_state ?? initialMockState(rows[0].product_type);
        const nextState = trigger === 'slider' && isSliders(sliders) ? { ...state, sliders } : state;
        const result = mockChat({
          session_id: auth.id,
          client: { name: rows[0].full_name, company: rows[0].company, sector: rows[0].market, role: rows[0].role },
          message,
          trigger: trigger === 'slider' ? 'slider' : 'chat',
          state: nextState,
        });
        if (trigger === 'slider' &&
            state.sliders.sucre === nextState.sliders.sucre &&
            state.sliders.acidite === nextState.sliders.acidite &&
            state.sliders.floral === nextState.sliders.floral) delete result.patch.sliders;
        await client.query('UPDATE projects SET mock_chat_state = $1 WHERE id = $2',
          [JSON.stringify({ ...state, ...result.patch }), auth.id]);
        if (trigger === 'chat') {
          await client.query(
            "INSERT INTO mock_project_messages (project_id, role, content) VALUES ($1, 'user', $2), ($1, 'assistant', $3)",
            [auth.id, message, result.next_question ? `${result.reply} ${result.next_question}` : result.reply],
          );
        }
        await client.query('COMMIT');
        res.json(result);
        return;
      }
      let result: ChatAnswer;
      try {
        result = await ask(message.trim(), rows[0].description, rows[0].chat_conversation_id);
      } catch (error) {
        await client.query('ROLLBACK');
        console.error('Chat indisponible', error);
        res.status(502).json({ error: 'Le chat est indisponible. Réessayez plus tard.' });
        return;
      }
      await client.query('UPDATE projects SET chat_conversation_id = $1 WHERE id = $2', [result.conversationId, auth.id]);
      await client.query(
        "INSERT INTO project_messages (project_id, role, content) VALUES ($1, 'user', $2), ($1, 'assistant', $3)",
        [auth.id, message.trim(), result.answer],
      );
      await client.query('COMMIT');
      res.json({ answer: result.answer });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  return router;
}
