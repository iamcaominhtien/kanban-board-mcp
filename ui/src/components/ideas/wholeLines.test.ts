import { describe, expect, it } from 'vitest';
import { partOfALine } from './wholeLines';

describe('a box of whole lines', () => {
  const lines = [
    { top: 0, bottom: 20 },
    { top: 20, bottom: 40 },
    { top: 40, bottom: 60 },
  ];
  it('leaves out the line its end runs through', () => {
    expect(partOfALine(lines, 50)).toBe(10);
    expect(partOfALine(lines, 21.5)).toBe(2);
  });
  it('leaves nothing out between lines or past the last', () => {
    expect(partOfALine(lines, 40)).toBe(0);
    expect(partOfALine(lines, 200)).toBe(0);
  });
});
