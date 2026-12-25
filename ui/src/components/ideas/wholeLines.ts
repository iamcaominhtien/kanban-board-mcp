import { useCallback, useEffect, useRef } from 'react';

/** How much of the bottom of a box to leave out so that it does not end through the middle of a line of text. */
export function partOfALine(lines: { top: number; bottom: number }[], boxBottom: number): number {
  const through = lines.filter((l) => l.top < boxBottom - 1 && l.bottom > boxBottom + 1);
  return through.length ? Math.ceil(boxBottom - Math.min(...through.map((l) => l.top))) : 0;
}

/** The boxes of the lines of text inside `el`, as the window shows them. */
function textLines(el: HTMLElement): { top: number; bottom: number }[] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const out: { top: number; bottom: number }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    // jsdom has no layout, and no rects on a range
    for (const r of range.getClientRects?.() ?? []) out.push({ top: r.top, bottom: r.bottom });
  }
  return out;
}

/**
 * A scrolling box that shows whole lines only: the line its end runs through is clipped away until it is scrolled to.
 *
 * @returns The ref to give the box.
 */
export function useWholeLines() {
  const stop = useRef<(() => void) | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    stop.current?.();
    stop.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const cut = partOfALine(textLines(el), el.getBoundingClientRect().bottom);
      el.style.clipPath = cut ? `inset(0 0 ${cut}px 0)` : '';
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    // the text, its pictures and drawings arrive later
    const changes = new MutationObserver(measure);
    changes.observe(el, { childList: true, subtree: true, characterData: true });
    el.addEventListener('scroll', measure, { passive: true });
    measure();
    stop.current = () => {
      sizes.disconnect();
      changes.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, []);
  useEffect(() => () => stop.current?.(), []);
  return ref;
}
