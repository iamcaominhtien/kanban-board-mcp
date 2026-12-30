import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const UI = process.cwd();

describe('the licences the build ships', () => {
  it('holds the licence of each font and the NOTICE', async () => {
    const { shipLicences } = await import(/* @vite-ignore */ join(UI, 'ship-licences.js'));
    const emitFile = vi.fn();
    shipLicences.generateBundle.call({ emitFile });
    const shipped = emitFile.mock.calls.map(([file]) => file.fileName);
    const fonts = readdirSync(join(UI, 'src/home/assets/fonts')).filter((name) => name.endsWith('.woff2'));
    const families = new Set(fonts.map((name) => name.split(/-(latin|vietnamese)-/)[0]));
    expect(shipped.sort()).toEqual(
      [...[...families].map((family) => `licences/LICENSE-${family}.txt`), 'licences/NOTICE.txt'].sort(),
    );
    expect(emitFile.mock.calls.every(([file]) => file.source.length > 100)).toBe(true);
  });

  // Vite loads `vite.config.js` before `vite.config.ts`
  it('is part of both build configs', () => {
    for (const config of ['vite.config.js', 'vite.config.ts']) {
      expect(readFileSync(join(UI, config), 'utf8')).toMatch(/plugins: \[[^\]]*shipLicences\]/);
    }
  });
});
