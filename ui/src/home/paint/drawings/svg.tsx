/** The shapes the drawings of the paintings are made of. */
import type { ReactNode } from 'react';

/** A number as the drawings write it: one decimal. */
export const n = (value: number) => Math.round(value * 10) / 10;

/** A number from 0 to 1 that is always the same for `i`. */
export const hash = (i: number) => Math.abs(Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1;

/** A filled shape. */
export const fill = (d: string, colour: string, key?: string) => <path key={key ?? d} d={d} fill={colour} />;

/** A stroke with round ends. */
export const line = (d: string, colour: string, width: number, dash?: string) => (
  <path
    key={`${d} ${colour}`}
    d={d}
    fill="none"
    stroke={colour}
    strokeWidth={n(width)}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeDasharray={dash}
  />
);

/** A circle. */
export const dot = (x: number, y: number, r: number, colour: string, className?: string) => (
  <circle key={`${n(x)} ${n(y)} ${n(r)}`} className={className} cx={n(x)} cy={n(y)} r={n(r)} fill={colour} />
);

/** A rectangle. */
export const box = (x: number, y: number, w: number, h: number, colour: string, rx = 0) => (
  <rect key={`${n(x)} ${n(y)} ${n(w)}`} x={n(x)} y={n(y)} width={n(w)} height={n(h)} rx={rx} fill={colour} />
);

interface AtProps {
  x: number;
  y: number;
  k?: number;
  turn?: number;
  twinkles?: boolean;
  children: ReactNode;
}

/** A group moved to (`x`, `y`), scaled and turned. */
export function At({ x, y, k = 1, turn = 0, twinkles = false, children }: AtProps) {
  return (
    <g transform={`translate(${n(x)} ${n(y)}) scale(${Math.round(k * 1000) / 1000}) rotate(${n(turn)})`}>
      <g className={twinkles ? 'art-tw' : undefined}>{children}</g>
    </g>
  );
}

/** Rings of short strokes, from `from` out to `to`. */
export function halo(x: number, y: number, from: number, to: number, colours: string[], step: number, width: number) {
  const radii = Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + step * i);
  return radii.map((r, i) => {
    const turns = Math.max(5, Math.floor((2 * Math.PI * r) / 18));
    const length = (2 * Math.PI * r) / turns;
    return (
      <circle
        key={`${n(x)} ${n(r)}`}
        cx={x}
        cy={y}
        r={n(r)}
        fill="none"
        stroke={colours[i % colours.length]}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={`${n(length * 0.45)} ${n(length * 0.55)}`}
        strokeDashoffset={n(hash(i + r) * length)}
      />
    );
  });
}
