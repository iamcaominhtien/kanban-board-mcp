// @vitest-environment jsdom
import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { docToMarkdown } from './index';

/** A comment typed over in the editor comes back with a hard break where its new line was. */
const split = (second: string): JSONContent => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'alpha <!-- one' }, { type: 'hardBreak' }, { type: 'text', text: second }],
    },
  ],
});

describe('a comment split by a hard break', () => {
  it('stays a comment', () => {
    expect(docToMarkdown(split('two --> beta')).trim()).toBe('alpha <!-- one\ntwo --> beta');
  });

  it('is left as written when a later line would start a list', () => {
    expect(docToMarkdown(split('- two --> beta'))).toContain('&lt;!--');
  });
});
