// @vitest-environment jsdom
/** A line over a table rule that is no header of it keeps its words: none read one letter per line. */
import { Marked, Tokenizer } from 'marked';
import { describe, expect, it, vi } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';
import { tableHeadFirst } from './htmlComments';

const again = (md: string) => docToMarkdown(markdownToDoc(md, seqIds()));

describe('a table rule under a line that is no header', () => {
  it.each([
    'Totals | a | b |\n| - | - |',
    'intro\nTotals | a | b |\n| - | - |\n| 1 | 2 |',
    'Totals | and | more | words\n| - |',
    '> Totals | a | b |\n> | - | - |',
    'Totals | alpha | beta |\n:-- | --:',
    'Totals | `a|b` | c |\n| - |',
    'Totals | a | b |\r\n| - | - |',
    '🙂 Totals | a | b |\n| - | - |',
    'Totals | $$xy$$ | `cd|ef` |\n| - |\n\nafter words',
    'intro\n$$xy$$ | `cd|ef` |\n| - |',
    '$$xy$$ | `cd|ef` | gh |\n| - |',
    'AA | Qty | Cost |\n| - | - |\n| 11 | 22 | 33 |',
  ])('keeps every word of %j whole', (md) => {
    const out = again(md);
    for (const word of md.match(/[\p{L}\p{N}]{2,}|🙂/gu)!) expect(out).toContain(word);
    expect(again(out)).toBe(out);
  });

  it.each([
    'A | Qty | Cost |\n| - | - |\n| 1 | 2 | 3 |',
    'a|b|c\n-|-\nd|e|f',
    '税 | b | c |\n| - | - |\n| 1 | 2 | 3 |',
    'intro\n\n1 | 2 | 3 |\n| - | - |',
  ])('cuts no one-character cell off %j', (md) => {
    const out = again(md);
    for (const sign of md.match(/[\p{L}\p{N}]/gu)!) expect(out).toContain(sign);
    expect(markdownToDoc(md, seqIds()).content!.map((n) => n.type)).not.toContain('table');
    expect(again(out)).toBe(out);
  });

  it.each(['x| a | b |\n|---|---|', 'Totals | a |\n| - | - |', 'text\n| a | b |\n| - | - |'])(
    'still reads the table in %j',
    (md) => {
      expect(markdownToDoc(md, seqIds()).content!.map((n) => n.type)).toContain('table');
    },
  );
});

describe('a long run of broken table lines', () => {
  it('is read in seconds when the lines hold code spans', () => {
    // 20 KB of this took 14 s: every paragraph read all that followed it again
    const md = 'Totals | `a|b` | c |\n| - |\n'.repeat(800);
    const at = performance.now();
    markdownToDoc(md, seqIds());
    expect(performance.now() - at).toBeLessThan(6000);
  }, 60_000);

  it('asks for a table with the header and its rule alone when they make none', () => {
    const asked = vi.spyOn(Tokenizer.prototype, 'table');
    // three rules under two cells: no table, whatever follows
    new Marked(tableHeadFirst).lexer('a|b\n-|-|-\n'.repeat(20));
    const lines = asked.mock.calls.map(([src]) => src.split('\n').filter(Boolean).length);
    asked.mockRestore();
    expect(lines.length).toBeGreaterThan(0);
    expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  });
});
