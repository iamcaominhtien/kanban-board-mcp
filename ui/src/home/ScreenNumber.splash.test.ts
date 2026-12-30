import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the styles of index.html', () => {
  it('draw no splash over a screen that shows its number', () => {
    // read, not imported with `?raw`: `vitest --changed` follows such an import without its `?raw` and cannot parse HTML
    expect(readFileSync('index.html', 'utf8')).toMatch(/html\[data-splash='none'\] \.kb-splash \{\s*display: none;/);
  });
});
