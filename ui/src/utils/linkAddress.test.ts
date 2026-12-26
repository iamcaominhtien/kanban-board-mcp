import { describe, expect, it } from 'vitest';
import { markdownAddress, markdownDestination } from './linkAddress';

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

describe('an address holding a space', () => {
  it.each([
    ['a b.md', '<a b.md>'],
    ['/uploads/a (1).png', '</uploads/a (1).png>'],
    [' a\tb ', '<a\tb>'],
  ])('is written between angle brackets: %j', (from, to) => expect(markdownDestination(from)).toBe(to));
  // no space, or a form the brackets cannot hold: written as it is
  it.each(['https://x.example/a', ' https://x.example/a ', 'a b<c', 'a b>c', 'a\nb c', 'a b\\'])(
    'leaves %j as it is',
    (href) => expect(markdownDestination(href)).toBe(href),
  );
});
