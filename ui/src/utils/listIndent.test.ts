// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { indentListItem } from './listIndent';
import { htmlToMarkdown } from './markdownWysiwyg';

const editor = (html: string) => {
  document.body.innerHTML = `<div>${html}</div>`;
  return document.body.firstElementChild as HTMLElement;
};
const item = (root: HTMLElement, words: string) =>
  Array.from(root.querySelectorAll('li')).find((li) => li.firstChild?.textContent === words)!;

describe('indentListItem', () => {
  it('nests an item under the one above, and takes it out again, with every item saved', () => {
    const root = editor('<ul><li>one</li><li>two</li><li>three</li></ul>');
    expect(indentListItem(item(root, 'two'), false)).toBe(true);
    expect(indentListItem(item(root, 'three'), false)).toBe(true);
    expect(htmlToMarkdown(root)).toBe('- one\n  - two\n  - three');
    expect(indentListItem(item(root, 'two'), true)).toBe(true);
    expect(htmlToMarkdown(root)).toBe('- one\n- two\n  - three');
  });

  it('keeps the focus on the first item, and lets Shift+Tab leave the outermost list', () => {
    const root = editor('<ul><li>one</li><li>two</li></ul>');
    expect(indentListItem(item(root, 'one'), false)).toBe(true);
    expect(indentListItem(item(root, 'two'), true)).toBe(false);
    expect(htmlToMarkdown(root)).toBe('- one\n- two');
  });
});
