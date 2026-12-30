/** Impression, Sunrise: a red sun, rowing boats and sails on the harbour. */
import { At, box, dot, fill, halo, line, n } from './svg';
import type { Drawings } from './types';

/** A rower standing in a boat, as in the harbour. */
const boat = (colour: string) => (
  <>
    {fill('M-22 0C-20 8 -14 11 -6 11H9C16 11 21 7 23 -1C12 2 -10 2 -22 0Z', colour)}
    {line('M-5 1V-13', colour, 6)}
    {dot(-5, -19, 4.2, colour)}
    {line('M9 1V-6', colour, 6)}
    {dot(9, -11, 3.8, colour)}
    {line('M-5 -10L-13 -4L-20 13', colour, 2.6)}
  </>
);

const WAVES = ['#5FA2A6', '#8CC4C2', '#4F9297'];
const BIRDS: readonly (readonly [number, number, number])[] = [
  [-16, -4, 1.1],
  [12, -14, 0.8],
  [4, 16, 1],
  [22, 8, 0.6],
];

export const sunrise: Drawings = {
  big(x, y, r, kind) {
    if (kind === 'warm') {
      return (
        <>
          {halo(x, y, r * 0.5, r, ['#FFD9B8', '#F9A778', '#FFC394'], 9, 6)}
          {dot(x, y, r * 0.36, '#FFF3E2', 'art-tw')}
        </>
      );
    }
    if (kind === 'work') {
      return (
        <>
          {WAVES.map((colour, i) =>
            line(`M${x - 62 + i * 5} ${y + 26 + i * 11}q15 -7 30 0t30 0t30 0t30 0`, colour, 5, '26 9'),
          )}
          {dot(x + 12, y - 26, 15, '#F58A58', 'art-tw')}
          <At x={x - 26} y={y + 16} k={1.05}>
            {boat('#0F2A2E')}
          </At>
          <At x={x + 36} y={y + 30} k={0.72}>
            {boat('#0F2A2E')}
          </At>
        </>
      );
    }
    return (
      <>
        {BIRDS.map(([dx, dy, k]) =>
          line(
            `M${x + dx} ${y + dy}q${n(-6 * k)} ${n(-9 * k)} ${n(-14 * k)} ${n(-4 * k)}M${x + dx} ${y + dy}q${n(6 * k)} ${n(-9 * k)} ${n(14 * k)} ${n(-4 * k)}`,
            '#EAF3DC',
            3.6 * k,
          ),
        )}
      </>
    );
  },
  small: (x, y, r) => (
    <>
      {halo(x, y, r * 0.86, r, ['#FFD2A8'], 6, 4)}
      {dot(x, y, r * 0.5, '#F07A48', 'art-tw')}
    </>
  ),
  tip: (x, y, waits) => (
    <>
      {waits && halo(x, y - 10, 17, 24, ['#FFD9B8', '#F6B765'], 7, 4)}
      <At x={x} y={y - 4} k={0.92}>
        {boat(waits ? '#A33A1C' : '#0F2A2E')}
      </At>
    </>
  ),
  usage(x, y, r, used) {
    const q = r + 20;
    const sun = y + q * 0.25 - (1 - used) * q;
    const id = `sunrise-${n(x)}-${n(used * 100)}`;
    return (
      <>
        <clipPath id={id}>{dot(x, y, q, '#000')}</clipPath>
        <g clipPath={`url(#${id})`}>
          {box(x - q, y - q, 2 * q, 2 * q, '#4A7D80')}
          {line(
            `M${x - q} ${n(y - q * 0.62)}h${n(q * 1.1)}M${n(x - q * 0.1)} ${n(y - q * 0.4)}h${q}`,
            '#D9835C',
            q * 0.13,
          )}
          {halo(x, sun, r * 0.72, r * 1.05, ['#F6A274'], 7, 4)}
          {dot(x, sun, r * 0.52, '#F0603A')}
          {box(x - q, y + q * 0.25, 2 * q, q, '#1D474D')}
          {[0, 1, 2, 3].map((k) =>
            line(
              `M${n(x - q * (0.42 - 0.08 * k))} ${n(y + q * (0.42 + k * 0.17))}h${n(q * (0.84 - 0.16 * k))}`,
              '#F0784C',
              q * 0.085,
              '9 7',
            ),
          )}
        </g>
      </>
    );
  },
  day(x, base, w, h, day) {
    const [hull, sail] = {
      highest: ['#8E2E17', '#F07A48'],
      today: ['#1E5660', '#7DB6B8'],
      plain: ['#2F4F52', '#93B5AF'],
    }[day];
    const m = x + w / 2;
    return (
      <>
        {fill(`M${m - 11} ${base - 6}H${m + 13}L${m + 8} ${base}H${m - 7}Z`, hull)}
        {line(`M${m} ${base - 6}V${base - h}`, hull, 3)}
        {fill(
          `M${m + 3} ${base - h + 3}C${m + 13} ${n(base - h * 0.6)} ${m + 13} ${n(base - h * 0.35)} ${m + 11} ${base - 10}H${m + 3}Z`,
          sail,
        )}
        {fill(`M${m - 3} ${base - h + 9}L${m - 10} ${base - 10}H${m - 3}Z`, hull)}
      </>
    );
  },
  check: (lit, roof, mark) => (
    <>
      {fill('M14 66L21 34H43L50 66Z', '#3E6B70')}
      {line('M17 54H47', roof, 7)}
      <circle cx="32" cy="32" r="17" fill="#2A5960" />
      <circle cx="32" cy="32" r="14.5" fill={lit} />
      <g transform="translate(0 -14)">{mark}</g>
      {line('M4 66q7 -5 14 0t14 0t14 0t14 0', '#7FB0AE', 4)}
    </>
  ),
};
