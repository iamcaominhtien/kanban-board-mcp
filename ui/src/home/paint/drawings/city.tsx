/** Snowy city: pixel snow, pines, a tram and lit windows. */
import type { ReactNode } from 'react';
import { box, n } from './svg';
import type { Drawings } from './types';

/** Rows of letters drawn as squares of side `u`; a letter without a colour is left empty. */
function px(rows: readonly string[], u: number, colours: Record<string, string>, x = 0, y = 0): ReactNode {
  return rows.flatMap((row, j) =>
    [...row.matchAll(/(.)\1*/g)]
      .filter((run) => colours[run[1]] !== undefined)
      .map((run) => box(x + run.index * u, y + j * u, run[0].length * u + 0.3, u + 0.3, colours[run[1]])),
  );
}

/** A disc `2r` squares across, each square's letter by `of`. */
const disc = (r: number, of: (x: number, y: number) => string): string[] =>
  Array.from({ length: 2 * r }, (_, y) =>
    Array.from({ length: 2 * r }, (_, x) =>
      (x - r + 0.5) ** 2 + (y - r + 0.5) ** 2 < r * r + 0.3 ? of(x, y) : '.',
    ).join(''),
  );

const STAR = ['..a..', '.aba.', 'abcba', '.aba.', '..a..'];
const TRAM = [
  '......k........',
  '......k........',
  '.rrrrrrrrrrrrr.',
  'rrrrrrrrrrrrrrr',
  'ryyryyryyryyryr',
  'ryyryyryyryyryr',
  'rrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrl',
  '.kk..kk..kk.kk.',
];

/** The clock of the big warm drawing: a rim, a face, its four hours and both hands. */
function clockRows(): string[] {
  const rows = disc(13, (x, y) => {
    const d = (x - 12.5) ** 2 + (y - 12.5) ** 2;
    if (d > 121) return 'k';
    return d < 64 ? 'w' : 'y';
  }).map((row) => [...row]);
  for (let y = 6; y < 14; y += 1) rows[y][13] = rows[y][12] = 'i';
  for (let x = 13; x < 19; x += 1) rows[13][x] = rows[12][x] = 'i';
  for (const [x, y] of [
    [12, 3],
    [13, 3],
    [12, 22],
    [13, 22],
    [3, 12],
    [3, 13],
    [22, 12],
    [22, 13],
  ])
    rows[y][x] = 'i';
  return rows.map((row) => row.join(''));
}

const HOUSES: readonly (readonly [number, number, number, string])[] = [
  [-66, 40, 74, '#7A2F3A'],
  [-22, 46, 104, '#2C3A72'],
  [28, 44, 86, '#7A5330'],
];

function pine(x: number, base: number, h: number, leaves: string, snow: string, star: string) {
  const tiers = Math.max(3, Math.round(h / 9));
  return (
    <>
      {box(x - 1.5, base - 4, 3, 4, '#5A3A2E')}
      {Array.from({ length: tiers }, (_, i) => {
        const w = Math.round(((tiers - i) * (26 / tiers) + 3) / 6) * 6 + 3;
        const y = base - 4 - (i + 1) * ((h - 10) / tiers);
        return (
          <g key={i}>
            {box(x - w / 2, y, w, (h - 10) / tiers + 0.4, leaves)}
            {box(x - w / 2 + 3, y, Math.max(3, w - 9), 2.4, snow)}
          </g>
        );
      })}
      {box(x - 1.5, base - h + 1, 3, 6, star)}
      {box(x - 4.5, base - h + 3, 9, 2, star)}
    </>
  );
}

/** Where the dark squares of the moon are its craters. */
const CRATERS = new Set(['7,6', '8,6', '7,7', '12,4', '5,13', '6,13', '5,14', '3,9']);

export const city: Drawings = {
  big(x, y, r, kind) {
    if (kind === 'warm') {
      const u = r / 15;
      return (
        <>{px(clockRows(), u, { k: '#8A4B14', w: '#FFF6E0', y: '#FFE9B0', i: '#2A1B3A' }, x - 13 * u, y - 13 * u)}</>
      );
    }
    if (kind === 'work') {
      return (
        <>
          {HOUSES.map(([dx, w, h, wall]) => {
            const left = x + dx;
            const top = y + 78 - h;
            const floors = Math.floor(h / 21);
            const across = Math.floor(w / 14);
            return (
              <g key={dx}>
                {box(left, top, w, h, wall)}
                {box(left - 3, top - 5, w + 6, 6, '#DCE4FF')}
                {Array.from({ length: floors * across }, (_, at) => {
                  const i = at % across;
                  const j = Math.floor(at / across);
                  const colour = (i * 3 + j * 5 + w) % 4 ? '#FFD877' : '#1B1F4A';
                  return <g key={at}>{box(left + 5 + i * 13, top + 9 + j * 20, 8, 11, colour)}</g>;
                })}
              </g>
            );
          })}
        </>
      );
    }
    return pine(x, y + 34, 66, '#2E8A70', '#DCE4FF', '#FFD877');
  },
  small(x, y, r) {
    const u = Math.max(3, Math.round(r / 3.2));
    return (
      <g className="art-tw">{px(STAR, u, { a: '#FFAE4A', b: '#FFD877', c: '#FFFFFF' }, x - 2.5 * u, y - 2.5 * u)}</g>
    );
  },
  tip: (x, y, waits) => (
    <>
      {px(TRAM, 3, { k: '#1B1A3C', r: waits ? '#B5371B' : '#A8323E', y: '#FFE08A', l: '#FFFFFF' }, x - 23, y - 22)}
      {waits && px(['a', 'a', 'a', '.', 'a'], 3.4, { a: '#8A2A0C' }, x + 27, y - 22)}
    </>
  ),
  usage(x, y, r, used) {
    const half = 11;
    const u = (r + 16) / half;
    const rows = disc(half, (i, j) => {
      if (i >= 2 * half * (1 - used)) return 'd';
      return CRATERS.has(`${i},${j}`) ? 'c' : 'm';
    });
    const flakes = [
      [-r - 26, -r - 6],
      [r + 16, -r - 12],
      [r + 22, r * 0.6],
      [-r - 20, r + 4],
    ];
    return (
      <>
        {flakes.map(([dx, dy]) => box(x + dx, y + n(dy), 3, 3, '#DADFF8'))}
        {px(rows, u, { m: '#F4F1FF', c: '#C4C8E8', d: '#4A4A92' }, x - half * u, y - half * u)}
      </>
    );
  },
  day(x, base, w, h, day) {
    const [leaves, snow] = {
      highest: ['#B5342E', '#FFD0B8'],
      today: ['#4756B4', '#C6D1F8'],
      plain: ['#1F5F52', '#EAF1FF'],
    }[day];
    return pine(x + w / 2, base, h, leaves, snow, '#FFAE4A');
  },
  check: (lit, roof, mark) => (
    <>
      {box(10, 28, 44, 40, '#6A6ABC')}
      {box(20, 34, 24, 24, '#1B1A3C')}
      {box(22, 36, 20, 20, lit)}
      {mark}
      {[0, 1, 2, 3, 4].map((i) => box(6 + i * 5, 24 - i * 5, 52 - i * 10, 5.4, roof))}
      {box(3, 28, 58, 4, '#EAF1FF')}
    </>
  ),
};
