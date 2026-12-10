import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asUser, createTestDb, createUser, type TestDb } from './helpers/test-db';

let db: TestDb;
let alice: string;
let bob: string;
let stockId: string;
let aliceDividend: string;

beforeAll(async () => {
  db = await createTestDb();
  alice = await createUser(db, 'alice@example.com');
  bob = await createUser(db, 'bob@example.com');
  const stock = await db.query<{ id: string }>(
    `select id from public.stocks where symbol = 'PTT'`,
  );
  stockId = stock.rows[0]!.id;

  const inserted = await asUser(db, alice, () =>
    db.query<{ id: string }>(
      `insert into public.dividends (stock_id, pay_date, amount, note)
       values ($1, '2026-09-10', 1260.00, 'H1 2026') returning id`,
      [stockId],
    ),
  );
  aliceDividend = inserted.rows[0]!.id;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe('dividends — recording', () => {
  it('stamps the signed-in user as the owner, not whatever the client sends', async () => {
    const row = await db.query<{ user_id: string }>(
      'select user_id from public.dividends where id = $1',
      [aliceDividend],
    );
    expect(row.rows[0]!.user_id).toBe(alice);
  });

  it('refuses to record a dividend as someone else', async () => {
    await asUser(db, bob, async () => {
      await expect(
        db.query(
          `insert into public.dividends (user_id, stock_id, pay_date, amount)
           values ($1, $2, '2026-09-10', 100)`,
          [alice, stockId],
        ),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it('stores the amount as numeric, never floating point', async () => {
    const result = await db.query<{ data_type: string }>(
      `select data_type from information_schema.columns
       where table_name = 'dividends' and column_name = 'amount'`,
    );
    expect(result.rows[0]!.data_type).toBe('numeric');
  });

  it.each([
    ['a zero amount', `'2026-09-10', 0`, /dividends_amount_positive/],
    ['a negative amount', `'2026-09-10', -1`, /dividends_amount_positive/],
    ['a pay date in the future', `public.bangkok_date() + 1, 100`, /dividends_pay_date_not_future/],
  ])('rejects %s', async (_label, values, error) => {
    await asUser(db, alice, async () => {
      await expect(
        db.query(
          `insert into public.dividends (stock_id, pay_date, amount) values ($1, ${values})`,
          [stockId],
        ),
      ).rejects.toThrow(error);
    });
  });

  it('stamps updated_at on every update', async () => {
    const before = await db.query<{ updated_at: string }>(
      'select updated_at from public.dividends where id = $1',
      [aliceDividend],
    );
    await asUser(db, alice, () =>
      db.query(`update public.dividends set note = 'edited' where id = $1`, [aliceDividend]),
    );
    const after = await db.query<{ updated_at: string }>(
      'select updated_at from public.dividends where id = $1',
      [aliceDividend],
    );
    expect(new Date(after.rows[0]!.updated_at).getTime()).toBeGreaterThanOrEqual(
      new Date(before.rows[0]!.updated_at).getTime(),
    );
  });
});

describe('RLS — dividends are private to their owner', () => {
  it('lets the owner read their own dividend', async () => {
    const rows = await asUser(db, alice, () => db.query('select id from public.dividends'));
    expect(rows.rows).toHaveLength(1);
  });

  it("hides another user's dividend", async () => {
    const rows = await asUser(db, bob, () => db.query('select id from public.dividends'));
    expect(rows.rows).toHaveLength(0);
  });

  it("cannot change another user's dividend", async () => {
    const result = await asUser(db, bob, () =>
      db.query(`update public.dividends set amount = 1 where id = $1 returning id`, [
        aliceDividend,
      ]),
    );
    expect(result.rows).toHaveLength(0);
  });

  it('cannot hand a dividend to another user', async () => {
    await asUser(db, alice, async () => {
      await expect(
        db.query(`update public.dividends set user_id = $1 where id = $2`, [
          bob,
          aliceDividend,
        ]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("cannot delete another user's dividend", async () => {
    const result = await asUser(db, bob, () =>
      db.query(`delete from public.dividends where id = $1 returning id`, [aliceDividend]),
    );
    expect(result.rows).toHaveLength(0);
  });

  it('is invisible to an anonymous visitor', async () => {
    await db.exec('set role anon');
    try {
      await expect(db.query('select id from public.dividends')).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await db.exec('reset role');
    }
  });

  it('lets the owner delete their own dividend', async () => {
    const result = await asUser(db, alice, () =>
      db.query(`delete from public.dividends where id = $1 returning id`, [aliceDividend]),
    );
    expect(result.rows).toHaveLength(1);
  });
});
