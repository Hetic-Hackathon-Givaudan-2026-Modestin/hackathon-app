import type pg from 'pg';
import type { ProjectInput } from './project.js';
import type { Scorer } from './scoring.js';

export const MIN_ACCEPTED_SCORE = 65;
const MAX_AUTO_ATTEMPTS = 2;

type LockedProject = ProjectInput & { id: string; status: string };

const projectFields = `id, status, full_name AS "fullName", company, role, email,
  sales_zone AS "salesZone", market, quantity, positioning,
  product_type AS "productType", budget_per_kg::float8 AS "budgetPerKg",
  annual_volume_kg::float8 AS "annualVolumeKg", project_stage AS "projectStage",
  launch_timing AS "launchTiming", worked_with_givaudan AS "workedWithGivaudan", description`;

async function evaluateLocked(
  client: pg.PoolClient, project: LockedProject, score: Scorer, automatic: boolean, simulated: boolean,
): Promise<'pending' | 'accepted' | 'rejected'> {
  let value: number;
  try {
    const { id: _id, status: _status, ...criteria } = project;
    value = await score(criteria);
  } catch (error) {
    console.error('Réévaluation impossible', error);
    await client.query(
      `UPDATE projects SET
         evaluation_auto_attempts = evaluation_auto_attempts + $2,
         evaluation_retry_at = CASE
           WHEN evaluation_retry_at IS NOT NULL AND evaluation_auto_attempts + $2 < $3
             THEN now() + interval '1 minute'
           ELSE NULL END
       WHERE id = $1`,
      [project.id, automatic ? 1 : 0, MAX_AUTO_ATTEMPTS],
    );
    return 'pending';
  }
  const status = value >= MIN_ACCEPTED_SCORE ? 'accepted' : 'rejected';
  await client.query(
    `UPDATE projects SET status = $2, score = $3, decision_reason = 'score',
       decided_at = now(), evaluation_retry_at = NULL,
       evaluation_auto_attempts = evaluation_auto_attempts + $4, score_simulated = $5
     WHERE id = $1`,
    [project.id, status, value, automatic ? 1 : 0, simulated],
  );
  return status;
}

export async function retryProject(
  db: pg.Pool, score: Scorer, id: string, tokenHash: string, simulated = false,
): Promise<
  { status: 'pending' | 'accepted' | 'rejected'; score: number | null } |
  'unauthorized' | 'conflict'
> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    let rows: LockedProject[];
    try {
      ({ rows } = await client.query<LockedProject>(
        `SELECT ${projectFields} FROM projects
         WHERE id = $1 AND access_token_hash = $2 FOR UPDATE NOWAIT`,
        [id, tokenHash],
      ));
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '55P03') {
        await client.query('ROLLBACK');
        return 'conflict';
      }
      throw error;
    }
    if (!rows[0] || rows[0].status !== 'pending') {
      await client.query('ROLLBACK');
      return rows[0] ? 'conflict' : 'unauthorized';
    }
    const status = await evaluateLocked(client, rows[0], score, false, simulated);
    const { rows: resultRows } = await client.query<{ score: number | null }>(
      'SELECT score FROM projects WHERE id = $1',
      [id],
    );
    await client.query('COMMIT');
    return { status, score: resultRows[0]!.score };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function retryNextProject(db: pg.Pool, score: Scorer, simulated = false): Promise<boolean> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<LockedProject>(
      `SELECT ${projectFields} FROM projects
       WHERE status = 'pending' AND evaluation_retry_at <= now()
         AND evaluation_auto_attempts < $1
       ORDER BY evaluation_retry_at
       LIMIT 1 FOR UPDATE SKIP LOCKED`,
      [MAX_AUTO_ATTEMPTS],
    );
    if (!rows[0]) {
      await client.query('COMMIT');
      return false;
    }
    await evaluateLocked(client, rows[0], score, true, simulated);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function startEvaluationRetries(db: pg.Pool, score: Scorer, simulated = false): () => void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      while (await retryNextProject(db, score, simulated)) { /* Process due projects. */ }
    } catch (error) {
      console.error('Traitement des réévaluations impossible', error);
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => { void run(); }, 5_000);
  timer.unref();
  return () => clearInterval(timer);
}
