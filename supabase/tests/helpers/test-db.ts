import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
const supabaseDir = join(here, '..', '..');

/**
 * Minimal stand-in for the parts of Supabase the migrations depend on:
 * the `auth` schema, an `auth.users` table, the `auth.uid()` helper and the
 * three Supabase roles.
 *
 * `auth.uid()` reads a session setting, which is exactly how Supabase resolves
 * the caller's identity from the JWT — so RLS policies behave here the way they
 * behave in production.
 */
const SUPABASE_SHIM = `
  create schema if not exists auth;
  create schema if not exists extensions;

  create table if not exists auth.users (
    id    uuid primary key default gen_random_uuid(),
    email text unique
  );

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;

  -- Supabase's own definition: every claim of the caller's JWT, as jsonb.
  create or replace function auth.jwt()
  returns jsonb
  language sql
  stable
  as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')
    )::jsonb;
  $$;

  do $$
  begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
      create role anon nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then
      create role authenticated nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then
      create role service_role nologin bypassrls;
    end if;
  end
  $$;

  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;

  -- The worst case for default privileges. What a hosted project grants on new
  -- tables varies — this one's production project granted service_role
  -- nothing (see 0006), others grant every API role everything. Granting all
  -- here means a migration that forgets to revoke is caught by grants.test.ts
  -- instead of shipping a table anon can read.
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
`;

export const MIGRATIONS = [
  '0001_init.sql',
  '0002_indexes.sql',
  '0003_rls.sql',
  '0004_seed_stocks.sql',
  '0005_more_stocks.sql',
  '0006_service_role_grants.sql',
  '0007_drop_stock_admin_grants.sql',
  '0008_price_history.sql',
  '0009_asset_classes.sql',
  '0010_dividends.sql',
  '0011_bangkok_dates.sql',
  '0012_one_running_sync.sql',
  '0013_exact_grants.sql',
  '0014_seed_funds.sql',
  '0015_scbam_nav.sql',
  '0016_oauth_read_only.sql',
];

export function migrationPath(migration: string): string {
  return join(supabaseDir, 'migrations', migration);
}

export type TestDb = PGlite;

/**
 * Boots an in-memory Postgres with the Supabase shim and every migration
 * applied. The stock master is migration 0004, so it arrives automatically —
 * exactly as it does on a real project after `supabase db push`.
 */
export async function createTestDb(
  options: { before?: (typeof MIGRATIONS)[number] } = {},
): Promise<TestDb> {
  const db = new PGlite();
  await db.exec(SUPABASE_SHIM);

  // `before` stops short of one migration, so a test can seed the data that
  // migration has to carry forward and then apply it with `applyMigration`.
  const stop = options.before ? MIGRATIONS.indexOf(options.before) : MIGRATIONS.length;
  for (const migration of MIGRATIONS.slice(0, stop)) {
    await applyMigration(db, migration);
  }

  return db;
}

export async function applyMigration(db: TestDb, migration: string): Promise<void> {
  await db.exec(await readFile(migrationPath(migration), 'utf8'));
}

/** Creates an auth user and returns its id. */
export async function createUser(db: TestDb, email: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    'insert into auth.users (email) values ($1) returning id',
    [email],
  );
  const row = result.rows[0];
  if (!row) throw new Error(`Failed to create auth user ${email}`);
  return row.id;
}

/**
 * Runs `work` as the `authenticated` role with `auth.uid()` resolving to
 * `userId` — i.e. exactly as a signed-in browser client would run it, with RLS
 * enforced.
 */
export async function asUser<T>(
  db: TestDb,
  userId: string,
  work: () => Promise<T>,
): Promise<T> {
  return asClaims(db, { sub: userId }, work);
}

/**
 * Runs `work` as `userId` holding a token issued to an OAuth client — what
 * Claude holds after the owner connects it — rather than a browser session.
 */
export async function asOAuthClient<T>(
  db: TestDb,
  userId: string,
  clientId: string,
  work: () => Promise<T>,
): Promise<T> {
  return asClaims(db, { sub: userId, client_id: clientId }, work);
}

async function asClaims<T>(
  db: TestDb,
  claims: { sub: string } & Record<string, string>,
  work: () => Promise<T>,
): Promise<T> {
  // Session-scoped, not `set local`: PGlite autocommits each statement, so a
  // transaction-local setting would be gone by the time `work` runs.
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', claims.sub]);
  await db.query('select set_config($1, $2, false)', [
    'request.jwt.claims',
    JSON.stringify(claims),
  ]);
  await db.exec('set role authenticated');
  try {
    return await work();
  } finally {
    await db.exec('reset role');
  }
}

/** Runs `work` with full privileges, bypassing RLS — stands in for the service role. */
export async function asServiceRole<T>(db: TestDb, work: () => Promise<T>): Promise<T> {
  await db.exec('reset role');
  return work();
}
