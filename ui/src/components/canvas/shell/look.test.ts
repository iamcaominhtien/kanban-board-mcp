import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync(new URL('./look.css', import.meta.url), 'utf8');
function colours(look: string): Record<string, string> {
  const body = new RegExp(`\\[data-look='${look}'\\] \\{([^}]*)\\}`).exec(css)![1];
  return Object.fromEntries([...body.matchAll(/--lk-([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}
function light(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Each text colour with the surfaces it is written on. */
const PAIRS: Record<string, string[]> = {
  text: ['panel', 'panel-2', 'panel-3', 'accent-soft', 'plane'],
  'text-muted': ['panel', 'panel-2', 'panel-3', 'accent-soft', 'plane'],
  accent: ['panel', 'panel-2', 'accent-soft'],
  'on-accent': ['accent', 'accent-hover'],
  danger: ['panel', 'panel-2', 'danger-soft'],
  'warn-text': ['warn-soft'],
  'info-text': ['info-soft'],
  'ai-text': ['ai-soft'],
  comment: ['panel'],
  'on-comment': ['comment'],
};

test.each(['light', 'dark'])('the %s look: every text colour is at least 4.5:1 on what it is written on', (look) => {
  const c = colours(look);
  const low = Object.entries(PAIRS).flatMap(([text, surfaces]) =>
    surfaces
      .map((s) => ({ pair: `${text} on ${s}`, ratio: contrast(c[text], c[s]) }))
      .filter((x) => !(x.ratio >= 4.5))
      .map((x) => `${x.pair}: ${x.ratio.toFixed(2)}`),
  );
  expect(low).toEqual([]);
});

test('the two looks name the same colours', () => {
  expect(Object.keys(colours('dark')).sort()).toEqual(Object.keys(colours('light')).sort());
});
