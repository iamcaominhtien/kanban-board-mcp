/** What is taken off the screen fades: a menu that closes, a line that goes. */
import { useLayoutEffect, type RefObject } from 'react';
import { leave } from './moves';
import { MOVE } from './motion';

/**
 * Leaves a fading copy behind when the element of `ref` goes. Nothing is left while Home stands still.
 * @param ref - The element, a child of what stays.
 */
export function useLeave(ref: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      const parent = el?.parentElement;
      if (!el || !parent?.closest('.desk.is-live')) return;
      // the copy stands where the element stood, and pushes nothing that comes in its place
      const place =
        getComputedStyle(el).position === 'absolute'
          ? null
          : { position: 'absolute', left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, margin: '0' };
      // after React has taken the element off: an effect that only runs again leaves it where it is
      queueMicrotask(() => {
        if (el.isConnected || !parent.isConnected) return;
        if (place) Object.assign(el.style, place);
        leave(parent, el, { ms: MOVE.fadeIn.ms, easing: MOVE.fadeOut.easing });
      });
    };
  }, [ref]);
}
