// @vitest-environment jsdom
/** A `::highlight()` rule costs nothing until its name holds a range: see `highlightRegistry.ts`. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteHighlight, setHighlight } from './highlightRegistry';

const inUse = () => document.documentElement.dataset.hl;

describe('the highlight registry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.hl;
  });

  it('says on <html> which names hold a range', () => {
    const highlights = new Map<string, unknown>();
    vi.stubGlobal('CSS', { highlights });
    setHighlight('a', { size: 1 });
    setHighlight('b', { size: 2 });
    expect(inUse()).toBe('a b');
    setHighlight('a', { size: 0 });
    expect(inUse()).toBe('b');
    expect(highlights.has('a')).toBe(true);
    deleteHighlight('b');
    expect(inUse()).toBeUndefined();
    expect(highlights.has('b')).toBe(false);
  });

  it('does nothing where the browser has no highlights', () => {
    vi.stubGlobal('CSS', {});
    setHighlight('a', { size: 1 });
    deleteHighlight('a');
    expect(inUse()).toBeUndefined();
  });
});

const SRC = join(__dirname, '..');
const files = (ext: RegExp) =>
  (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => ext.test(f)).map((f) => join(SRC, f));

describe('the app', () => {
  it('has no ::highlight() rule that applies while its name is out of use', () => {
    const loose: string[] = [];
    let rules = 0;
    for (const file of files(/\.css$/)) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, selectors] of css.matchAll(/([^{}]+)\{/g)) {
        for (const selector of selectors.split(',')) {
          const name = /::highlight\(([\w-]+)\)/.exec(selector)?.[1];
          if (!name) continue;
          rules += 1;
          if (!selector.includes(`:where(:root[data-hl~='${name}'])`)) loose.push(`${file}: ${selector.trim()}`);
        }
      }
    }
    expect(rules).toBeGreaterThan(100);
    expect(loose).toEqual([]);
  });

  it('registers highlights through the registry only', () => {
    const direct = files(/(?<!\.test)\.tsx?$/)
      .filter((f) => !f.endsWith('highlightRegistry.ts'))
      .filter((f) => /highlights\??\.(set|delete)\(|\breg\??\.(set|delete)\(/.test(readFileSync(f, 'utf8')));
    expect(direct).toEqual([]);
  });
});
