import { useEffect, type RefObject } from 'react';

/**
 * Makes a box a tab stop while its words overflow it, so the keyboard can scroll it. Chrome and Firefox do this by
 * themselves; Safari does not.
 * @param ref - The box that scrolls.
 */
export function useScrollStop(ref: RefObject<HTMLElement | null>): void {
  // every render: new words change what overflows without changing the size of the box
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mark = () => {
      if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) el.tabIndex = 0;
      else el.removeAttribute('tabindex');
    };
    mark();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(mark);
    watch.observe(el);
    return () => watch.disconnect();
  });
}
