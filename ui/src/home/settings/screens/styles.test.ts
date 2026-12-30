// What only the style sheet decides about the part "Screens": jsdom plays nothing, so the rules themselves are read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the moves of the part "Screens"', () => {
  const css = readFileSync('src/home/settings/screens/screens.css', 'utf8');
  const [moving, still] = css.split('@media (prefers-reduced-motion: reduce)');
  const part = '.desk.is-live .panel:not([data-ghost])';

  it('has the times of the design: the map, a line, the numbers, the edge of a screen', () => {
    for (const rule of [
      `${part} .desk-map-in.is-turn-a {\n  animation: map-turn-a var(--fade-ms) var(--ease-out);`,
      `${part} .desk-map-in.is-turn-b {\n  animation: map-turn-b var(--fade-ms) var(--ease-out);`,
      `${part} .screens-line {\n  animation: home-rise var(--arrive-ms) var(--ease-out) backwards;`,
      `${part} .mon-num {\n  animation: home-pop var(--arrive-ms) cubic-bezier(0.2, 0.9, 0.3, 1) backwards;`,
      `${part} .mon {\n  transition:\n    border-color var(--tint-ms) var(--ease-out),`,
    ])
      expect(moving).toContain(rule);
  });

  it('moves no line of another panel, and nothing on the copy that fades as Settings closes', () => {
    const selectors = [...css.matchAll(/^\s*(\.desk\.is-live [^{,]+)[{,]/gm)].map((found) => found[1].trim());
    expect(selectors.length).toBeGreaterThan(8);
    for (const selector of selectors) expect(selector.startsWith(`${part} `), selector).toBe(true);
    expect(selectors.filter((selector) => / \.line\b/.test(selector))).toEqual([]);
  });

  it('stands still with reduced motion, by selectors as strong as those that move', () => {
    for (const one of ['.desk-map-in.is-turn-a', '.desk-map-in.is-turn-b', '.screens-line', '.mon-num'])
      expect(still).toContain(`${part} ${one}`);
    expect(still).toContain('animation: none');
    expect(still).toContain('transition: none');
  });
});
