import { useEffect, type RefObject } from 'react';

/** Calls `onEscape` for an Escape pressed inside the element, before what lies around the element gets the key. */
export function useEscape(within: RefObject<HTMLElement | null>, onEscape: (e: KeyboardEvent) => void): void {
  useEffect(() => {
    const element = within.current;
    const pressed = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape(e);
    };
    element?.addEventListener('keydown', pressed);
    return () => element?.removeEventListener('keydown', pressed);
  }, [within, onEscape]);
}
