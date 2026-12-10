import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDb, type TestDb } from './helpers/test-db';

/**
 * The exact table privileges of every API role, checked against a database
 * whose defaults grant everything to everyone (see helpers/test-db.ts). Row
 * Level Security decides which rows; these decide which tables at all, and
 * service_role bypasses RLS, so for it they are the only line.
 */
const PRIVILEGES = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] as const;

const EXPECTED: Record<string, Record<string, string[]>> = {
  anon: {},
  authenticated: {
    dividends: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
    latest_market_prices: ['SELECT'],
    market_prices: ['SELECT'],
    price_sync_logs: ['SELECT'],
    profiles: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
    stocks: ['SELECT'],
    transactions: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  },
  // What market-data and manual-price do, and nothing more: no profiles, no
  // dividends, no writes to anyone's own records.
  service_role: {
    latest_market_prices: ['SELECT'],
    market_prices: ['SELECT', 'INSERT', 'UPDATE'],
    price_sync_logs: ['SELECT', 'INSERT', 'UPDATE'],
    stocks: ['SELECT'],
    transactions: ['SELECT'],
  },
};

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function privilegesOf(role: string): Promise<Record<string, string[]>> {
  const result = await db.query<{ name: string; privilege: string }>(
    `select c.relname as name, p.privilege
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       cross join unnest($2::text[]) as p(privilege)
      where n.nspname = 'public'
        and c.relkind in ('r', 'v')
        and has_table_privilege($1, c.oid, p.privilege)
      order by c.relname`,
    [role, PRIVILEGES],
  );

  const byTable: Record<string, string[]> = {};
  for (const row of result.rows) (byTable[row.name] ??= []).push(row.privilege);
  for (const name of Object.keys(byTable)) {
    byTable[name]!.sort(
      (a, b) => PRIVILEGES.indexOf(a as never) - PRIVILEGES.indexOf(b as never),
    );
  }
  return byTable;
}

describe('table privileges', () => {
  it.each(Object.keys(EXPECTED))('%s holds exactly what it needs', async (role) => {
    expect(await privilegesOf(role)).toEqual(EXPECTED[role]);
  });

  it('gives anon nothing on a table created after the migrations', async () => {
    await db.exec('create table public.later_table (id int)');
    expect((await privilegesOf('anon'))['later_table']).toBeUndefined();
    await db.exec('drop table public.later_table');
  });
});
