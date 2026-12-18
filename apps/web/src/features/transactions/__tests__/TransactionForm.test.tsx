import type { Stock } from '@dcafolio/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickOption } from '@/test/combobox';
import { phrase } from '@/test/i18n-harness';

import { TransactionForm } from '../TransactionForm';

const TODAY = '2026-08-20';

const STOCKS: Stock[] = [
  {
    id: 'stock-cpall',
    symbol: 'CPALL',
    nameTh: 'บริษัท ซีพี ออลล์ จำกัด (มหาชน)',
    market: 'SET',
    assetClass: 'thai_stock',
    unit: 'share',
    isActive: true,
  },
  {
    id: 'stock-ptt',
    symbol: 'PTT',
    nameTh: 'บริษัท ปตท. จำกัด (มหาชน)',
    market: 'SET',
    assetClass: 'thai_stock',
    unit: 'share',
    isActive: true,
  },
  {
    id: 'fund-scbsp500a',
    symbol: 'SCBS&P500A',
    nameTh: 'กองทุนเปิดไทยพาณิชย์หุ้นยูเอส ชนิดสะสมมูลค่า',
    market: 'FUND',
    assetClass: 'mutual_fund',
    unit: 'unit',
    isActive: true,
  },
  {
    id: 'fund-scbndq-a',
    symbol: 'SCBNDQ(A)',
    nameTh: 'กองทุนเปิดไทยพาณิชย์ หุ้นยูเอส เอ็นดีคิว ชนิดสะสมมูลค่า',
    market: 'FUND',
    assetClass: 'mutual_fund',
    unit: 'unit',
    isActive: true,
  },
  {
    id: 'asset-gold',
    symbol: 'GOLD965',
    nameTh: 'ทองคำแท่ง 96.5%',
    market: 'GOLD',
    assetClass: 'gold',
    unit: 'baht_weight',
    isActive: true,
  },
];

function classButton(assetClass: 'thai_stock' | 'mutual_fund' | 'gold') {
  return within(screen.getByRole('group', { name: phrase('purchase.assetClass') })).getByRole(
    'button',
    { name: phrase(`assetClass.${assetClass}`) },
  );
}

function setup(props: Partial<Parameters<typeof TransactionForm>[0]> = {}) {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  render(
    <TransactionForm
      stocks={STOCKS}
      today={TODAY}
      submitLabel={phrase('common.addPurchase')}
      onSubmit={onSubmit}
      onCancel={onCancel}
      {...props}
    />,
  );
  return { onSubmit, onCancel };
}

describe('TransactionForm', () => {
  it('asks only for what actually happened', () => {
    setup();

    expect(screen.getByLabelText(phrase('purchase.purchaseDate'))).toBeInTheDocument();
    expect(screen.getByLabelText(phrase('purchase.asset.thai_stock'))).toBeInTheDocument();
    expect(screen.getByLabelText(phrase('purchase.investedAmount'))).toBeInTheDocument();
    expect(screen.getByLabelText(phrase('received.share'))).toBeInTheDocument();
    // The user is never asked to type the purchase price.
    expect(screen.queryByLabelText(/price/i)).not.toBeInTheDocument();
  });

  it('asks for the quantity in the unit of the asset chosen', async () => {
    setup();

    await userEvent.click(classButton('gold'));

    expect(screen.getByLabelText(phrase('received.baht_weight'))).toBeInTheDocument();
    expect(screen.queryByLabelText(phrase('received.share'))).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(phrase('purchase.investedAmount')), '121000');
    await userEvent.type(screen.getByLabelText(phrase('received.baht_weight')), '2');

    expect(
      screen.getByText(phrase('per.baht_weight', { value: '฿60,500.00' })),
    ).toBeInTheDocument();
  });

  it('derives the price per share while the user types', async () => {
    setup();

    expect(screen.getByText('—')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(phrase('purchase.investedAmount')), '12500');
    await userEvent.type(screen.getByLabelText(phrase('received.share')), '200');

    expect(screen.getByText(phrase('per.share', { value: '฿62.50' }))).toBeInTheDocument();
  });

  it('shows no derived price until both fields are usable', async () => {
    setup();

    await userEvent.type(screen.getByLabelText(phrase('purchase.investedAmount')), '12500');
    await userEvent.type(screen.getByLabelText(phrase('received.share')), '0');

    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('defaults the purchase date to today and refuses a future one', async () => {
    const { onSubmit } = setup();

    const date = screen.getByLabelText(phrase('purchase.purchaseDate'));
    expect(date).toHaveValue(TODAY);
    expect(date).toHaveAttribute('max', TODAY);

    await userEvent.clear(date);
    await userEvent.type(date, '2026-08-21');
    await pickOption(phrase('purchase.asset.thai_stock'), /^CPALL/);
    await userEvent.type(screen.getByLabelText(phrase('purchase.investedAmount')), '12500');
    await userEvent.type(screen.getByLabelText(phrase('received.share')), '200');
    await userEvent.click(screen.getByRole('button', { name: phrase('common.addPurchase') }));

    expect(screen.getByText(phrase('validation.futureDate'))).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('blocks submission until every field is valid', async () => {
    const { onSubmit } = setup();

    await userEvent.click(screen.getByRole('button', { name: phrase('common.addPurchase') }));

    expect(screen.getByText(phrase('validation.selectStock'))).toBeInTheDocument();
    expect(screen.getByText(phrase('validation.investedAmountRequired'))).toBeInTheDocument();
    expect(screen.getByText(phrase('validation.sharesRequired'))).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a complete purchase', async () => {
    const { onSubmit } = setup();

    await pickOption(phrase('purchase.asset.thai_stock'), /^CPALL/);
    await userEvent.type(screen.getByLabelText(phrase('purchase.investedAmount')), '12500');
    await userEvent.type(screen.getByLabelText(phrase('received.share')), '200');
    await userEvent.click(screen.getByRole('button', { name: phrase('common.addPurchase') }));

    expect(onSubmit).toHaveBeenCalledWith({
      purchaseDate: TODAY,
      stockId: 'stock-cpall',
      investedAmount: '12500',
      shares: '200',
    });
  });

  it('pre-fills every field when editing', () => {
    setup({
      submitLabel: 'Save',
      initialValues: {
        purchaseDate: '2026-06-09',
        stockId: 'stock-ptt',
        investedAmount: '20000',
        shares: '600',
      },
    });

    expect(screen.getByLabelText(phrase('purchase.purchaseDate'))).toHaveValue('2026-06-09');
    expect(screen.getByLabelText(phrase('purchase.asset.thai_stock'))).toHaveValue('PTT');
    expect(screen.getByLabelText(phrase('purchase.investedAmount'))).toHaveValue('20000');
    expect(screen.getByLabelText(phrase('received.share'))).toHaveValue('600');
    expect(screen.getByText(phrase('per.share', { value: '฿33.33' }))).toBeInTheDocument();
  });

  it('asks first whether it is a stock, a fund or gold, starting with stocks', () => {
    setup();

    expect(classButton('thai_stock')).toHaveAttribute('aria-pressed', 'true');
    expect(classButton('mutual_fund')).toHaveAttribute('aria-pressed', 'false');
    expect(classButton('gold')).toHaveAttribute('aria-pressed', 'false');
  });

  it('lists only stocks while stocks are chosen', async () => {
    setup();

    await userEvent.click(
      screen.getByRole('combobox', { name: phrase('purchase.asset.thai_stock') }),
    );
    const list = await screen.findByRole('listbox', {
      name: phrase('purchase.asset.thai_stock'),
    });

    expect(within(list).getByRole('option', { name: /^CPALL/ })).toBeInTheDocument();
    expect(within(list).queryByRole('option', { name: /^SCBS&P500A/ })).not.toBeInTheDocument();
    expect(within(list).queryByRole('option', { name: /^GOLD965/ })).not.toBeInTheDocument();
  });

  it('records a fund purchase in units', async () => {
    const { onSubmit } = setup();

    await userEvent.click(classButton('mutual_fund'));
    expect(classButton('mutual_fund')).toHaveAttribute('aria-pressed', 'true');

    await pickOption(phrase('purchase.asset.mutual_fund'), /^SCBS&P500A/);
    await userEvent.type(screen.getByLabelText(phrase('purchase.investedAmount')), '5000');
    await userEvent.type(screen.getByLabelText(phrase('received.unit')), '137.8400');
    await userEvent.click(screen.getByRole('button', { name: phrase('common.addPurchase') }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ stockId: 'fund-scbsp500a', shares: '137.8400' }),
    );
  });

  it('chooses the gold bar at once, since it is the only gold there is', async () => {
    setup();

    await userEvent.click(classButton('gold'));

    expect(screen.getByRole('combobox', { name: phrase('purchase.asset.gold') })).toHaveValue(
      'GOLD965',
    );
  });

  it('clears a chosen stock when the type changes to one it is not', async () => {
    const { onSubmit } = setup();

    await pickOption(phrase('purchase.asset.thai_stock'), /^CPALL/);
    await userEvent.click(classButton('mutual_fund'));

    expect(
      screen.getByRole('combobox', { name: phrase('purchase.asset.mutual_fund') }),
    ).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: phrase('common.addPurchase') }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('opens an edit on the type of the asset bought', () => {
    setup({
      submitLabel: 'Save',
      initialValues: { stockId: 'fund-scbsp500a', investedAmount: '5000', shares: '137.84' },
    });

    expect(classButton('mutual_fund')).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('combobox', { name: phrase('purchase.asset.mutual_fund') }),
    ).toHaveValue('SCBS&P500A');
  });

  it('cancels without submitting', async () => {
    const { onSubmit, onCancel } = setup();

    await userEvent.click(screen.getByRole('button', { name: phrase('common.cancel') }));

    expect(onCancel).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows a submission error above the form', () => {
    setup({ error: 'error.generic' });

    expect(screen.getByRole('alert')).toHaveTextContent(phrase('error.generic'));
  });
});
