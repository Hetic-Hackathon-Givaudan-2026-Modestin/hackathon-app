import type pg from 'pg';

export function validateProductionDatabaseUrl(connectionString: string): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL doit être une URL PostgreSQL valide.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    url.searchParams.getAll('sslmode').length !== 1 ||
    url.searchParams.get('sslmode') !== 'verify-full' ||
    [...url.searchParams.keys()].some((key) => key !== 'sslmode')
  ) {
    throw new Error('En production, DATABASE_URL doit utiliser uniquement sslmode=verify-full.');
  }
}

export async function assertProductionSchema(client: pg.PoolClient): Promise<void> {
  const { rows } = await client.query<{
    schemas: string[];
    anon_exists: boolean;
    authenticated_exists: boolean;
    anon_access: boolean;
    authenticated_access: boolean;
    can_create: boolean;
  }>(`
    SELECT current_schemas(false)::text[] AS schemas,
      to_regrole('anon') IS NOT NULL AS anon_exists,
      to_regrole('authenticated') IS NOT NULL AS authenticated_exists,
      CASE WHEN to_regrole('anon') IS NULL THEN true
        ELSE has_schema_privilege('anon', 'hackathon_private', 'USAGE') END AS anon_access,
      CASE WHEN to_regrole('authenticated') IS NULL THEN true
        ELSE has_schema_privilege('authenticated', 'hackathon_private', 'USAGE') END AS authenticated_access,
      has_schema_privilege(current_user, 'hackathon_private', 'CREATE') AS can_create
  `);
  const state = rows[0];
  if (
    !state ||
    state.schemas.join(',') !== 'hackathon_private,pg_catalog' ||
    !state.anon_exists ||
    !state.authenticated_exists ||
    state.anon_access ||
    state.authenticated_access ||
    !state.can_create
  ) {
    throw new Error(
      'Le schéma hackathon_private est absent, accessible publiquement ou non accessible au rôle de migration.',
    );
  }
}
