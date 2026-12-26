import { describe, expect, it } from 'vitest';
import { bracketed, keepWords } from './brackets';

const address = /\([^)]*\)/y;
const link = { open: '[', lead: '!', tail: address, oneLine: true };

describe('keepWords', () => {
  it.each([
    'see [a](1) and ![b](2)',
    'a [b [c](1) d',
    'a [open and [closed](1)',
    '[x] no tail, [y](1)',
    '!![z](1)',
    '[]()',
    'left [open',
  ])('reads %j as the expression it stands for', (text) => {
    expect(keepWords(text, { open: '[', lead: '!', tail: address })).toBe(
      text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'),
    );
  });
});

describe('bracketed', () => {
  it('takes no words over a line break, and finds the bracket that opens after it', () => {
    expect(bracketed('[a\n[b](1)', link).map((m) => [m.start, m.words])).toEqual([[3, 'b']]);
    expect(bracketed('[a\nb](1)', link)).toEqual([]);
  });

  it('takes a double bracket', () => {
    const found = bracketed('x [[Page one]] y [[ [z]] [w]', { open: '[[', tail: /\]/y });
    expect(found.map((m) => m.words)).toEqual(['Page one', ' [z']);
  });

  it('reads a long run of open brackets once', () => {
    const text = '['.repeat(200_000);
    expect(keepWords(text, link)).toBe(text);
  });
});
