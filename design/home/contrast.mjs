// Checks that the words of Home can be read in every painting: every pair of a text colour and a ground of the table
// ui/src/home/paint/colours.json is at least 4.5:1 (all of them are small text somewhere), and every pair of large words at least 3:1.
//   node design/home/contrast.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TABLE = new URL('../../ui/src/home/paint/colours.json', import.meta.url);
const LEAST = 4.5;
const LEAST_LARGE = 3;
/** Colours of words that no painting changes. */
const FIXED = { cream: '#fff6dc', white: '#ffffff' };
/** Text colour, then the grounds Home writes it on. Names are those of the table, or of FIXED. */
export const PAIRS = [
  ['cream', ['night', 'deep', 'dark green', 'ink', 'apps', 'hover', 'dim']],
  ['white', ['deep', 'dark green']],
  [
    'ink',
    [
      'work',
      'pale',
      'milk',
      'review',
      'needs you',
      'done',
      'own AI',
      'overdue',
      'next',
      'panel',
      'panel shade',
      'panel shade 2',
      'waits row',
      'queue',
      'butter soft',
      'cream deep',
      'label',
    ],
  ],
  ['quiet', ['panel', 'panel shade 2']],
  ['deep', ['panel']],
  ['label', ['night']],
  ['work', ['night']],
  ['review', ['night']],
  ['needs you', ['night']],
  ['own AI', ['night']],
];

const channel = (value) => (value <= 10 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => channel(Number.parseInt(hex.slice(at, at + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Large words (the 27 px counts of "At work") need 3:1. On The Starry Night the first count is "needs you". */
export const LARGE_PAIRS = [
  ['work', ['deep']],
  ['own AI', ['deep']],
  ['butter soft', ['deep']],
];

/** The WCAG contrast of two colours written `#rrggbb`. */
export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The pairs under 4.5:1 in a table of the shape of colours.json. */
export function unreadable(table) {
  const found = [];
  table.paintings.forEach((painting, column) => {
    const colour = (name) => FIXED[name] ?? table.colours.find((row) => row.name === name).values[column];
    const first = painting === 'starry' ? [['needs you', ['deep']]] : [];
    for (const [pairs, least] of [
      [PAIRS, LEAST],
      [[...LARGE_PAIRS, ...first], LEAST_LARGE],
    ]) {
      for (const [text, grounds] of pairs) {
        for (const ground of grounds) {
          const ratio = contrast(colour(text), colour(ground));
          if (ratio < least) found.push(`${painting}: ${text} on ${ground} is ${ratio.toFixed(2)}:1`);
        }
      }
    }
  });
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = unreadable(JSON.parse(readFileSync(TABLE, 'utf8')));
  if (found.length) {
    console.error(found.join('\n'));
    process.exit(1);
  }
  console.log('every pair of the table can be read: 4.5:1 for small words, 3:1 for large ones');
}
