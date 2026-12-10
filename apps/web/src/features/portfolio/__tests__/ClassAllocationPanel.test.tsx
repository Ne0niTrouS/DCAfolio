import type { ClassAllocation } from '@dcafolio/calculation';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { phrase } from '@/test/i18n-harness';

import { ClassAllocationPanel } from '../ClassAllocationPanel';

const ROWS: ClassAllocation[] = [
  { assetClass: 'gold', value: '60450.00', percent: 60.45, positionCount: 1 },
  { assetClass: 'thai_stock', value: '33000.00', percent: 33, positionCount: 2 },
  { assetClass: 'mutual_fund', value: null, percent: null, positionCount: 1 },
];

describe('ClassAllocationPanel', () => {
  it('names each class with its value and share of the portfolio', () => {
    render(<ClassAllocationPanel rows={ROWS} />);

    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByText(phrase('assetClass.gold'))).toBeInTheDocument();
    expect(within(items[0]!).getByText('฿60,450.00')).toBeInTheDocument();
    expect(within(items[0]!).getByText('60.45%')).toBeInTheDocument();
    expect(
      within(items[1]!).getByText(phrase('dashboard.classHoldings', { count: '2' })),
    ).toBeInTheDocument();
  });

  it('says a class has no price yet instead of showing it as zero', () => {
    render(<ClassAllocationPanel rows={ROWS} />);

    const fund = within(screen.getByRole('list')).getAllByRole('listitem')[2]!;
    expect(within(fund).getByText(phrase('dashboard.classUnpriced'))).toBeInTheDocument();
    expect(within(fund).queryByText('฿0.00')).not.toBeInTheDocument();
  });

  it('shows nothing to allocate for an empty portfolio', () => {
    render(<ClassAllocationPanel rows={[]} />);
    expect(screen.getByText(phrase('dashboard.noChartData'))).toBeInTheDocument();
  });
});
