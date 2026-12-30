import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// read, not imported: `vitest run --changed` (CI on a pull request) cannot parse an HTML import
describe('the styles of index.html', () => {
  it('hide the splash of the app where the page asks for none', () => {
    const index = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    expect(index).toMatch(/html\[data-splash='none'\] \.kb-splash \{\s*display: none;/);
  });
});
