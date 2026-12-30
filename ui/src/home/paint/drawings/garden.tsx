/** Woman in the Garden: parasols, roses and the woman who walks among them. */
import { At, dot, fill, halo, hash, line, n } from './svg';
import type { Drawings } from './types';

/** A parasol from above: cloth panels between ribs, the edge hanging in a curve between two ribs. */
function fan(r: number, panels: number, colours: readonly string[], rib: string) {
  const at = (turn: number, k: number) =>
    `${n(k * Math.sin((turn * Math.PI) / 180))} ${n(-k * Math.cos((turn * Math.PI) / 180))}`;
  const turns = Array.from({ length: panels }, (_, i) => (360 * i) / panels);
  const step = 360 / panels;
  return (
    <>
      {turns.map((turn, i) =>
        fill(`M0 0L${at(turn, r)}Q${at(turn + step / 2, r * 0.9)} ${at(turn + step, r)}Z`, colours[i % colours.length]),
      )}
      {turns.map((turn) => line(`M0 0L${at(turn, r)}`, rib, Math.max(1.4, r * 0.03)))}
      {turns.map((turn) =>
        dot(r * Math.sin((turn * Math.PI) / 180), -r * Math.cos((turn * Math.PI) / 180), Math.max(1.6, r * 0.04), rib),
      )}
      {dot(0, 0, r * 0.1, rib)}
    </>
  );
}

/** A rose from above. */
function rose(r: number) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) =>
        dot(
          r * 0.5 * Math.cos(i * 1.2566 - 1.57),
          r * 0.5 * Math.sin(i * 1.2566 - 1.57),
          r * 0.52,
          i % 2 ? '#FBE3DF' : '#F3B9BE',
        ),
      )}
      {dot(0, 0, r * 0.5, '#FFF8EE', 'heart')}
      {line(
        `M${n(-r * 0.24)} ${n(r * 0.04)}A${n(r * 0.24)} ${n(r * 0.24)} 0 1 1 ${n(r * 0.1)} ${n(r * 0.22)}`,
        '#E68F9A',
        Math.max(1.3, r * 0.13),
      )}
    </>
  );
}

/** A parasol from the side, its rim at (`x`, `y`). */
function canopy(x: number, y: number, w: number, cloth: string, shade: string, rib: string) {
  const h = w * 0.5;
  const left = x - w / 2;
  const right = x + w / 2;
  const top = n(y - h);
  return (
    <>
      {fill(
        `M${n(left)} ${y}C${n(left)} ${n(y - h * 0.72)} ${n(x - w * 0.24)} ${top} ${x} ${top}C${n(x + w * 0.24)} ${top} ${n(right)} ${n(y - h * 0.72)} ${n(right)} ${y}Q${n(x + w * 0.33)} ${n(y - h * 0.2)} ${n(x + w * 0.17)} ${y}Q${x} ${n(y - h * 0.22)} ${n(x - w * 0.17)} ${y}Q${n(x - w * 0.33)} ${n(y - h * 0.2)} ${n(left)} ${y}Z`,
        cloth,
      )}
      {fill(
        `M${x} ${top}C${n(x + w * 0.1)} ${n(y - h * 0.7)} ${n(x + w * 0.16)} ${n(y - h * 0.4)} ${n(x + w * 0.17)} ${y}Q${n(x + w * 0.33)} ${n(y - h * 0.2)} ${n(right)} ${y}C${n(right)} ${n(y - h * 0.72)} ${n(x + w * 0.24)} ${top} ${x} ${top}Z`,
        shade,
      )}
      {line(`M${x} ${top}v${n(-w * 0.07)}`, rib, Math.max(2, w * 0.05))}
    </>
  );
}

interface Clothes {
  parasol: string;
  shade: string;
  dress: string;
  light: string;
  hair: string;
}

const WALKING: Clothes = { parasol: '#FFFAEA', shade: '#F0DDAE', dress: '#4A5AA6', light: '#7C88CC', hair: '#2A1B14' };

/** The woman, seen from behind, walking right; 0 0 is the middle of her. */
function lady({ parasol, shade, dress, light, hair }: Clothes) {
  return (
    <>
      {line('M-2 -8L10 -30', hair, 1.8)}
      {fill('M-6 -11C-8 -6 -8 -1 -7 3C-12 10 -16 18 -18 27C-10 30 8 30 15 27C13 17 9 9 5 3C6 -2 6 -7 4 -11Z', dress)}
      {fill('M-1 -11C-4 -5 -4 0 -3 4C-6 12 -7 21 -7 28.7C-1 29.6 6 29.2 9 28.6C8 18 5 9 2 3C2 -2 3 -7 2 -11Z', light)}
      {line('M3 -8C8 -5 9 -2 6 1', dress, 3.4)}
      {line('M-1 -11V-15', '#E9B99A', 4)}
      {dot(0, -16, 4.3, '#E9B99A')}
      {dot(-1.6, -17, 4.6, hair)}
      {dot(-5.4, -16.4, 2.3, hair)}
      <g transform="rotate(12 3 -18)">{canopy(3, -20.5, 31, parasol, shade, hair)}</g>
    </>
  );
}

const BLOOMS = ['#F3B9BE', '#FFF1E6'];

/** A rose grown as a small tree; `left` of its blooms are still on it, the rest lie under it. */
function roseTree(x: number, base: number, r: number, left: number, blooms: number) {
  const cy = base - r * 1.45;
  const there = Math.round(blooms * left);
  const gone = blooms - there;
  const places = Array.from({ length: blooms }, (_, i) => {
    const out = Math.sqrt((i + 0.5) / blooms);
    return [x + r * 0.96 * out * Math.cos(i * 2.39996), cy + r * 0.84 * out * Math.sin(i * 2.39996)];
  }).sort((a, b) => b[1] - a[1]);
  return (
    <>
      {line(`M${x} ${base}V${n(cy + r * 0.4)}`, '#A79A86', Math.max(2.6, r * 0.13))}
      {[0, 1, 2, 3, 4, 5].map((i) =>
        dot(
          x + r * 0.62 * Math.cos(i * 1.047),
          cy + r * 0.5 * Math.sin(i * 1.047),
          r * 0.46,
          i % 2 ? '#6E9C45' : '#4F7F33',
        ),
      )}
      {dot(x, cy, r * 0.6, '#4F7F33')}
      {places.map(([px, py], i) =>
        i < gone ? (
          <ellipse
            key={`${n(px)} ${n(py)}`}
            cx={n(x + r * 1.15 * ((2 * (((i * 7) % gone) + 0.5)) / gone - 1))}
            cy={n(base + r * 0.05 + (i % 3) * r * 0.09)}
            rx={n(r * 0.1)}
            ry={n(r * 0.055)}
            fill={BLOOMS[i % 2]}
          />
        ) : (
          <g key={`${n(px)} ${n(py)}`}>
            {dot(px, py, r * 0.145, BLOOMS[i % 2])}
            {dot(px, py, r * 0.06, '#E68F9A', 'eye')}
          </g>
        ),
      )}
    </>
  );
}

const LEAF = 'M0 0C6 -9 16 -9 22 -2C16 6 6 7 0 0Z';

export const garden: Drawings = {
  big(x, y, r, kind) {
    if (kind === 'warm') {
      return (
        <At x={x} y={y} turn={9}>
          {fan(r * 1.02, 10, ['#FFF6DC', '#FBE3AE'], '#9A4A22')}
        </At>
      );
    }
    if (kind === 'work') {
      const bed = (at: number) => y + 56 - 26 * Math.exp(-(((at - x - 20) / 46) ** 2));
      return (
        <>
          {fill(
            `M${x - 104} ${y + 90}C${x - 74} ${y + 54} ${x - 36} ${y + 30} ${x + 20} ${y + 30}S${x + 80} ${y + 52} ${x + 100} ${y + 56}V${y + 90}Z`,
            '#3E7A3A',
          )}
          {Array.from({ length: 46 }, (_, i) => {
            const at = x - 58 + i * 3.4;
            const top = bed(at) + 4;
            return dot(at, top + hash(i) * (y + 78 - bed(at)), 4.3, ['#F2542F', '#FF7A52', '#D93A22'][i % 3]);
          })}
          <At x={x - 28} y={y + 20} k={1.62}>
            {lady({
              ...WALKING,
              parasol: '#FFF4D6',
              shade: '#EBD7A4',
              dress: '#A59EE0',
              light: '#E4DFFA',
              hair: '#1A1420',
            })}
          </At>
          {roseTree(x + 38, y + 40, 27, 1, 17)}
        </>
      );
    }
    return (
      <>
        {line(`M${x - 20} ${y + 24}C${x - 10} ${y + 8} ${x - 4} ${y - 2} ${x + 2} ${y - 8}`, '#B4D07C', 4)}
        <path transform={`translate(${x - 14} ${y + 14}) rotate(-10)`} d={LEAF} fill="#8DB455" />
        <path transform={`translate(${x - 10} ${y + 8}) rotate(-165)`} d={LEAF} fill="#B4D07C" />
        <At x={x + 6} y={y - 13}>
          {rose(15)}
        </At>
      </>
    );
  },
  small: (x, y, r) => (
    <At x={x} y={y} twinkles>
      {rose(r * 0.98)}
    </At>
  ),
  tip: (x, y, waits) => (
    <>
      {waits && halo(x, y - 3, 20, 27, ['#F2704C', '#F9B08E'], 7, 4)}
      <At x={x} y={y - 3} k={0.7}>
        {lady(waits ? { ...WALKING, parasol: '#C8391F', shade: '#A32A16' } : WALKING)}
      </At>
    </>
  ),
  usage: (x, y, r, used) => (
    <>
      <ellipse cx={x} cy={y + r + 15} rx={r + 20} ry={n(r * 0.24)} fill="#35601F" />
      {roseTree(x, y + r + 13, (r + 13) * 0.86, 1 - used, 26)}
    </>
  ),
  day(x, base, w, h, day) {
    const [buds, petals] = {
      highest: [
        ['#FFD9CF', '#FFFFFF'],
        ['#B3261C', '#D2452E'],
      ],
      today: [
        ['#FFFFFF', '#DCE1FA'],
        ['#4A5AA6', '#6C7CCB'],
      ],
      plain: [
        ['#F3A9B3', '#FFF1E6'],
        ['#4F7F33', '#6E9C45'],
      ],
    }[day];
    const m = x + w / 2;
    const r = 13;
    const top = base - h + r;
    const offsets = [
      [-7, -3],
      [0, -8],
      [8, -2],
      [-3, 2],
      [4, 6],
      [-8, 6],
      [3, -2],
    ];
    return (
      <>
        {line(`M${m} ${base}V${top}`, '#7D7060', 3.4)}
        {[0, 1, 2, 3, 4].map((i) =>
          dot(m + 7 * Math.cos(i * 1.2566 - 1.57), top + 1 + 7 * Math.sin(i * 1.2566 - 1.57), 7.2, petals[i % 2]),
        )}
        {dot(m, top + 1, 8, petals[0])}
        {offsets.map(([dx, dy], i) => dot(m + dx, top + dy, 2.3, buds[i % 2]))}
      </>
    );
  },
  check: (lit, roof, mark) => (
    <>
      {line('M32 20V67', '#8FA898', 3.6)}
      {canopy(32, 31, 62, roof, roof, '#F9F3E3')}
      {line('M32 0V25M32 0C24 8 21 16 21.5 26M32 0C40 8 43 16 42.5 26', '#FFFFFF55', 1.8)}
      <circle cx="32" cy="46" r="14.5" fill={lit} />
      {mark}
    </>
  ),
};
