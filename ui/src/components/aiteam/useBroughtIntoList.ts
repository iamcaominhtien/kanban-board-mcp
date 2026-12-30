import { useEffect, type RefObject } from 'react';

/**
 * Scrolls the list that holds the card, and nothing around it: `scrollIntoView` would also move the page, and put the
 * heading and the tabs under the top bar.
 */
function bringIntoList(card: HTMLElement) {
  let list = card.parentElement;
  while (list && !/auto|scroll/.test(getComputedStyle(list).overflowY)) list = list.parentElement;
  if (!list) return;
  const [at, frame] = [card.getBoundingClientRect(), list.getBoundingClientRect()];
  if (at.top < frame.top || at.bottom > frame.bottom) list.scrollTop += at.top - frame.top - 8;
}

/**
 * What opens in the list of the log may lie far down it: it is brought into view when it appears, and one already in
 * view does not move.
 */
export function useBroughtIntoList(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (ref.current) bringIntoList(ref.current);
  }, [ref]);
}
