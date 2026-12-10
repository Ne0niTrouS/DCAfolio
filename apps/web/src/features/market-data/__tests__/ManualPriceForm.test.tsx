import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as EdgeFunctionModule from '@/lib/edge-function';
import { EdgeFunctionError } from '@/lib/edge-function';
import { phrase } from '@/test/i18n-harness';
import { renderWithQuery } from '@/test/query-harness';

const invoke = vi.hoisted(() => vi.fn());

vi.mock('@/lib/edge-function', async (original) => ({
  ...(await original<typeof EdgeFunctionModule>()),
  invokeEdgeFunction: invoke,
}));

const { ManualPriceForm } = await import('../ManualPriceForm');

const TODAY = '2026-12-10';

function setup() {
  renderWithQuery(<ManualPriceForm stockId="gold-1" unit="baht_weight" today={TODAY} />);
}

async function open() {
  await userEvent.click(screen.getByRole('button', { name: phrase('manualPrice.open') }));
}

function priceField() {
  return screen.getByLabelText(
    phrase('manualPrice.price', { unit: phrase('unit.baht_weight') }),
  );
}

beforeEach(() => {
  invoke.mockReset();
});

describe('ManualPriceForm', () => {
  it('stays out of the way until asked for', () => {
    setup();
    expect(screen.queryByLabelText(phrase('manualPrice.date'))).not.toBeInTheDocument();
  });

  it('asks for the price in the unit of the asset, dated today by default', async () => {
    setup();
    await open();

    expect(priceField()).toBeInTheDocument();
    expect(screen.getByLabelText(phrase('manualPrice.date'))).toHaveValue(TODAY);
  });

  it('sends the asset, the date and the price', async () => {
    invoke.mockResolvedValue({ saved: true });
    setup();
    await open();

    await userEvent.type(priceField(), '60,450');
    await userEvent.click(screen.getByRole('button', { name: phrase('manualPrice.save') }));

    expect(invoke).toHaveBeenCalledWith('manual-price', {
      stockId: 'gold-1',
      priceDate: TODAY,
      price: '60,450',
    });
    expect(
      await screen.findByText(
        phrase('manualPrice.saved', { price: '฿60,450.00', date: '10/12/2026' }),
      ),
    ).toBeInTheDocument();
  });

  it('catches a bad price before sending anything', async () => {
    setup();
    await open();

    await userEvent.type(priceField(), '0');
    await userEvent.click(screen.getByRole('button', { name: phrase('manualPrice.save') }));

    expect(screen.getByText(phrase('manualPrice.pricePositive'))).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("states the server's reason when it refuses", async () => {
    invoke.mockRejectedValue(new EdgeFunctionError('manualPrice.notHeld'));
    setup();
    await open();

    await userEvent.type(priceField(), '100');
    await userEvent.click(screen.getByRole('button', { name: phrase('manualPrice.save') }));

    expect(await screen.findByText(phrase('manualPrice.notHeld'))).toBeInTheDocument();
  });
});
