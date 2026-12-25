import { describe, expect, it } from 'vitest';
import { plainText } from './logText';

describe('plainText', () => {
  it('keeps only the words of a link, also when its address has brackets', () => {
    expect(plainText('see [this](javascript:alert(1)) and ![that](/a_(b).png)')).toBe('see this and that');
  });
});
