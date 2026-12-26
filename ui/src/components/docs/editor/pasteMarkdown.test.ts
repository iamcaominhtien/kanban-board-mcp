// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { docToMarkdown } from '../../../richdoc';
import { markdownToPaste, pastedBlocks } from './pasteMarkdown';

describe('markdownToPaste', () => {
  it('takes Markdown with block syntax from a plain-text source', () => {
    expect(markdownToPaste('## Title\n\n- one\n- two', '')).toBe('## Title\n\n- one\n- two');
    expect(markdownToPaste('| a | b |\n|---|---|\n| 1 | 2 |', '')).not.toBeNull();
    expect(markdownToPaste('```sh\nls\n```', '')).not.toBeNull();
    expect(markdownToPaste('Steps:\r\n1. one\r\n2. two', '')).toBe('Steps:\n1. one\n2. two');
  });

  it('leaves one line, prose and rich HTML to the browser', () => {
    expect(markdownToPaste('## Title', '')).toBeNull();
    expect(markdownToPaste('just words\nmore words', '')).toBeNull();
    expect(markdownToPaste('## Title\n\n- one', '<h2>Title</h2><ul><li>one</li></ul>')).toBeNull();
  });

  it('treats a code editor’s styled copy as plain text', () => {
    expect(
      markdownToPaste('## Title\n- one', '<div style="color:#000"><span>## Title</span><br><span>- one</span></div>'),
    ).not.toBeNull();
  });
});

describe('pastedBlocks', () => {
  const read = (md: string) => docToMarkdown({ type: 'doc', content: pastedBlocks(md) }).trimEnd();

  it('keeps code inside its bullet', () => {
    expect(read('- \n  ```\n  code\n  ```')).toBe('-\n  ```\n  code\n  ```');
  });

  it('keeps a comment beside words', () => {
    expect(read('text <!-- c -->\n- x')).toBe('text <!-- c -->\n\n- x');
  });

  it('adds no empty line after the pasted blocks', () => {
    expect(pastedBlocks('- a\n- b').map((block) => block.type)).toEqual(['bulletList']);
    expect(pastedBlocks('```\nx\n```\n').map((block) => block.type)).toEqual(['codeBlock']);
  });

  it('keeps a line to type on after a rule', () => {
    expect(pastedBlocks('---\n\n').map((block) => block.type)).toEqual(['horizontalRule', 'paragraph']);
  });
});
