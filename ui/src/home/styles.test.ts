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
});
