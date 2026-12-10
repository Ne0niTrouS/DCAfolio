import type { Stock, TransactionWithStock } from '@dcafolio/shared';
import { describe, expect, it } from 'vitest';

import { toHoldingHistories, type PriceHistoryRow } from '../value-history';

const PTT: Stock = {
  id: 'ptt',
  symbol: 'PTT',
  nameTh: 'ปตท.',
  market: 'SET',
  assetClass: 'thai_stock',
  unit: 'share',
  isActive: true,
};

function purchase(id: string, date: string, invested: string, shares: string) {
  return {
    id,
    userId: 'u',
    stockId: PTT.id,
    purchaseDate: date,
    investedAmount: invested,
    shares,
    createdAt: `${date}T00:00:00Z`,
    updatedAt: `${date}T00:00:00Z`,
    stock: PTT,
  } satisfies TransactionWithStock;
}

function price(date: string, value: string, capturedAt: string, provider = 'yahoo') {
  return {
    stock_id: PTT.id,
    price_date: date,
    price: value,
    provider,
    captured_at: capturedAt,
  } satisfies PriceHistoryRow;
}

describe('toHoldingHistories', () => {
  it('groups purchases and prices by holding', () => {
    const histories = toHoldingHistories(
      [
        purchase('t1', '2026-11-03', '3400', '100'),
        purchase('t2', '2026-12-01', '3500', '100'),
      ],
      [price('2026-11-03', '34.00', '2026-11-03T10:00:00Z')],
    );

    expect(histories).toEqual([
      {
        stockId: 'ptt',
        purchases: [
          { purchaseDate: '2026-11-03', investedAmount: '3400', shares: '100' },
          { purchaseDate: '2026-12-01', investedAmount: '3500', shares: '100' },
        ],
        prices: [{ priceDate: '2026-11-03', price: '34.00' }],
      },
    ]);
  });

  it('keeps one price per day: the one captured last, whichever source wrote it', () => {
    const [history] = toHoldingHistories(
      [purchase('t1', '2026-11-03', '3400', '100')],
      [
        price('2026-11-03', '34.00', '2026-11-03T10:00:00Z', 'yahoo'),
        price('2026-11-03', '34.50', '2026-11-03T12:00:00Z', 'manual'),
      ],
    );

    expect(history!.prices).toEqual([{ priceDate: '2026-11-03', price: '34.50' }]);
  });

  it('ignores prices for something not held', () => {
    const histories = toHoldingHistories(
      [purchase('t1', '2026-11-03', '3400', '100')],
      [{ ...price('2026-11-03', '1', '2026-11-03T10:00:00Z'), stock_id: 'other' }],
    );

    expect(histories[0]!.prices).toEqual([]);
  });
});
