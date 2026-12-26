// @vitest-environment jsdom
/** A line over a table rule that is no header of it keeps its words: none read one letter per line. */
import { describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';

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
  ])('keeps every word of %j whole', (md) => {
    const out = again(md);
    for (const word of md.match(/[\p{L}\p{N}]{2,}|🙂/gu)!) expect(out).toContain(word);
    expect(again(out)).toBe(out);
  });

  it.each(['x| a | b |\n|---|---|', 'Totals | a |\n| - | - |', 'text\n| a | b |\n| - | - |'])(
    'still reads the table in %j',
    (md) => {
      expect(markdownToDoc(md, seqIds()).content!.map((n) => n.type)).toContain('table');
    },
  );
});
