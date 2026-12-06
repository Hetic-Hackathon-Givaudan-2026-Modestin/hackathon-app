import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { assertProductionSchema, validateProductionDatabaseUrl } from './productionMigration.js';

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL est requis pour la migration.');
}

const production = process.env.MIGRATION_TARGET === 'production';
if (production) validateProductionDatabaseUrl(process.env.DATABASE_URL);

const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ...(production ? { options: '-c search_path=hackathon_private,pg_catalog' } : {}),
});
try {
  const client = await db.connect();
  try {
    if (production) await assertProductionSchema(client);
    for (const name of [
      '001-users.sql',
      '002-sessions.sql',
      '003-projects.sql',
      '004-project-chat.sql',
      '005-guided-project-brief.sql',
      '006-project-evaluation-retry.sql',
      '007-mock-chat-state.sql',
      '008-knowde-catalogue.sql',
      '009-questions.sql',
      '010-simulated-score.sql',
      '011-simulated-orders.sql',
    ]) {
      const migration = await readFile(
        new URL(`../../db/migrations/${name}`, import.meta.url),
        'utf8',
      );
      await client.query(migration);
      console.log(`Migration ${name} appliquée.`);
    }
  } finally {
    client.release();
  }
} finally {
  await db.end();
}
