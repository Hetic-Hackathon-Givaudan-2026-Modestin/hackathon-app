import pg from 'pg';
import { accessSync, constants } from 'node:fs';
import { validateProductionDatabaseUrl } from './productionMigration.js';

export function createDatabasePool(env: NodeJS.ProcessEnv = process.env): pg.Pool {
  const { DATABASE_TARGET } = env;
  if (DATABASE_TARGET && DATABASE_TARGET !== 'supabase' && DATABASE_TARGET !== 'local') {
    throw new Error('DATABASE_TARGET doit être supabase ou local.');
  }
  if (DATABASE_TARGET === 'supabase') {
    if (!env.SUPABASE_DATABASE_URL) throw new Error('SUPABASE_DATABASE_URL est requis.');
    validateProductionDatabaseUrl(env.SUPABASE_DATABASE_URL);
    if (!env.NODE_EXTRA_CA_CERTS) {
      throw new Error('NODE_EXTRA_CA_CERTS est requis pour la connexion Supabase.');
    }
    try {
      accessSync(env.NODE_EXTRA_CA_CERTS, constants.R_OK);
    } catch {
      throw new Error('Le certificat indiqué par NODE_EXTRA_CA_CERTS est inaccessible.');
    }
    return new pg.Pool({
      connectionString: env.SUPABASE_DATABASE_URL,
      options: '-c search_path=hackathon_private,pg_catalog',
    });
  }
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL est requis.');
  return new pg.Pool({ connectionString: env.DATABASE_URL });
}
