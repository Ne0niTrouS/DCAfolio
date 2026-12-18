import { profitSeries, type ValuePoint } from '@dcafolio/calculation';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { phrase } from '@/test/i18n-harness';

import { ProfitChart } from '../ProfitChart';

const POINTS: ValuePoint[] = [
  { date: '2026-11-01', invested: '10000.00', value: '10400.00' },
  { date: '2026-11-15', invested: '10000.00', value: null },
  { date: '2026-12-01', invested: '20000.00', value: '19500.00' },
  { date: '2026-12-09', invested: '20000.00', value: '18400.00' },
];

function setup(points: ValuePoint[] = POINTS) {
  return render(
    <ProfitChart
      points={profitSeries(points)}
      label="P/L"
      seriesLabel={phrase('dashboard.view.profit')}
    />,
  );
}

function slider() {
  return screen.getByRole('slider', { name: phrase('chart.explore') });
}

describe('ProfitChart', () => {
  it('states the latest profit or loss, with its sign and percentage, above the chart', () => {
    setup();

    const headline = screen.getByTestId('chart-headline');
    expect(headline).toHaveTextContent('-฿1,600.00');
    expect(headline).toHaveTextContent('-8.00%');
    expect(headline).toHaveTextContent(phrase('chart.asOf', { date: '09/12/2026' }));
  });

  it('marks every day that has a price, and only those', () => {
    const { container } = setup();

    expect(container.querySelectorAll('[data-chart-point]')).toHaveLength(3);
  });

  it('bridges a day without a price with a dashed line rather than a break', () => {
    const { container } = setup();

    expect(container.querySelector('[data-chart-gap]')).not.toBeNull();
    expect(screen.getByText(phrase('chart.gap'))).toBeInTheDocument();
  });

  it('draws no bridge when every day has a price', () => {
    const { container } = setup([POINTS[0]!, POINTS[2]!, POINTS[3]!]);

    expect(container.querySelector('[data-chart-gap]')).toBeNull();
    expect(screen.queryByText(phrase('chart.gap'))).not.toBeInTheDocument();
  });

  it('tells the reader how to read a single day', () => {
    setup();
    expect(screen.getByText(phrase('chart.hint'))).toBeInTheDocument();
  });

  it('shows a day in a box when the chart is touched or pointed at', () => {
    setup();
    const target = slider();
    target.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 640, height: 220, right: 640, bottom: 220 }) as DOMRect;

    // Far left is the first day.
    fireEvent.pointerDown(target, { clientX: 1, pointerType: 'touch' });

    const box = screen.getByTestId('chart-tooltip');
    expect(box).toHaveTextContent('01/11/2026');
    expect(box).toHaveTextContent('+฿400.00');
    expect(box).toHaveTextContent('+4.00%');
    expect(box).toHaveTextContent('฿10,400.00');
    expect(box).toHaveTextContent('฿10,000.00');
  });

  it('steps through the days with the arrow keys and closes with Escape', async () => {
    setup();

    slider().focus();
    await userEvent.keyboard('{End}');
    expect(
      within(screen.getByTestId('chart-tooltip')).getByText('09/12/2026'),
    ).toBeInTheDocument();
    expect(slider()).toHaveAttribute('aria-valuetext', expect.stringContaining('-฿1,600.00'));

    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByTestId('chart-tooltip')).toHaveTextContent('01/12/2026');

    // The day without a price is skipped: there is nothing to read on it.
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByTestId('chart-tooltip')).toHaveTextContent('01/11/2026');

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('chart-tooltip')).not.toBeInTheDocument();
  });

  it('keeps the signed figure in the accessible name', () => {
    setup();
    expect(screen.getByRole('img', { name: /-฿1,600\.00/ })).toBeInTheDocument();
  });
});
