import { describe, expect, it } from 'vitest';

import { MANUAL_PROVIDER_ID, validateManualPrice } from '../functions/_shared/manual-price.ts';

const TODAY = '2026-12-10';
const STOCK = '7d6f2b9e-1c3a-4b8e-9f0d-2a5c6e7f8a9b';

describe('validateManualPrice', () => {
  it('accepts a positive price for today or an earlier day', () => {
    expect(
      validateManualPrice({ stockId: STOCK, priceDate: '2026-12-09', price: '60450' }, TODAY),
    ).toEqual({ ok: true, value: { stockId: STOCK, priceDate: '2026-12-09', price: '60450' } });
  });

  it('keeps up to four decimals, as a fund NAV has', () => {
    const result = validateManualPrice(
      { stockId: STOCK, priceDate: TODAY, price: ' 12.3456 ' },
      TODAY,
    );
    expect(result).toEqual({
      ok: true,
      value: { stockId: STOCK, priceDate: TODAY, price: '12.3456' },
    });
  });

  it('accepts thousands separators the way people type them', () => {
    const result = validateManualPrice(
      { stockId: STOCK, priceDate: TODAY, price: '60,450.00' },
      TODAY,
    );
    expect(result).toMatchObject({ ok: true, value: { price: '60450.00' } });
  });

  it.each([
    ['missing', undefined, 'manualPrice.priceRequired'],
    ['blank', '  ', 'manualPrice.priceRequired'],
    ['zero', '0', 'manualPrice.pricePositive'],
    ['negative', '-5', 'manualPrice.pricePositive'],
    ['not a number', 'abc', 'manualPrice.pricePositive'],
    ['five decimals', '12.34567', 'manualPrice.priceDecimals'],
    ['exponent notation', '1e3', 'manualPrice.pricePositive'],
  ])('refuses a %s price', (_label, price, key) => {
    expect(validateManualPrice({ stockId: STOCK, priceDate: TODAY, price }, TODAY)).toEqual({
      ok: false,
      error: key,
    });
  });

  it('refuses a price for a day that has not happened', () => {
    expect(
      validateManualPrice({ stockId: STOCK, priceDate: '2026-12-11', price: '1' }, TODAY),
    ).toEqual({ ok: false, error: 'manualPrice.dateFuture' });
  });

  it.each([undefined, '', '10/12/2026', '2026-02-30'])('refuses the date %j', (priceDate) => {
    expect(validateManualPrice({ stockId: STOCK, priceDate, price: '1' }, TODAY)).toEqual({
      ok: false,
      error: 'manualPrice.dateRequired',
    });
  });

  it('refuses a request that names no asset', () => {
    expect(validateManualPrice({ priceDate: TODAY, price: '1' }, TODAY)).toEqual({
      ok: false,
      error: 'error.generic',
    });
    expect(validateManualPrice(null, TODAY)).toEqual({ ok: false, error: 'error.generic' });
  });

  it('names manual prices as their own source', () => {
    expect(MANUAL_PROVIDER_ID).toBe('manual');
  });
});
