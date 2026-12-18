import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  asOAuthClient,
  asUser,
  createTestDb,
  createUser,
  type TestDb,
} from './helpers/test-db';

/**
 * Claude holds an OAuth token for the owner once the connector is approved.
 * The MCP tools only read, but the token itself would let PostgREST write, so
 * the database refuses writes from any token issued to an OAuth client.
 */
let db: TestDb;
let owner: string;
let stockId: string;
let transactionId: string;
let dividendId: string;

const CLAUDE = 'oauth-client-claude';

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, 'owner@example.com');
  stockId = (
    await db.query<{ id: string }>(`select id from public.stocks where symbol = 'PTT'`)
  ).rows[0]!.id;
  await asUser(db, owner, async () => {
    await db.query(`insert into public.profiles (user_id, display_name) values ($1, 'Owner')`, [
      owner,
    ]);
    transactionId = (
      await db.query<{ id: string }>(
        `insert into public.transactions (stock_id, purchase_date, invested_amount, shares)
         values ($1, '2026-08-01', 1000, 30) returning id`,
        [stockId],
      )
    ).rows[0]!.id;
    dividendId = (
      await db.query<{ id: string }>(
        `insert into public.dividends (stock_id, pay_date, amount)
         values ($1, '2026-08-10', 50) returning id`,
        [stockId],
      )
    ).rows[0]!.id;
  });
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe('a token issued to an OAuth client', () => {
  it("reads the owner's purchases and dividends", async () => {
    const counts = await asOAuthClient(db, owner, CLAUDE, async () => ({
      transactions: (await db.query('select id from public.transactions')).rows.length,
      dividends: (await db.query('select id from public.dividends')).rows.length,
    }));

    expect(counts).toEqual({ transactions: 1, dividends: 1 });
  });

  it.each([
    [
      'insert a purchase',
      `insert into public.transactions (stock_id, purchase_date, invested_amount, shares)
       values ('STOCK', '2026-08-02', 1, 1)`,
    ],
    ['change a purchase', `update public.transactions set shares = 999 where id = 'TX'`],
    ['delete a purchase', `delete from public.transactions where id = 'TX'`],
    [
      'insert a dividend',
      `insert into public.dividends (stock_id, pay_date, amount) values ('STOCK', '2026-08-11', 1)`,
    ],
    ['change a dividend', `update public.dividends set amount = 999 where id = 'DIV'`],
    ['delete a dividend', `delete from public.dividends where id = 'DIV'`],
    ['change the profile', `update public.profiles set display_name = 'x'`],
  ])('cannot %s', async (_label, sql) => {
    const statement = sql
      .replace('STOCK', stockId)
      .replace('TX', transactionId)
      .replace('DIV', dividendId);

    const changed = await asOAuthClient(db, owner, CLAUDE, async () => {
      try {
        return (await db.query(statement)).affectedRows ?? 0;
      } catch {
        return 0;
      }
    });

    expect(changed).toBe(0);
  });

  it('leaves the rows as they were', async () => {
    const row = await db.query<{ shares: string }>(
      'select shares::text from public.transactions where id = $1',
      [transactionId],
    );
    expect(row.rows[0]!.shares).toBe('30.0000');
  });
});

describe('a browser session', () => {
  it('still records, changes and deletes', async () => {
    const changed = await asUser(db, owner, async () => {
      const inserted = await db.query<{ id: string }>(
        `insert into public.transactions (stock_id, purchase_date, invested_amount, shares)
         values ($1, '2026-08-03', 10, 1) returning id`,
        [stockId],
      );
      const id = inserted.rows[0]!.id;
      const updated = await db.query(
        'update public.transactions set shares = 2 where id = $1',
        [id],
      );
      const deleted = await db.query('delete from public.transactions where id = $1', [id]);
      return [inserted.rows.length, updated.affectedRows, deleted.affectedRows];
    });

    expect(changed).toEqual([1, 1, 1]);
  });
});
