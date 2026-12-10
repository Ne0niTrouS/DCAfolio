import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  applyMigration,
  asUser,
  createTestDb,
  createUser,
  type TestDb,
} from './helpers/test-db';

async function stockId(db: TestDb, symbol: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    'select id from public.stocks where symbol = $1',
    [symbol],
  );
  return result.rows[0]!.id;
}

/** Runs `work` as `service_role` without bypassrls hiding a missing grant. */
async function asService<T>(db: TestDb, work: () => Promise<T>): Promise<T> {
  await db.exec('set role service_role');
  try {
    return await work();
  } finally {
    await db.exec('reset role');
  }
}

describe('0008 carries existing prices forward', () => {
  let db: TestDb;
  let cpall: string;
  let ptt: string;

  beforeAll(async () => {
    db = await createTestDb({ before: '0008_price_history.sql' });
    cpall = await stockId(db, 'CPALL');
    ptt = await stockId(db, 'PTT');

    const rows: [string, string, string, boolean][] = [
      // CPALL, Monday: a fetch, then a later fetch that day.
      [cpall, '60.00', '2026-12-07T03:00:00Z', false],
      [cpall, '61.00', '2026-12-07T10:00:00Z', false],
      // CPALL, Wednesday: a failed sync re-published Monday's price as stale.
      // It is not Wednesday's price and must not become one.
      [cpall, '61.00', '2026-12-09T03:00:00Z', true],
      // PTT, Tuesday 23:30 Bangkok — still Tuesday there, Tuesday 16:30 UTC.
      [ptt, '33.00', '2026-12-08T16:30:00Z', false],
      // PTT, a quote read after the close used to be flagged stale too. A
      // different price means it is real, and it is kept.
      [ptt, '34.00', '2026-12-09T11:00:00Z', true],
    ];

    for (const [id, price, capturedAt, isStale] of rows) {
      await db.query(
        `insert into public.market_prices (stock_id, price, provider, captured_at, is_stale)
         values ($1, $2, 'yahoo', $3, $4)`,
        [id, price, capturedAt, isStale],
      );
    }

    await applyMigration(db, '0008_price_history.sql');
  });

  afterAll(async () => {
    await db.close();
  });

  it('dates every price by its Bangkok capture date and keeps one per day', async () => {
    const result = await db.query<{ price: string; price_date: string }>(
      `select price::text, price_date::text from public.market_prices
       where stock_id = $1 order by price_date`,
      [cpall],
    );

    expect(result.rows).toEqual([{ price: '61.0000', price_date: '2026-12-07' }]);
  });

  it('reads the Bangkok date, not the UTC date', async () => {
    const result = await db.query<{ price_date: string }>(
      `select price_date::text from public.market_prices where stock_id = $1 and price = 33`,
      [ptt],
    );

    expect(result.rows[0]!.price_date).toBe('2026-12-08');
  });

  it('keeps a real quote that had been flagged only for arriving after the close', async () => {
    const result = await db.query<{ price: string; is_stale: boolean }>(
      `select price::text, is_stale from public.market_prices where stock_id = $1
       order by price_date desc limit 1`,
      [ptt],
    );

    expect(result.rows[0]).toEqual({ price: '34.0000', is_stale: false });
  });
});

describe('price history', () => {
  let db: TestDb;
  let cpall: string;
  let userId: string;

  beforeAll(async () => {
    db = await createTestDb();
    cpall = await stockId(db, 'CPALL');
    userId = await createUser(db, 'owner@example.com');
  });

  afterAll(async () => {
    await db.close();
  });

  it('refuses a second price for the same stock, date and source', async () => {
    await db.query(
      `insert into public.market_prices (stock_id, price, provider, price_date)
       values ($1, 60, 'yahoo', '2026-12-01')`,
      [cpall],
    );

    await expect(
      db.query(
        `insert into public.market_prices (stock_id, price, provider, price_date)
         values ($1, 61, 'yahoo', '2026-12-01')`,
        [cpall],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it('lets the function update that day instead, as a second sync does', async () => {
    await asService(db, () =>
      db.query(
        `insert into public.market_prices (stock_id, price, provider, price_date)
         values ($1, 62, 'yahoo', '2026-12-01')
         on conflict (stock_id, price_date, provider)
         do update set price = excluded.price, captured_at = excluded.captured_at`,
        [cpall],
      ),
    );

    const result = await db.query<{ price: string }>(
      `select price::text from public.market_prices
       where stock_id = $1 and price_date = '2026-12-01'`,
      [cpall],
    );
    expect(result.rows).toEqual([{ price: '62.0000' }]);
  });

  it('keeps a price from another source on the same day', async () => {
    await db.query(
      `insert into public.market_prices (stock_id, price, provider, price_date)
       values ($1, 63, 'manual', '2026-12-01')`,
      [cpall],
    );
  });

  it('accepts only baht for now', async () => {
    await expect(
      db.query(
        `insert into public.market_prices (stock_id, price, provider, price_date, currency)
         values ($1, 1, 'yahoo', '2026-11-01', 'USD')`,
        [cpall],
      ),
    ).rejects.toThrow(/market_prices_currency_thb_only/);
  });

  it('dates a price that names no date by today in Bangkok', async () => {
    const result = await db.query<{ matches: boolean }>(
      `insert into public.market_prices (stock_id, price, provider)
       values ($1, 1, 'mock')
       returning price_date = (now() at time zone 'Asia/Bangkok')::date as matches`,
      [cpall],
    );
    expect(result.rows[0]!.matches).toBe(true);
  });

  it('serves the newest price date as the latest price, whatever was captured last', async () => {
    const pttId = await stockId(db, 'PTT');
    // Backfilling an older day must not displace the newer one.
    await db.query(
      `insert into public.market_prices (stock_id, price, provider, price_date, captured_at)
       values ($1, 35, 'yahoo', '2026-12-09', '2026-12-09T10:00:00Z'),
              ($1, 30, 'manual', '2026-12-01', '2026-12-10T10:00:00Z')`,
      [pttId],
    );

    const result = await asUser(db, userId, () =>
      db.query<{ price: string; price_date: string }>(
        `select price::text, price_date::text from public.latest_market_prices
         where stock_id = $1`,
        [pttId],
      ),
    );
    expect(result.rows).toEqual([{ price: '35.0000', price_date: '2026-12-09' }]);
  });
});

describe('price sync log', () => {
  let db: TestDb;
  let userId: string;

  beforeAll(async () => {
    db = await createTestDb();
    userId = await createUser(db, 'owner@example.com');
  });

  afterAll(async () => {
    await db.close();
  });

  it('is written by the market-data function', async () => {
    await asService(db, async () => {
      const inserted = await db.query<{ id: string }>(
        `insert into public.price_sync_logs (provider, status) values ('yahoo', 'running')
         returning id`,
      );
      await db.query(
        `update public.price_sync_logs
         set status = 'partial', completed_at = now(), total_assets = 3,
             success_count = 2, failed_count = 1, error_message = 'PTT: no quote'
         where id = $1`,
        [inserted.rows[0]!.id],
      );
    });
  });

  it('is readable by a signed-in user', async () => {
    const result = await asUser(db, userId, () =>
      db.query<{ status: string; failed_count: number }>(
        'select status, failed_count from public.price_sync_logs',
      ),
    );
    expect(result.rows).toEqual([{ status: 'partial', failed_count: 1 }]);
  });

  it('cannot be written from the browser', async () => {
    await asUser(db, userId, async () => {
      await expect(
        db.query(
          `insert into public.price_sync_logs (provider, status) values ('x', 'success')`,
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(db.query('delete from public.price_sync_logs')).rejects.toThrow(
        /permission denied/,
      );
    });
  });

  it('accepts only the statuses the function reports', async () => {
    await expect(
      db.query(`insert into public.price_sync_logs (provider, status) values ('yahoo', 'ok')`),
    ).rejects.toThrow(/price_sync_logs_status_known/);
  });

  it('never counts below zero', async () => {
    await expect(
      db.query(
        `insert into public.price_sync_logs (provider, status, failed_count)
         values ('yahoo', 'failed', -1)`,
      ),
    ).rejects.toThrow(/price_sync_logs_counts_non_negative/);
  });
});
