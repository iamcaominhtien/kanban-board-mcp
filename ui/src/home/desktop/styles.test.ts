// @vitest-environment jsdom
// What only the style sheet decides about the line on the desktop: jsdom plays nothing, so the rules themselves are read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/home/desktop/desktop.css', 'utf8');

/** The selector of the first rule that says `declaration`. */
function selectorOf(declaration: string): string {
  const rule = css.split('}').find((part) => part.includes(declaration)) ?? '';
  // inside a media block the rule's own selector follows the block's opening brace
  const selector = rule.slice(0, rule.lastIndexOf('{')).split('*/').at(-1) ?? '';
  return selector.slice(selector.lastIndexOf('{') + 1).trim();
}

describe('the line that leaves', () => {
  // the fading copy `leave` makes must not start the line's way in again: it would blink and slide in while it fades
  it('has its way in, and none for reduced motion, on the line and not on the copy that fades', () => {
    const desk = document.createElement('div');
    desk.className = 'desk';
    desk.innerHTML =
      '<output class="hello hello-news"></output><output class="hello hello-news" data-ghost=""></output>';
    const [line, ghost] = desk.children;
    for (const declaration of ['animation: home-news-in', 'animation: none']) {
      const selector = selectorOf(declaration);
      expect(line.matches(selector), selector).toBe(true);
      expect(ghost.matches(selector), selector).toBe(false);
    }
  });
});
