/** Sunflowers: flower heads and stalks, and a jug of them for a pull request. */
import { At, dot, fill, line, n } from './svg';
import type { Drawings } from './types';

interface SunProps {
  r: number;
  petals: number;
  /** The two colours the petals take in turn. */
  colours?: readonly [string, string];
  middle?: string;
  /** The colour of a petal that has gone. */
  dim?: string;
  /** How many of the petals are still there, 0 to 1. */
  left?: number;
}

/** A sunflower head around 0 0. */
function Sun({ r, petals, colours = ['#FFC933', '#F2A516'], middle = '#7A4A0C', dim, left = 1 }: SunProps) {
  const there = Math.round(petals * left);
  const petal = `M0 ${n(-r * 0.4)}C${n(r * 0.2)} ${n(-r * 0.55)} ${n(r * 0.17)} ${n(-r * 0.8)} 0 ${n(-r)}C${n(-r * 0.17)} ${n(-r * 0.8)} ${n(-r * 0.2)} ${n(-r * 0.55)} 0 ${n(-r * 0.4)}Z`;
  const seeds = r > 24 ? Math.floor(r * 1.1) : 0;
  return (
    <>
      {Array.from({ length: petals }, (_, i) => (
        <path
          key={(360 * (i + 0.5)) / petals}
          transform={`rotate(${n((360 * (i + 0.5)) / petals)})`}
          d={petal}
          fill={i < there ? colours[i % 2] : dim}
        />
      ))}
      {dot(0, 0, r * 0.5, middle)}
      {seeds === 0 && dot(0, 0, r * 0.24, '#C98A1E')}
      {Array.from({ length: seeds }, (_, i) => {
        const a = i * 2.39996;
        const q = r * 0.46 * Math.sqrt(i / (r * 1.1));
        return (
          <circle
            key={a}
            cx={n(q * Math.cos(a))}
            cy={n(q * Math.sin(a))}
            r={n(r * 0.032)}
            fill={i % 3 ? '#C98A1E' : '#3A2206'}
          />
        );
      })}
    </>
  );
}

const LEAVES: readonly (readonly [number, number, number, string])[] = [
  [-10, 11, -4, '#8FB85A'],
  [-6, 7, -128, '#A8C96A'],
  [4, -7, -14, '#CBE39A'],
  [6, -10, -122, '#8FB85A'],
];

export const flowers: Drawings = {
  big(x, y, r, kind) {
    if (kind === 'warm') {
      return (
        <At x={x} y={y}>
          <Sun r={r * 1.02} petals={18} colours={['#FFD54A', '#FFB91F']} middle="#6E3D08" />
        </At>
      );
    }
    if (kind === 'work') {
      return (
        <>
          {line(
            `M${x + 14} ${y - 14}C${x + 4} ${y + 30} ${x - 6} ${y + 50} ${x - 8} ${y + 80}M${x - 34} ${y + 22}C${x - 30} ${y + 44} ${x - 24} ${y + 60} ${x - 20} ${y + 80}M${x + 46} ${y + 34}C${x + 34} ${y + 50} ${x + 20} ${y + 66} ${x + 16} ${y + 80}`,
            '#8FB85A',
            6,
          )}
          <At x={x + 14} y={y - 18}>
            <Sun r={37} petals={16} />
          </At>
          <At x={x - 34} y={y + 20}>
            <Sun r={24} petals={13} colours={['#FFE07A', '#FFC933']} />
          </At>
          <At x={x + 48} y={y + 32}>
            <Sun r={21} petals={12} colours={['#F7A63A', '#E8871C']} />
          </At>
        </>
      );
    }
    return (
      <>
        {line(`M${x - 20} ${y + 22}C${x - 6} ${y + 6} ${x + 4} ${y - 8} ${x + 14} ${y - 24}`, '#CBE39A', 4)}
        {LEAVES.map(([dx, dy, turn, colour]) => (
          <path
            key={turn}
            transform={`translate(${x + dx} ${y + dy}) rotate(${turn})`}
            d="M0 0C10 -6 20 -5 27 2C18 8 8 8 0 0Z"
            fill={colour}
          />
        ))}
      </>
    );
  },
  small: (x, y, r) => (
    <At x={x} y={y} twinkles>
      <Sun r={r * 1.08} petals={11} />
    </At>
  ),
  tip: (x, y, waits) => (
    <At x={x} y={y} twinkles>
      <Sun
        r={waits ? 24 : 21}
        petals={12}
        colours={waits ? ['#F0803A', '#D95B1A'] : ['#FFC933', '#F2A516']}
        middle="#5A3208"
      />
    </At>
  ),
  usage: (x, y, r, used) => (
    <At x={x} y={y}>
      <Sun r={r + 22} petals={20} middle="#8A5A14" dim="#5F4722" left={1 - used} />
    </At>
  ),
  day(x, base, w, h, day) {
    const [first, second, middle] = {
      highest: ['#D9481C', '#B23A12', '#5A1E08'],
      today: ['#4A8FB0', '#2F6480', '#173A4C'],
      plain: ['#F2A516', '#E08E0C', '#6E3D08'],
    }[day];
    const m = x + w / 2;
    const r = 14;
    return (
      <>
        {line(`M${m} ${base}V${base - h + r}M${m} ${n(base - h * 0.3)}q9 -2 11 -10`, '#4F7A22', 3.6)}
        <At x={m} y={base - h + r}>
          <Sun r={r} petals={10} colours={[first, second]} middle={middle} />
        </At>
      </>
    );
  },
  check: (lit, roof, mark) => (
    <>
      {fill('M16 26H48C46 32 58 40 56 52C55 62 46 67 32 67S9 62 8 52C6 40 18 32 16 26Z', '#C99A3A')}
      {fill('M8 50C16 46 48 46 56 50C56 62 46 67 32 67S9 62 8 50Z', '#F0E2B4')}
      <circle cx="32" cy="46" r="14" fill={lit} />
      {mark}
      {[
        [20, 16],
        [44, 16],
        [32, 9],
      ].map(([x, y]) => (
        <At key={x} x={x} y={y}>
          <Sun r={11} petals={9} colours={[roof, roof]} middle="#5A3208" />
        </At>
      ))}
    </>
  ),
};
