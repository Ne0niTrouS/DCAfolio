import type { ValuePoint } from '@dcafolio/calculation';
import { formatDate, formatMoney } from '@dcafolio/shared';

const WIDTH = 640;
const HEIGHT = 220;
const PADDING = { top: 12, right: 8, bottom: 26, left: 52 };
const PLOT = {
  width: WIDTH - PADDING.left - PADDING.right,
  height: HEIGHT - PADDING.top - PADDING.bottom,
};
const GRID_LINES = 4;

function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / magnitude) * magnitude;
}

function compactMoney(value: number): string {
  if (value >= 1_000_000) return `฿${(value / 1_000_000).toFixed(value % 1_000_000 ? 1 : 0)}M`;
  if (value >= 1_000) return `฿${(value / 1_000).toFixed(value % 1_000 ? 1 : 0)}K`;
  return `฿${value}`;
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();

type ValueChartProps = {
  /** At least two points; the panel enforces it. */
  points: ValuePoint[];
  label: string;
  valueLabel: string;
  investedLabel: string;
};

/**
 * Portfolio value and money invested over time, on one axis.
 *
 * Spaced by date, not by index: prices are recorded on irregular days, and
 * even spacing would make a quiet month look as long as a busy week. The value
 * line breaks where a point has no value rather than bridging the gap, because
 * a bridged line would claim a value nobody recorded. Ratios here are layout,
 * not money; every figure the user reads is formatted from a decimal string.
 */
export function ValueChart({ points, label, valueLabel, investedLabel }: ValueChartProps) {
  const first = day(points[0]!.date);
  const span = Math.max(day(points[points.length - 1]!.date) - first, 1);

  const numbers = points.flatMap((point) => [
    Number(point.invested),
    point.value === null ? 0 : Number(point.value),
  ]);
  const max = niceCeiling(Math.max(...numbers, 0));

  const x = (iso: string) => PADDING.left + ((day(iso) - first) / span) * PLOT.width;
  const y = (value: number) => PADDING.top + PLOT.height - (value / max) * PLOT.height;

  const invested = points
    .map((point) => `${x(point.date)},${y(Number(point.invested))}`)
    .join(' ');

  // Consecutive valued points form one segment; a null ends it.
  const segments: string[][] = [[]];
  for (const point of points) {
    if (point.value === null) {
      if (segments[segments.length - 1]!.length > 0) segments.push([]);
      continue;
    }
    segments[segments.length - 1]!.push(`${x(point.date)},${y(Number(point.value))}`);
  }

  const lastValued = [...points].reverse().find((point) => point.value !== null);

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${label}: ${formatMoney(lastValued?.value)} ${formatDate(lastValued?.date)}`}
        className="h-56 w-full"
        preserveAspectRatio="none"
      >
        {Array.from({ length: GRID_LINES + 1 }, (_, step) => {
          const value = (max / GRID_LINES) * step;
          return (
            <g key={step}>
              <line
                x1={PADDING.left}
                x2={WIDTH - PADDING.right}
                y1={y(value)}
                y2={y(value)}
                stroke="var(--color-border-subtle)"
                strokeWidth="1"
                strokeDasharray="4 6"
              />
              <text
                x={PADDING.left - 8}
                y={y(value) + 4}
                textAnchor="end"
                className="fill-ink-faint text-[11px]"
              >
                {compactMoney(value)}
              </text>
            </g>
          );
        })}

        <polyline
          points={invested}
          fill="none"
          stroke="var(--color-ink-faint)"
          strokeWidth="2"
          strokeDasharray="6 5"
          vectorEffect="non-scaling-stroke"
        />
        {segments
          .filter((segment) => segment.length > 0)
          .map((segment, index) => (
            <polyline
              key={index}
              points={segment.join(' ')}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
      </svg>

      <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-faint">
        <span className="tnum">{formatDate(points[0]?.date)}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-accent" />
            {valueLabel}
          </span>
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-0 w-4 border-t-2 border-dashed border-ink-faint"
            />
            {investedLabel}
          </span>
        </span>
        <span className="tnum">{formatDate(points[points.length - 1]?.date)}</span>
      </figcaption>
    </figure>
  );
}
