// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it, vi } from 'vitest';
import { startImageUpload } from './imageUpload';

describe('the name of an uploaded picture (gh-390, K15)', () => {
  it('holds no bracket or backslash, which a picture in Markdown cannot carry', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const editor = new Editor({ extensions: [StarterKit, Image], content: '<p></p>' });
    const file = new File([new Uint8Array(2)], 'shot [1]\\a.png', { type: 'image/png' });
    startImageUpload(editor, file, { limitMb: 0, keepExtension: true });
    let found = '';
    editor.state.doc.descendants((n) => {
      if (n.type.name === 'image') found = n.attrs.alt as string;
    });
    editor.destroy();
    expect(found).not.toMatch(/[[\]\\]/);
    expect(found).toContain('shot');
    expect(found).toContain('.png');
  });

  it('keeps its extension where asked to, and leaves it off elsewhere', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const alt = (keepExtension: boolean) => {
      const editor = new Editor({ extensions: [StarterKit, Image], content: '<p></p>' });
      // too large for the limit, so nothing is sent
      const file = new File([new Uint8Array(2)], 'ảnh chụp 設計.png', { type: 'image/png' });
      startImageUpload(editor, file, { limitMb: 0, keepExtension });
      let found = '';
      editor.state.doc.descendants((n) => {
        if (n.type.name === 'image') found = n.attrs.alt as string;
      });
      editor.destroy();
      return found;
    };
    expect(alt(true)).toBe('ảnh chụp 設計.png');
    expect(alt(false)).toBe('ảnh chụp 設計');
  });
});
