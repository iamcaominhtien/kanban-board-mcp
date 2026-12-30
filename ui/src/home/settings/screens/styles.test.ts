// What only the style sheet decides about the part "Screens": jsdom plays nothing, so the rules themselves are read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the moves of the part "Screens"', () => {
  const css = readFileSync('src/home/settings/screens/screens.css', 'utf8');

  it('has the times of the design: the map, a line, the numbers, the edge of a screen', () => {
    for (const rule of [
      'animation: map-turn-a var(--fade-ms) var(--ease-out)',
      'animation: map-turn-b var(--fade-ms) var(--ease-out)',
      'animation: home-rise var(--arrive-ms) var(--ease-out) backwards',
      'animation: home-pop var(--arrive-ms) cubic-bezier(0.2, 0.9, 0.3, 1) backwards',
      'transition:\n    border-color var(--tint-ms) var(--ease-out),\n    outline-color var(--tint-ms) var(--ease-out);',
    ])
      expect(css).toContain(rule);
  });

  it('stands still with reduced motion', () => {
    const still = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    for (const part of ['.desk-map-in', '.line', '.mon-num', '.mon']) expect(still).toContain(part);
    expect(still).toContain('animation: none');
    expect(still).toContain('transition: none');
  });
});
