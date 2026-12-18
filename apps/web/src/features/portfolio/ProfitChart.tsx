import type { ProfitPoint } from '@dcafolio/calculation';
import { formatDate, formatSignedMoney } from '@dcafolio/shared';
import { useId } from 'react';

const WIDTH = 640;
const HEIGHT = 220;
const PADDING = { top: 12, right: 8, bottom: 26, left: 60 };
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

type ProfitChartProps = {
  /** At least two points with a profit; the panel enforces it. */
  points: ProfitPoint[];
  label: string;
  seriesLabel: string;
};

/**
 * Unrealised profit or loss over time, around a zero line.
 *
 * The scale always includes zero, so a line above it is a gain and below it a
 * loss whatever the range. The area between the line and zero is shaded green
 * above and red below, but the accessible name and the axis labels carry an
 * explicit sign: colour is never the only cue. Ratios here are layout, not
 * money; the figure a reader is told is formatted from a decimal string.
 */
export function ProfitChart({ points, label, seriesLabel }: ProfitChartProps) {
  // Unique per chart, so two charts on one page never share a clip region.
  const id = useId();
  const first = day(points[0]!.date);
  const span = Math.max(day(points[points.length - 1]!.date) - first, 1);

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

  const x = (iso: string) => PADDING.left + ((day(iso) - first) / span) * PLOT.width;
  const y = (value: number) => PADDING.top + ((max - value) / range) * PLOT.height;
  const zero = y(0);

  // Consecutive points with a profit form one segment; a null ends it.
  const segments: { x: number; y: number }[][] = [[]];
  for (const point of points) {
    if (point.profit === null) {
      if (segments[segments.length - 1]!.length > 0) segments.push([]);
      continue;
    }
    segments[segments.length - 1]!.push({ x: x(point.date), y: y(Number(point.profit)) });
  }
  const drawn = segments.filter((segment) => segment.length > 0);

  const last = [...points].reverse().find((point) => point.profit !== null);
  const ticks = Array.from(
    { length: Math.round(range / step) + 1 },
    (_, index) => min + step * index,
  );

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${label}: ${formatSignedMoney(last?.profit ?? null)} ${formatDate(last?.date)}`}
        className="h-56 w-full"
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
          <g key={value}>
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
              {compactSigned(value)}
            </text>
          </g>
        ))}

        {drawn.map((segment, index) => {
          const line = segment.map((point) => `${point.x},${point.y}`).join(' ');
          const area = `${segment[0]!.x},${zero} ${line} ${segment[segment.length - 1]!.x},${zero}`;
          return (
            <g key={index}>
              <polygon
                points={area}
                fill="var(--color-profit)"
                opacity="0.15"
                clipPath={`url(#${id}-above)`}
              />
              <polygon
                points={area}
                fill="var(--color-loss)"
                opacity="0.15"
                clipPath={`url(#${id}-below)`}
              />
              <polyline
                points={line}
                fill="none"
                stroke="var(--color-ink-muted)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}

        <line
          x1={PADDING.left}
          x2={WIDTH - PADDING.right}
          y1={zero}
          y2={zero}
          stroke="var(--color-ink-faint)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-faint">
        <span className="tnum">{formatDate(points[0]?.date)}</span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 rounded bg-ink-muted" />
          {seriesLabel}
        </span>
        <span className="tnum">{formatDate(points[points.length - 1]?.date)}</span>
      </figcaption>
    </figure>
  );
}
