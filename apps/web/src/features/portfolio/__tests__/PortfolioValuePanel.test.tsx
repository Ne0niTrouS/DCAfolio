import type { ValuePoint } from '@dcafolio/calculation';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { phrase } from '@/test/i18n-harness';

import { PortfolioValuePanel } from '../PortfolioValuePanel';

const TODAY = '2026-12-10';

const POINTS: ValuePoint[] = [
  { date: '2026-06-01', invested: '10000.00', value: '10000.00' },
  { date: '2026-10-01', invested: '20000.00', value: '21000.00' },
  { date: '2026-11-20', invested: '20000.00', value: null },
  { date: '2026-11-25', invested: '25000.00', value: '26000.00' },
  { date: '2026-12-09', invested: '25000.00', value: '27500.00' },
];

const INVESTED = [
  { date: '2026-06-01', total: '10000' },
  { date: '2026-10-01', total: '20000' },
];

function viewButton(view: 'profit' | 'value') {
  return screen.getByRole('button', { name: phrase(`dashboard.view.${view}`) });
}

function setup(points: ValuePoint[] = POINTS) {
  render(<PortfolioValuePanel valuePoints={points} investedPoints={INVESTED} today={TODAY} />);
}

describe('PortfolioValuePanel', () => {
  it('charts profit and loss first, naming the latest figure with its sign', () => {
    setup();

    expect(screen.getByText(phrase('dashboard.profitOverTime'))).toBeInTheDocument();
    expect(viewButton('profit')).toHaveAttribute('aria-pressed', 'true');
    // 27,500 worth against 25,000 invested.
    expect(screen.getByRole('img', { name: /\+฿2,500\.00/ })).toBeInTheDocument();
  });

  it('signs a loss on the profit chart rather than relying on colour', () => {
    setup([
      { date: '2026-11-01', invested: '10000.00', value: '10200.00' },
      { date: '2026-12-09', invested: '10000.00', value: '9250.00' },
    ]);

    expect(screen.getByRole('img', { name: /-฿750\.00/ })).toBeInTheDocument();
  });

  it('charts value against what was invested, naming the latest value', async () => {
    setup();
    await userEvent.click(viewButton('value'));

    expect(screen.getByText(phrase('dashboard.valueOverTime'))).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /฿27,500\.00/ })).toBeInTheDocument();
    expect(screen.getByText(phrase('dashboard.seriesValue'))).toBeInTheDocument();
    expect(screen.getByText(phrase('dashboard.seriesInvested'))).toBeInTheDocument();
  });

  it('narrows to the period chosen', async () => {
    setup();
    expect(screen.getByText('01/06/2026')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: phrase('dashboard.range.1M') }));

    expect(screen.getByRole('button', { name: phrase('dashboard.range.1M') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText('01/06/2026')).not.toBeInTheDocument();
    expect(screen.getByText('20/11/2026')).toBeInTheDocument();
  });

  it('explains the breaks where something held had no price', () => {
    setup();
    expect(screen.getByText(phrase('dashboard.valueGaps'))).toBeInTheDocument();
  });

  it('says so when a period holds too few prices to draw', async () => {
    setup([
      { date: '2026-06-01', invested: '10000.00', value: '10000.00' },
      { date: '2026-07-01', invested: '10000.00', value: '10500.00' },
    ]);

    await userEvent.click(screen.getByRole('button', { name: phrase('dashboard.range.1M') }));
    expect(screen.getByText(phrase('dashboard.noPointsInRange'))).toBeInTheDocument();
  });

  it('shows what was invested until value history exists, and says why', () => {
    setup([{ date: '2026-12-09', invested: '25000.00', value: '27500.00' }]);

    expect(screen.getByText(phrase('dashboard.valueHistoryHint'))).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /฿20,000\.00/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: phrase('dashboard.range.1M') }),
    ).not.toBeInTheDocument();
  });
});
