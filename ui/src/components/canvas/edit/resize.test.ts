// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sizeTo, startSize } from './resize';

/** jsdom has no layout: a part is as wide as its style comes out at. */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return parseFloat(getComputedStyle(this).width) || 0;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.head.innerHTML = document.body.innerHTML = '';
});

describe('sizeTo', () => {
  const part = (css: string) => {
    document.head.innerHTML = `<style>${css}</style>`;
    document.body.innerHTML = '<button id="b" style="color: red">Pick</button>';
    const el = document.getElementById('b')!;
    return { el, start: { ...startSize(el), width: 220, room: null, inline: false, borderBox: true } };
  };

  it('writes a plain size where nothing stands against it', () => {
    const { el, start } = part('#b { width: 220px }');
    expect(sizeTo(el, start, { width: 160 }).decls).toEqual({ width: '160px' });
    expect(el.offsetWidth).toBe(160);
  });

  it('wins over a rule of the page that is marked important, already while it is pulled', () => {
    const { el, start } = part('#b { width: 220px !important }');
    for (const width of [200, 160]) {
      expect(sizeTo(el, start, { width }).decls).toEqual({ width: `${width}px !important` });
      expect(el.offsetWidth).toBe(width);
    }
  });
});
