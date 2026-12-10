import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createAuthValue, renderWithAuth } from '@/test/auth-harness';
import { pickOption } from '@/test/combobox';
import { phrase } from '@/test/i18n-harness';

const state = vi.hoisted(() => ({
  dividends: [] as unknown[],
  transactions: [] as unknown[],
  dividendError: null as unknown,
  writes: [] as { table: string; operation: string; payload?: unknown; filters: unknown[] }[],
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let write: (typeof state.writes)[number] | null = null;
      const builder: Record<string, unknown> = {
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            resolve(
              write
                ? { data: null, error: null }
                : {
                    data:
                      table === 'dividends'
                        ? state.dividends
                        : table === 'transactions'
                          ? state.transactions
                          : [],
                    error: table === 'dividends' ? state.dividendError : null,
                  },
            ),
          ),
      };
      for (const method of ['select', 'order', 'gte', 'lte', 'range'])
        builder[method] = () => builder;
      builder.eq = (...args: unknown[]) => {
        write?.filters.push(args);
        return builder;
      };
      for (const operation of ['insert', 'update', 'delete']) {
        builder[operation] = (payload?: unknown) => {
          write = { table, operation, payload, filters: [] };
          state.writes.push(write);
          return builder;
        };
      }
      return builder;
    },
  },
}));

const { DividendsPage } = await import('@/pages/DividendsPage');

const PTT = {
  id: 'stock-ptt',
  symbol: 'PTT',
  name_th: 'บริษัท ปตท. จำกัด (มหาชน)',
  market: 'SET',
  asset_class: 'thai_stock',
  unit: 'share',
  is_active: true,
};

function dividendRow(id: string, amount: string, payDate: string, note: string | null = null) {
  return {
    id,
    user_id: 'user-1',
    stock_id: PTT.id,
    pay_date: payDate,
    amount,
    note,
    created_at: `${payDate}T10:00:00.000Z`,
    updated_at: `${payDate}T10:00:00.000Z`,
    stocks: PTT,
  };
}

function render() {
  return renderWithAuth(<DividendsPage />, {
    auth: createAuthValue({ status: 'authenticated' }),
  });
}

beforeEach(() => {
  state.dividendError = null;
  state.writes = [];
  state.transactions = [
    {
      id: 't1',
      user_id: 'user-1',
      stock_id: PTT.id,
      purchase_date: '2026-08-09',
      invested_amount: '20000.00',
      shares: '600',
      created_at: '2026-08-09T10:00:00.000Z',
      updated_at: '2026-08-09T10:00:00.000Z',
      stocks: PTT,
    },
  ];
  state.dividends = [
    dividendRow('d1', '660.50', '2026-11-10'),
    dividendRow('d2', '540.00', '2026-09-10', 'H1 2026'),
  ];
});

describe('DividendsPage', () => {
  it('lists every dividend, newest first, with the total received', async () => {
    render();

    const list = await screen.findByRole('list', { name: phrase('dividend.title') });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('10/11/2026')).toBeInTheDocument();
    expect(within(items[0]!).getByText('฿660.50')).toBeInTheDocument();
    expect(within(items[1]!).getByText('H1 2026')).toBeInTheDocument();

    expect(screen.getByText('฿1,200.50')).toBeInTheDocument();
    expect(screen.getByText(phrase('dividend.count', { count: '2' }))).toBeInTheDocument();
  });

  it('says plainly when nothing has been recorded', async () => {
    state.dividends = [];
    render();

    expect(await screen.findByText(phrase('dividend.emptyTitle'))).toBeInTheDocument();
  });

  it('asks for a purchase first when nothing is held', async () => {
    state.dividends = [];
    state.transactions = [];
    render();

    expect(await screen.findByText(phrase('dividend.noHoldings'))).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: phrase('dividend.add') }),
    ).not.toBeInTheDocument();
  });

  it('records a dividend against a held asset, never naming an owner', async () => {
    render();
    await userEvent.click(await screen.findByRole('button', { name: phrase('dividend.add') }));

    const dialog = await screen.findByRole('dialog');
    await pickOption(phrase('dividend.asset'), /^PTT/);
    await userEvent.clear(within(dialog).getByLabelText(phrase('dividend.payDate')));
    await userEvent.type(
      within(dialog).getByLabelText(phrase('dividend.payDate')),
      '2026-10-01',
    );
    await userEvent.type(within(dialog).getByLabelText(phrase('dividend.amount')), '1260.50');
    await userEvent.type(
      within(dialog).getByLabelText(phrase('dividend.note')),
      '  Final 2026 ',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: phrase('dividend.add') }));

    await waitFor(() => expect(state.writes).toHaveLength(1));
    expect(state.writes[0]).toMatchObject({
      table: 'dividends',
      operation: 'insert',
      payload: {
        stock_id: PTT.id,
        pay_date: '2026-10-01',
        amount: '1260.50',
        note: 'Final 2026',
      },
    });
    expect(state.writes[0]!.payload).not.toHaveProperty('user_id');
  });

  it('catches a missing amount before sending anything', async () => {
    render();
    await userEvent.click(await screen.findByRole('button', { name: phrase('dividend.add') }));

    const dialog = await screen.findByRole('dialog');
    await pickOption(phrase('dividend.asset'), /^PTT/);
    await userEvent.click(within(dialog).getByRole('button', { name: phrase('dividend.add') }));

    expect(within(dialog).getByText(phrase('dividend.amountRequired'))).toBeInTheDocument();
    expect(state.writes).toHaveLength(0);
  });

  it('edits a dividend in place', async () => {
    render();
    const list = await screen.findByRole('list', { name: phrase('dividend.title') });
    const [first] = within(list).getAllByRole('listitem');
    await userEvent.click(within(first!).getByRole('button', { name: phrase('common.edit') }));

    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByLabelText(phrase('dividend.amount'));
    expect(amount).toHaveValue('660.50');
    await userEvent.clear(amount);
    await userEvent.type(amount, '700');
    await userEvent.click(within(dialog).getByRole('button', { name: phrase('common.save') }));

    await waitFor(() => expect(state.writes).toHaveLength(1));
    expect(state.writes[0]).toMatchObject({
      operation: 'update',
      payload: { amount: '700' },
      filters: [['id', 'd1']],
    });
  });

  it('deletes a dividend after confirming', async () => {
    render();
    const list = await screen.findByRole('list', { name: phrase('dividend.title') });
    const [, second] = within(list).getAllByRole('listitem');
    await userEvent.click(
      within(second!).getByRole('button', { name: phrase('common.delete') }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(phrase('dividend.deleteWarning'))).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole('button', { name: phrase('common.delete') }),
    );

    await waitFor(() => expect(state.writes).toHaveLength(1));
    expect(state.writes[0]).toMatchObject({ operation: 'delete', filters: [['id', 'd2']] });
  });

  it('reports a failure to load', async () => {
    state.dividendError = { message: 'boom' };
    render();

    expect(await screen.findByText(phrase('dividend.loadError'))).toBeInTheDocument();
  });
});
