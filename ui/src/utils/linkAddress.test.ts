import { describe, expect, it } from 'vitest';
import { markdownAddress } from './linkAddress';

describe('a link address in Markdown', () => {
  it('keeps paired parentheses', () => {
    expect(markdownAddress('https://x.example/a_(b)')).toBe('https://x.example/a_(b)');
  });
  it.each([
    ['https://x.example/a)b', 'https://x.example/a%29b'],
    ['https://x.example/a(b', 'https://x.example/a%28b'],
    ['https://x.example/((a))', 'https://x.example/%28%28a%29%29'],
  ])('encodes %s', (from, to) => expect(markdownAddress(from)).toBe(to));
});
