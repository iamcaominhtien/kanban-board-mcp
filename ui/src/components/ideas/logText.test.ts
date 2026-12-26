import { describe, expect, it } from 'vitest';
import { plainText } from './logText';

describe('plainText', () => {
  it('keeps only the words of a link, also when its address has brackets', () => {
    expect(plainText('see [this](javascript:alert(1)) and ![that](/a_(b).png)')).toBe('see this and that');
  });
});

describe('the one line of a text that starts with a comment', () => {
  it('is its words', () => {
    expect(plainText('<!-- x --> visible words here')).toBe('visible words here');
    expect(plainText('<!-- x\ny -->\nvisible words here')).toBe('visible words here');
    expect(plainText('see `<!-- x -->`')).toBe('see <!-- x -->');
    expect(plainText('a <!-- left open')).toBe('a <!-- left open');
  });
});
