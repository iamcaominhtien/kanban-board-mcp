// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { docToKept, keptSchema, keptToDoc } from './kept';

const again = (md: string) => docToKept(keptSchema().nodeFromJSON(keptToDoc(md)));

describe("a comment over two lines of a task on an idea's page", () => {
  it.each([
    ['indented', '- [ ] a <!-- one\n  two --> b', '- [ ] a <!-- one\n  two --> b'],
    ['at the margin', '- [x] a <!-- one\ntwo --> b\n- [ ] next', '- [x] a <!-- one\n  two --> b\n- [ ] next'],
    ['in a quote', '> - [ ] a <!-- one\n>   two --> b', '> - [ ] a <!-- one\n>   two --> b'],
    ['over three lines', '- [ ] <!-- one\n  two\n  three -->', '- [ ] <!-- one\n  two\n  three -->'],
  ])('stays a comment: %s', (_name, md, out) => {
    expect(again(md)).toBe(out);
    expect(again(again(md))).toBe(out);
  });

  it('stays words when a blank line ends the task before it closes', () => {
    expect(again('- [ ] a <!-- one\n\n  two --> b')).toContain('&lt;!-- one');
  });

  it('leaves a task written in a code block as it is', () => {
    const md = '```\n- [ ] a <!-- one\n  two -->\n```';
    expect(again(md)).toBe(md);
  });
});
