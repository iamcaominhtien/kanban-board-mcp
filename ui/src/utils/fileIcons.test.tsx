import { describe, expect, it } from 'vitest';
import { getFileExtension } from './fileIcons';

describe('getFileExtension', () => {
  it('reads the whole name of a file, and leaves out the query of an address', () => {
    expect(
      ['a&b?.md', 'spec (v2) #1 100%.md', '/uploads/a.png?v=2', 'https://x.example/a.pdf#page=2'].map(getFileExtension),
    ).toEqual(['md', 'md', 'png', 'pdf']);
  });
});
