import { useEffect, useRef, type RefObject } from 'react';

/**
 * Hears an event that starts inside `ref`, with no listener on the element: React's handlers
 * in there come first, and one that stops the event keeps it from here.
 * @param ref - The element whose events count.
 * @param type - The DOM event.
 * @param heard - Called with it; may change from render to render.
 * @param orPage - Also count one that starts on the page itself, where no element has the focus.
 */
export function useHeard<K extends 'keydown' | 'focusout'>(
  ref: RefObject<HTMLElement>,
  type: K,
  heard: (e: DocumentEventMap[K]) => void,
  orPage = false,
): void {
  const latest = useRef(heard);
  latest.current = heard;
  useEffect(() => {
    const listen = (e: DocumentEventMap[K]) => {
      const from = e.target as Node;
      if (ref.current?.contains(from) || (orPage && from === document.body)) latest.current(e);
    };
    document.addEventListener(type, listen);
    return () => document.removeEventListener(type, listen);
  }, [ref, type, orPage]);
}
