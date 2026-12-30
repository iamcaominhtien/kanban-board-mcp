import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const HOME = join(process.cwd(), 'src/home');

describe('the styles of Home', () => {
  it('use no variable that nothing defines', () => {
    const files = readdirSync(HOME, { recursive: true, encoding: 'utf8' }).filter(
      (name) => /\.(css|tsx)$/.test(name) && !name.includes('.test.'),
    );
    const sources = files.map((name) => readFileSync(join(HOME, name), 'utf8')).join('\n');
    const defined = new Set([...sources.matchAll(/['"]?(--[a-z0-9-]+)['"]?\s*:/g)].map((m) => m[1]));
    // the waves of the widgets name their colour alone, and write `var(--…)` around it later
    const used = new Set([
      ...[...sources.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]),
      ...[...sources.matchAll(/'(paint-[a-z0-9-]+)'/g)].map((m) => `--${m[1]}`),
    ]);
    expect([...used].filter((name) => !defined.has(name))).toEqual([]);
  });

  // Vietnamese capitals carry two marks (Ỗ, Ẩ) and stand higher than the line: a text that is cut to its
  // box loses the upper one, and a title of two lines shows the marks of the third as dashes.
  it('leaves room above every text it cuts, and cuts the third line of a title off', () => {
    const rules = [...readFileSync(join(HOME, 'home.css'), 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
      ([, selector, body]) => ({ selectors: selector.replace(/\/\*[\s\S]*?\*\//g, '').split(','), body }),
    );
    const trimmed = (test: (body: string) => boolean) =>
      rules.filter((r) => test(r.body)).flatMap((r) => r.selectors.map((s) => s.trim()));
    const cut = trimmed((body) => /text-overflow: ellipsis|-webkit-line-clamp/.test(body));
    const roomy = new Set(trimmed((body) => body.includes('padding-top: var(--mark-room)')));
    expect(cut.filter((s) => !roomy.has(s))).toEqual([]);
    const clamped = trimmed((body) => body.includes('-webkit-line-clamp'));
    const below = new Set(trimmed((body) => body.includes('clip-path: inset(0 0 0.09em)')));
    expect(clamped.filter((s) => !below.has(s))).toEqual([]);
  });

  // a content that fades is drawn as a layer of its own: under the button over the widget, its buttons would be covered
  it('draws the content of a widget over the button that covers the widget', () => {
    const css = readFileSync(join(HOME, 'home.css'), 'utf8');
    expect(css).toMatch(/\.desk \.wg-p\.wg-new \{\s*z-index: var\(--layer-widget\);/);
  });

  it('plays every move of a call with "Calm" as with "Full"', () => {
    const css = readFileSync(join(HOME, 'call/call.css'), 'utf8');
    expect(css).toContain('.desk:is(.is-live, .is-calm) .call-dim:not(.is-off)');
    expect(css).not.toMatch(/\.desk\.is-live[ .]/);
  });
});
