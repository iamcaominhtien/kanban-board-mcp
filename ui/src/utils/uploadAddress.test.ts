// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { resolveOrigin } from '../api/resolveOrigin';
import { markdownToHtml, htmlToMarkdown } from './markdownWysiwyg';
import { uploadSrc } from './uploadAddress';

describe('an upload stored with an older port', () => {
  const old = 'http://127.0.0.1:49152/uploads/shot-0123456789ab.png';

  it('loads from this board and is saved as it was written', () => {
    expect(uploadSrc(old)).toBe(`${resolveOrigin()}/uploads/shot-0123456789ab.png`);
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(`![old](${old})`);
    expect(root.querySelector('img')?.getAttribute('src')).toBe(uploadSrc(old));
    expect(htmlToMarkdown(root)).toBe(`![old](${old})`);
  });

  it('leaves other addresses alone', () => {
    for (const other of ['https://other.example/uploads/x-0123456789ab.png', 'http://localhost:3000/uploads/x.png']) {
      expect(uploadSrc(other)).toBe(other);
    }
  });
});
