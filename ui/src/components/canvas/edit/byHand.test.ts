// @vitest-environment jsdom
/** Words and rules behind moving, lining up and deleting by hand. */
import { describe, expect, it } from 'vitest';
import { stacks } from './arrange';
import { noDropWords, withEmptied } from './drop';

const el = (html: string, query: string) =>
  new DOMParser().parseFromString(html, 'text/html').querySelector<HTMLElement>(query)!;

describe('noDropWords', () => {
  it('says why the part cannot go there', () => {
    expect(noDropWords(el('<p>a</p>', 'p'), true)).toBe('Cannot drop here: outside the frame');
    expect(noDropWords(el('<ul><li>a</li></ul>', 'li'), false)).toBe('Cannot drop here: a list item stays in a list');
    expect(noDropWords(el('<table><tr><td>a</td></tr></table>', 'td'), false)).toBe(
      'Cannot drop here: it stays in its table',
    );
    expect(noDropWords(el('<p>a</p>', 'p'), false)).toBe('Cannot drop here: nothing there can hold it');
  });
});

const TABLE =
  '<table><thead data-kb-id="1"><tr id="head" data-kb-id="2"><th>Name</th></tr></thead>' +
  '<tbody data-kb-id="3"><tr id="one" data-kb-id="4"><td>An</td></tr><tr id="two" data-kb-id="5"><td>Bo</td></tr></tbody></table>';

describe('withEmptied', () => {
  it('takes the head of a table with its only row', () => {
    const head = el(TABLE, '#head');
    expect(withEmptied([head])).toEqual([head.parentElement]);
  });

  it('keeps a section that still has rows, and takes it when all of them go', () => {
    const one = el(TABLE, '#one');
    const two = one.nextElementSibling as HTMLElement;
    expect(withEmptied([one])).toEqual([one]);
    expect(withEmptied([one, two])).toEqual([one.parentElement]);
  });

  it('leaves a section that is not written in the page', () => {
    const row = el('<table><tbody><tr data-kb-id="2"><td>a</td></tr></tbody></table>', 'tr');
    expect(withEmptied([row])).toEqual([row]);
  });
});

const box = (x: number, y: number) => ({ x, y, width: 100, height: 40 });

describe('stacks', () => {
  it('sees parts of a row laid over each other by lining up their left edges', () => {
    const row = [box(0, 0), box(120, 0)];
    expect(
      stacks(row, [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ]),
    ).toBe(true);
  });

  it('lets parts of a column line up', () => {
    const column = [box(0, 0), box(20, 60)];
    expect(
      stacks(column, [
        { x: 0, y: 0 },
        { x: 0, y: 60 },
      ]),
    ).toBe(false);
  });

  it('does not count parts that lay over each other already', () => {
    const stacked = [box(0, 0), box(10, 10)];
    expect(
      stacks(stacked, [
        { x: 0, y: 0 },
        { x: 0, y: 10 },
      ]),
    ).toBe(false);
  });
});
