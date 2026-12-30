/** The Magpie: the bird on its gate, snow flakes and bare winter trees. */
import { At, box, dot, fill, line, n } from './svg';
import type { Drawings } from './types';

const bird = (
  <>
    {fill('M-9 3L-33 13L-30 17L-5 9Z', '#15171E', 'tail')}
    {fill('M-12 2C-10 -9 3 -14 12 -11C19 -9 19 0 13 5C6 11 -8 11 -12 2Z', '#15171E', 'body')}
    {fill('M-6 6C0 11 8 9 12 4C6 3 0 2 -6 6Z', '#FFFFFF', 'belly')}
    {fill('M-9 1C-6 -7 2 -9 7 -7C5 -1 -1 3 -9 1Z', '#2E7C88', 'wing')}
    {dot(15, -12, 6.6, '#15171E')}
    {fill('M20 -13L28 -11L20 -9Z', '#15171E', 'beak')}
    {dot(16.6, -13.4, 1.4, '#FFFFFF')}
    {line('M2 9V15M7 8V14', '#15171E', 1.8)}
  </>
);

function flake(r: number, colour: string, width: number) {
  const arm = `M0 0V${n(-r)}M0 ${n(-r * 0.62)}L${n(-r * 0.28)} ${n(-r * 0.88)}M0 ${n(-r * 0.62)}L${n(r * 0.28)} ${n(-r * 0.88)}`;
  return [0, 60, 120, 180, 240, 300].map((turn) => (
    <g key={turn} transform={`rotate(${turn})`}>
      {line(arm, colour, width)}
    </g>
  ));
}

const FLAKES: readonly (readonly [number, number, number, string, number, number])[] = [
  [4, -6, 38, '#DCE6FF', 5, 10],
  [44, 36, 17, '#A9BCEC', 3.6, 0],
  [-46, 34, 15, '#A9BCEC', 3.4, 20],
];

/** Snow on the branches: how far to the side and how high on the tree. */
const SNOW: readonly (readonly [number, number])[] = [
  [-10, 0.64],
  [11, 0.78],
  [-7, 0.9],
  [0, 1],
  [13, 0.61],
  [-5, 0.5],
  [6, 0.62],
];

export const magpie: Drawings = {
  big(x, y, r, kind) {
    const p = (dx: number, dy: number) => `${n(x + r * dx)} ${n(y + r * dy)}`;
    if (kind === 'warm') {
      return (
        <>
          <circle cx={x} cy={y} r={n(r * 0.92)} fill="#F3B27A" />
          <circle cx={x} cy={y} r={n(r * 0.66)} fill="#F9CB9C" />
          <circle className="art-tw" cx={x} cy={y} r={n(r * 0.4)} fill="#FFF3E0" />
          {line(
            `M${p(1, 0.5)}C${p(0.4, 0.3)} ${p(0, 0.42)} ${p(-0.8, 0.1)}M${p(0.35, 0.32)}L${p(0.1, -0.25)}M${p(-0.2, 0.33)}L${p(-0.45, -0.12)}`,
            '#4A3626',
            r * 0.075,
          )}
          {line(`M${p(0.9, 0.4)}C${p(0.4, 0.23)} ${p(0.1, 0.33)} ${p(-0.3, 0.22)}`, '#FFFFFF', r * 0.075)}
          {r > 55 && (
            <At x={x - r * 0.02} y={y + r * 0.16} k={r / 62}>
              {bird}
            </At>
          )}
        </>
      );
    }
    if (kind === 'work') {
      return (
        <>
          {FLAKES.map(([dx, dy, size, colour, width, turn]) => (
            <At key={dx} x={x + dx} y={y + dy} turn={turn}>
              {flake(size, colour, width)}
            </At>
          ))}
        </>
      );
    }
    return (
      <At x={x - 6} y={y + 4}>
        {fill('M-14 26C-10 0 6 -22 26 -26C26 -6 10 18 -14 26Z', '#E6F2F0')}
        {line('M-20 32C-8 10 6 -6 20 -20', '#1F4F58', 2.6)}
        {fill('M-2 14C6 12 14 4 20 -6C10 -2 2 4 -2 14Z', '#5FA7AE')}
      </At>
    );
  },
  small: (x, y, r) => (
    <At x={x} y={y} turn={12} twinkles>
      {flake(r * 0.95, '#FFFFFF', Math.max(2.4, r * 0.17))}
    </At>
  ),
  tip: (x, y, waits) => (
    <>
      {waits && (
        <>
          <circle cx={x} cy={y - 10} r="22" fill="#EB9A58" />
          <circle cx={x} cy={y - 10} r="15" fill="#FBD9AF" />
        </>
      )}
      <At x={x} y={y - 13} k={0.92}>
        {bird}
      </At>
    </>
  ),
  usage(x, y, r, used) {
    const q = r + 20;
    const top = y + q - 2 * q * used;
    const id = `magpie-${n(x)}-${n(used * 100)}`;
    const snow = (at: number, curve: number) =>
      `M${x - q} ${n(at)}q${n(q * 0.5)} ${n(-q * curve)} ${q} 0t${q} 0V${y + q}H${x - q}Z`;
    return (
      <>
        <clipPath id={id}>
          <circle cx={x} cy={y} r={q} />
        </clipPath>
        <g clipPath={`url(#${id})`}>
          {box(x - q, y - q, 2 * q, 2 * q, '#5C74AE')}
          {dot(x, y - q * 0.12, q * 0.56, '#F3B27A')}
          {dot(x, y - q * 0.12, q * 0.38, '#FFE9CC')}
          {fill(snow(top + 4, 0.24), '#F4F2F6', 'snow')}
          {fill(snow(top + q * 0.4, 0.2), '#CCD6EF', 'drift')}
        </g>
      </>
    );
  },
  day(x, base, w, h, day) {
    const [wood, snow] = {
      highest: ['#A03A22', '#F2B8A4'],
      today: ['#4C629C', '#8EA3D6'],
      plain: ['#4A3B30', '#FFFFFF'],
    }[day];
    const m = x + w / 2;
    const tall = h - 3;
    const y = (part: number) => Math.round(base - tall * part);
    return (
      <>
        {line(
          `M${m} ${base}C${m - 2} ${y(0.4)} ${m + 2} ${y(0.6)} ${m} ${y(1)}M${m} ${y(0.3)}L${m - 10} ${y(0.62)}M${m} ${y(0.42)}L${m + 11} ${y(0.76)}M${m} ${y(0.62)}L${m - 7} ${y(0.88)}M${m + 5} ${y(0.58)}L${m + 13} ${y(0.6)}`,
          wood,
          3.4,
        )}
        {SNOW.map(([dx, part]) => dot(m + dx, y(part), 3.6, snow))}
      </>
    );
  },
  check: (lit, roof, mark) => (
    <>
      {box(12, 24, 40, 42, '#6B5442', 4)}
      <circle cx="32" cy="45" r="14.5" fill={lit} />
      <g transform="translate(0 -1)">{mark}</g>
      {line('M4 28L32 5L60 28', roof, 8)}
      {line('M9 20L32 1L55 20', '#FFFFFF', 6)}
    </>
  ),
};
