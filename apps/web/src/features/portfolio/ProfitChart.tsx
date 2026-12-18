import type { ProfitPoint } from '@dcafolio/calculation';
import {
  formatDate,
  formatMoney,
  formatSignedMoney,
  formatSignedPercent,
} from '@dcafolio/shared';
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { SignedMoney, SignedPercent } from '@/components/SignedValue';
import { useT } from '@/i18n/use-language';

const WIDTH = 640;
const HEIGHT = 220;
const PADDING = { top: 14, right: 16, bottom: 14, left: 56 };
const PLOT = {
  width: WIDTH - PADDING.left - PADDING.right,
  height: HEIGHT - PADDING.top - PADDING.bottom,
};
const GRID_LINES = 4;

/** A round step, 1, 2 or 5 times a power of ten, at least as large as `raw`. */
function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / magnitude;
  const factor = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return factor * magnitude;
}

function compactSigned(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  const size = Math.abs(value);
  if (size >= 1_000_000)
    return `${sign}฿${(size / 1_000_000).toFixed(size % 1_000_000 ? 1 : 0)}M`;
  if (size >= 1_000) return `${sign}฿${(size / 1_000).toFixed(size % 1_000 ? 1 : 0)}K`;
  return `${sign}฿${Number(size.toFixed(0))}`;
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
const pct = (value: number, of: number) => `${(value / of) * 100}%`;

/** The index in `xs` closest to `target`; `xs` is sorted and non-empty. */
function nearestIndex(xs: readonly number[], target: number): number {
  let best = 0;
  for (let index = 1; index < xs.length; index += 1) {
    if (Math.abs(xs[index]! - target) < Math.abs(xs[best]! - target)) best = index;
  }
  return best;
}

type Priced = ProfitPoint & { profit: string; x: number; y: number };

type ProfitChartProps = {
  /** At least two points with a profit; the panel enforces it. */
  points: ProfitPoint[];
  label: string;
  seriesLabel: string;
};

/**
 * Unrealised profit or loss over time, around a zero line.
 *
 * Read first from the headline above it, the latest figure with its sign. The
 * scale always includes zero on a round step. The line is green above zero and
 * red below, a dot marks each day that has a price, and a day without one is
 * bridged by a faint dashed line instead of a break. Touching, pointing or the
 * arrow keys open a box with that day's figures. Text, dots and the box are
 * HTML over the SVG, so they keep their shape however wide the chart is drawn.
 * Ratios here are layout, not money; every figure read is formatted from a
 * decimal string.
 */
export function ProfitChart({ points, label, seriesLabel }: ProfitChartProps) {
  const t = useT();
  const id = useId();
  const [selected, setSelected] = useState<number | null>(null);

  const first = day(points[0]!.date);
  const span = Math.max(day(points[points.length - 1]!.date) - first, 1);
  const x = (iso: string) => PADDING.left + ((day(iso) - first) / span) * PLOT.width;

  const numbers = points.flatMap((point) =>
    point.profit === null ? [] : [Number(point.profit)],
  );
  // Gridlines fall on round multiples of one step, so one of them is always
  // zero; an all-gain or all-loss history still shows one step of the other
  // side, so the zero line never sits on the frame and reads as the axis.
  const high = Math.max(...numbers, 0);
  const low = Math.min(...numbers, 0);
  const step = niceStep((high - low) / GRID_LINES);
  const max = Math.max(Math.ceil(high / step), 1) * step;
  const min = Math.min(Math.floor(low / step), -1) * step;
  const range = max - min;
  const y = (value: number) => PADDING.top + ((max - value) / range) * PLOT.height;
  const zero = y(0);
  const ticks = Array.from(
    { length: Math.round(range / step) + 1 },
    (_, index) => min + step * index,
  );

  const priced: Priced[] = points.flatMap((point) =>
    point.profit === null
      ? []
      : [{ ...point, profit: point.profit, x: x(point.date), y: y(Number(point.profit)) }],
  );

  // Runs of consecutive priced days are drawn solid; the step across a day
  // without a price is a bridge, drawn dashed and left unshaded.
  const runs: Priced[][] = [[]];
  const bridges: [Priced, Priced][] = [];
  let previous: Priced | null = null;
  let broken = false;
  for (const point of points) {
    if (point.profit === null) {
      broken = true;
      continue;
    }
    const current = priced.find((entry) => entry.date === point.date)!;
    if (broken && previous) {
      bridges.push([previous, current]);
      runs.push([]);
    }
    runs[runs.length - 1]!.push(current);
    previous = current;
    broken = false;
  }

  const last = priced[priced.length - 1]!;
  const shown = selected === null ? null : priced[selected]!;

  const describe = (point: Priced) =>
    `${formatDate(point.date)}: ${formatSignedMoney(point.profit)} (${formatSignedPercent(point.percent)})`;

  function selectAt(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const target = ((event.clientX - rect.left) / rect.width) * WIDTH;
    setSelected(
      nearestIndex(
        priced.map((point) => point.x),
        target,
      ),
    );
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const lastIndex = priced.length - 1;
    const from = selected ?? lastIndex;
    const next: Record<string, number | null> = {
      ArrowLeft: Math.max(from - (selected === null ? 0 : 1), 0),
      ArrowDown: Math.max(from - (selected === null ? 0 : 1), 0),
      ArrowRight: Math.min(from + (selected === null ? 0 : 1), lastIndex),
      ArrowUp: Math.min(from + (selected === null ? 0 : 1), lastIndex),
      Home: 0,
      End: lastIndex,
      Escape: null,
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    setSelected(next[event.key]!);
  }

  const tone = (profit: string) =>
    Number(profit) > 0 ? 'bg-profit' : Number(profit) < 0 ? 'bg-loss' : 'bg-ink-muted';

  return (
    <figure className="m-0">
      <div
        data-testid="chart-headline"
        className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1"
      >
        <SignedMoney value={last.profit} className="text-2xl font-semibold" />
        <SignedPercent value={last.percent} className="text-sm font-semibold" />
        <span className="text-xs text-ink-faint">
          {t('chart.asOf', { date: formatDate(last.date) })}
        </span>
      </div>

      <div className="relative h-56 w-full">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${label}: ${formatSignedMoney(last.profit)} ${formatDate(last.date)}`}
          className="absolute inset-0 h-full w-full"
          preserveAspectRatio="none"
        >
          <defs>
            <clipPath id={`${id}-above`}>
              <rect x="0" y="0" width={WIDTH} height={zero} />
            </clipPath>
            <clipPath id={`${id}-below`}>
              <rect x="0" y={zero} width={WIDTH} height={HEIGHT - zero} />
            </clipPath>
          </defs>

          {ticks.map((value) => (
            <line
              key={value}
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={y(value)}
              y2={y(value)}
              stroke="var(--color-border-subtle)"
              strokeWidth="1"
              strokeDasharray="4 6"
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {runs
            .filter((run) => run.length > 0)
            .map((run, index) => {
              const line = run.map((point) => `${point.x},${point.y}`).join(' ');
              const area = `${run[0]!.x},${zero} ${line} ${run[run.length - 1]!.x},${zero}`;
              return (
                <g key={index}>
                  <polygon
                    points={area}
                    fill="var(--color-profit)"
                    opacity="0.08"
                    clipPath={`url(#${id}-above)`}
                  />
                  <polygon
                    points={area}
                    fill="var(--color-loss)"
                    opacity="0.08"
                    clipPath={`url(#${id}-below)`}
                  />
                  {(['above', 'below'] as const).map((side) => (
                    <polyline
                      key={side}
                      points={line}
                      fill="none"
                      stroke={side === 'above' ? 'var(--color-profit)' : 'var(--color-loss)'}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      clipPath={`url(#${id}-${side})`}
                    />
                  ))}
                </g>
              );
            })}

          {bridges.map(([from, to]) => (
            <line
              key={from.date}
              data-chart-gap=""
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke="var(--color-ink-faint)"
              strokeWidth="1.5"
              strokeDasharray="3 5"
              vectorEffect="non-scaling-stroke"
            />
          ))}

          <line
            x1={PADDING.left}
            x2={WIDTH - PADDING.right}
            y1={zero}
            y2={zero}
            stroke="var(--color-ink-faint)"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />

          {shown ? (
            <line
              x1={shown.x}
              x2={shown.x}
              y1={PADDING.top}
              y2={HEIGHT - PADDING.bottom}
              stroke="var(--color-ink-muted)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        {ticks.map((value) => (
          <span
            key={value}
            aria-hidden="true"
            className="tnum absolute -translate-y-1/2 pr-2 text-right text-[11px] text-ink-faint"
            style={{ left: 0, width: pct(PADDING.left, WIDTH), top: pct(y(value), HEIGHT) }}
          >
            {compactSigned(value)}
          </span>
        ))}

        {priced.map((point, index) => (
          <span
            key={point.date}
            data-chart-point=""
            aria-hidden="true"
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface-raised ${tone(point.profit)} ${
              index === priced.length - 1 || index === selected ? 'size-3' : 'size-2'
            }`}
            style={{ left: pct(point.x, WIDTH), top: pct(point.y, HEIGHT) }}
          />
        ))}

        {shown === null ? (
          <span
            aria-hidden="true"
            className="tnum absolute -translate-x-full -translate-y-full whitespace-nowrap pb-1.5 pr-1 text-xs font-semibold text-ink"
            style={{ left: pct(last.x, WIDTH), top: pct(last.y, HEIGHT) }}
          >
            {compactSigned(Number(last.profit))}
          </span>
        ) : null}

        <div
          role="slider"
          tabIndex={0}
          aria-label={t('chart.explore')}
          aria-valuemin={0}
          aria-valuemax={priced.length - 1}
          aria-valuenow={selected ?? priced.length - 1}
          aria-valuetext={describe(shown ?? last)}
          className="absolute inset-0 cursor-crosshair touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
          onPointerDown={selectAt}
          onPointerMove={selectAt}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setSelected(null);
          }}
          onKeyDown={handleKey}
          onBlur={() => setSelected(null)}
        />

        {shown ? (
          <div
            data-testid="chart-tooltip"
            className={`pointer-events-none absolute top-1 z-10 min-w-40 rounded-xl border border-border-subtle bg-surface-raised px-3 py-2 text-xs shadow-lg ${
              shown.x > WIDTH * 0.55 ? '-translate-x-full -ml-2' : 'ml-2'
            }`}
            style={{ left: pct(shown.x, WIDTH) }}
          >
            <p className="tnum mb-1 font-semibold text-ink">{formatDate(shown.date)}</p>
            <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
              <dt className="text-ink-muted">{seriesLabel}</dt>
              <dd className="text-right">
                <SignedMoney value={shown.profit} /> <SignedPercent value={shown.percent} />
              </dd>
              <dt className="text-ink-muted">{t('dashboard.seriesValue')}</dt>
              <dd className="tnum text-right text-ink">{formatMoney(shown.value)}</dd>
              <dt className="text-ink-muted">{t('dashboard.seriesInvested')}</dt>
              <dd className="tnum text-right text-ink">{formatMoney(shown.invested)}</dd>
            </dl>
          </div>
        ) : null}
      </div>

      <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-faint">
        <span className="tnum">{formatDate(points[0]?.date)}</span>
        <span className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-profit" />
            {seriesLabel}
          </span>
          {bridges.length > 0 ? (
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-0 w-4 border-t-2 border-dotted border-ink-faint"
              />
              {t('chart.gap')}
            </span>
          ) : null}
        </span>
        <span className="tnum">{formatDate(points[points.length - 1]?.date)}</span>
      </figcaption>
      <p className="mt-1 text-[11px] text-ink-faint">{t('chart.hint')}</p>
    </figure>
  );
}
