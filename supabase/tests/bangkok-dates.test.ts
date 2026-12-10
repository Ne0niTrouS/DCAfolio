import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asUser, createTestDb, createUser, type TestDb } from './helpers/test-db';

/**
 * "Not in the future" means not after today in Bangkok, where the owner is.
 *
 * The database runs in UTC. Between midnight and 07:00 in Bangkok its
 * `current_date` is still yesterday, so a purchase or dividend recorded for
 * "today" in those hours used to be refused as a future date.
 */
let db: TestDb;
let owner: string;
let stockId: string;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, 'owner@example.com');
  const stock = await db.query<{ id: string }>(
    `select id from public.stocks where symbol = 'PTT'`,
  );
  stockId = stock.rows[0]!.id;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe('bangkok_date', () => {
  it.each([
    ['2026-12-10T16:59:59Z', '2026-12-10'],
    // 01:00 on the 11th in Bangkok is still the 10th in UTC.
    ['2026-12-10T18:00:00Z', '2026-12-11'],
    ['2026-12-10T00:00:00Z', '2026-12-10'],
  ])('reads %s as %s', async (instant, expected) => {
    const result = await db.query<{ day: string }>(
      'select public.bangkok_date($1::timestamptz)::text as day',
      [instant],
    );
    expect(result.rows[0]!.day).toBe(expected);
  });
});

describe('dates that cannot be in the future', () => {
  it.each([
    ['transactions', 'transactions_purchase_date_not_future'],
    ['dividends', 'dividends_pay_date_not_future'],
  ])('%s judge "today" in Bangkok, not in UTC', async (_table, constraint) => {
    const result = await db.query<{ definition: string }>(
      `select pg_get_constraintdef(oid) as definition from pg_constraint where conname = $1`,
      [constraint],
    );
    expect(result.rows[0]!.definition).toContain('bangkok_date()');
    expect(result.rows[0]!.definition).not.toContain('CURRENT_DATE');
  });

  it("accepts today's date in Bangkok at any hour", async () => {
    await asUser(db, owner, async () => {
      await db.query(
        `insert into public.transactions (stock_id, purchase_date, invested_amount, shares)
         values ($1, public.bangkok_date(), 1000, 10)`,
        [stockId],
      );
      await db.query(
        `insert into public.dividends (stock_id, pay_date, amount)
         values ($1, public.bangkok_date(), 100)`,
        [stockId],
      );
    });
  });

  it('still refuses tomorrow in Bangkok', async () => {
    await asUser(db, owner, async () => {
      await expect(
        db.query(
          `insert into public.transactions (stock_id, purchase_date, invested_amount, shares)
           values ($1, public.bangkok_date() + 1, 1000, 10)`,
          [stockId],
        ),
      ).rejects.toThrow(/transactions_purchase_date_not_future/);
      await expect(
        db.query(
          `insert into public.dividends (stock_id, pay_date, amount)
           values ($1, public.bangkok_date() + 1, 100)`,
          [stockId],
        ),
      ).rejects.toThrow(/dividends_pay_date_not_future/);
    });
  });
});
