import { useEffect, useRef, useState, type RefObject } from 'react';
import { composing } from './names';
import { menuOpener } from './PopMenu';

const REACH = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]';

/**
 * The keys of a dialog are its own: Escape closes it, Tab stays inside, and nothing behind it hears a key. The focus goes
 * back to what had it when the dialog closes.
 */
export function useDialogKeys(ref: RefObject<HTMLElement | null>, onDismiss: () => void) {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  // read while drawing: by the time an effect runs, a field of the dialog has the focus
  const [before] = useState(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.closest('[role="menu"]') ? menuOpener() : el;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (composing(e)) return e.stopPropagation(); // the word being built takes Enter and Escape
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss.current();
      } else if (e.key === 'Tab') {
        const stops = Array.from(ref.current?.querySelectorAll<HTMLElement>(REACH) ?? []);
        if (!stops.length) return;
        const at = stops.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
      }
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      // what had the focus may be gone (a menu that closed): the canvas takes it then
      const there = before && before !== document.body && before.isConnected;
      (there ? before : document.querySelector<HTMLElement>('[data-testid="canvas-plane"]'))?.focus?.();
    };
  }, [ref, before]);
}
