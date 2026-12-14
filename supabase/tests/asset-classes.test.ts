import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDb, type TestDb } from './helpers/test-db';

describe('asset classes', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDb();
  });

  afterAll(async () => {
    await db.close();
  });

  it('carries every existing stock forward as a Thai stock held in shares', async () => {
    const result = await db.query<{ asset_class: string; unit: string; currency: string }>(
      `select distinct asset_class, unit, currency from public.stocks where market = 'SET'`,
    );
    expect(result.rows).toEqual([
      { asset_class: 'thai_stock', unit: 'share', currency: 'THB' },
    ]);
  });

  it('defaults a new symbol to a Thai stock', async () => {
    const result = await db.query<{ asset_class: string; unit: string }>(
      `insert into public.stocks (symbol, name_th) values ('ZZZZ', 'ทดสอบ')
       returning asset_class, unit`,
    );
    expect(result.rows[0]).toEqual({ asset_class: 'thai_stock', unit: 'share' });
  });

  it('registers gold 96.5% in baht-weight, priced at the association buying price', async () => {
    const result = await db.query<{
      market: string;
      asset_class: string;
      unit: string;
      provider_symbol: string;
    }>(
      `select market, asset_class, unit, provider_symbol from public.stocks
       where symbol = 'GOLD965'`,
    );
    expect(result.rows).toEqual([
      {
        market: 'GOLD',
        asset_class: 'gold',
        unit: 'baht_weight',
        provider_symbol: 'association-bid',
      },
    ]);
  });

  it.each([
    ['SCBS&P500A', 'M0643_2555:SCBS&P500A', 'กองทุนเปิดไทยพาณิชย์หุ้นยูเอส ชนิดสะสมมูลค่า'],
    [
      'SCBNDQ(A)',
      'M0311_2564:SCBNDQ(A)',
      'กองทุนเปิดไทยพาณิชย์ หุ้นยูเอส เอ็นดีคิว ชนิดสะสมมูลค่า',
    ],
  ])(
    'registers %s as a fund priced from its SEC project and class',
    async (symbol, providerSymbol, nameTh) => {
      const result = await db.query(
        `select market, asset_class, unit, provider_symbol, name_th from public.stocks where symbol = $1`,
        [symbol],
      );
      expect(result.rows).toEqual([
        {
          market: 'FUND',
          asset_class: 'mutual_fund',
          unit: 'unit',
          provider_symbol: providerSymbol,
          name_th: nameTh,
        },
      ]);
    },
  );

  it.each([
    ['SCBS&P500A', 'SCBSP500A'],
    ['SCBNDQ(A)', 'SCBNDQ(A)'],
  ])('also prices %s from the SCBAM NAV file %s', async (symbol, code) => {
    const result = await db.query(`select amc_nav_code from public.stocks where symbol = $1`, [
      symbol,
    ]);
    expect(result.rows).toEqual([{ amc_nav_code: code }]);
  });

  it('leaves every other asset without a fund-house NAV file', async () => {
    const result = await db.query<{ count: number }>(
      `select count(*)::int as count from public.stocks
       where amc_nav_code is not null and symbol not in ('SCBS&P500A', 'SCBNDQ(A)')`,
    );
    expect(result.rows[0]?.count).toBe(0);
  });

  it.each([
    ['a path', '../x'],
    ['an ampersand, which the file names drop', 'SCBS&P500A'],
    ['a space', 'SCB X'],
    ['an empty code', ''],
  ])('refuses a fund-house NAV code with %s', async (_label, code) => {
    await expect(
      db.query(
        `insert into public.stocks (symbol, name_th, market, asset_class, unit, amc_nav_code)
         values ('BADCODE', 'ทดสอบ', 'FUND', 'mutual_fund', 'unit', $1)`,
        [code],
      ),
    ).rejects.toThrow(/stocks_amc_nav_code_format/);
  });

  it('refuses a fund-house NAV code on anything but a fund', async () => {
    await expect(
      db.query(
        `insert into public.stocks (symbol, name_th, amc_nav_code) values ('NOTFUND', 'ทดสอบ', 'PTT')`,
      ),
    ).rejects.toThrow(/stocks_amc_nav_code_funds_only/);
  });

  it('accepts a mutual fund held in units', async () => {
    await db.query(
      `insert into public.stocks (symbol, name_th, market, asset_class, unit, provider_symbol)
       values ('TESTFUND', 'กองทุนทดสอบ', 'FUND', 'mutual_fund', 'unit', 'M0000_2560:main')`,
    );
  });

  it.each([
    ['a fund on the SET market', `'SET', 'mutual_fund', 'unit'`],
    ['a fund counted in shares', `'FUND', 'mutual_fund', 'share'`],
    ['gold counted in units', `'GOLD', 'gold', 'unit'`],
    ['a stock in baht-weight', `'SET', 'thai_stock', 'baht_weight'`],
  ])('refuses %s', async (_label, values) => {
    await expect(
      db.query(
        `insert into public.stocks (symbol, name_th, market, asset_class, unit)
         values ('MISMATCH', 'ไม่ตรง', ${values})`,
      ),
    ).rejects.toThrow(/stocks_class_consistent/);
  });

  it('refuses an unknown asset class', async () => {
    await expect(
      db.query(
        `insert into public.stocks (symbol, name_th, asset_class) values ('BTC', 'บิตคอยน์', 'crypto')`,
      ),
    ).rejects.toThrow(/stocks_asset_class_known/);
  });

  it('accepts only baht', async () => {
    await expect(
      db.query(
        `insert into public.stocks (symbol, name_th, currency) values ('USDX', 'ทดสอบ', 'USD')`,
      ),
    ).rejects.toThrow(/stocks_currency_thb_only/);
  });

  it('lets a fund hold fractional units to four decimals', async () => {
    const result = await db.query<{ scale: number }>(
      `select numeric_scale as scale from information_schema.columns
       where table_name = 'transactions' and column_name = 'shares'`,
    );
    expect(result.rows[0]!.scale).toBe(4);
  });
});

describe('latest prices know their asset class', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDb();
  });

  afterAll(async () => {
    await db.close();
  });

  it('serves the class beside each price, so staleness can be judged per class', async () => {
    const gold = await db.query<{ id: string }>(
      `select id from public.stocks where symbol = 'GOLD965'`,
    );
    await db.query(
      `insert into public.market_prices (stock_id, price, provider, price_date)
       values ($1, 60450, 'huasengheng', '2026-12-10')`,
      [gold.rows[0]!.id],
    );

    const result = await db.query<{ symbol: string; asset_class: string }>(
      `select symbol, asset_class from public.latest_market_prices`,
    );
    expect(result.rows).toEqual([{ symbol: 'GOLD965', asset_class: 'gold' }]);
  });
});
