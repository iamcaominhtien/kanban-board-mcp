import { useEffect, useRef } from 'react';

/**
 * A button that goes away with the focus on it leaves a keyboard user on nothing. Call the answer of this hook while
 * the button still has the focus: once the widget draws one of `selectors` again, the first of them found gets it.
 */
export function useFocusBack(...selectors: string[]): () => void {
  const widget = useRef<Element | null>(null);
  useEffect(() => {
    const target = selectors.map((s) => widget.current?.querySelector<HTMLElement>(s)).find(Boolean);
    if (!target) return;
    // never from where the person has taken the focus since
    const at = document.activeElement;
    if (!at || at === document.body || widget.current?.contains(at)) target.focus();
    widget.current = null;
  });
  return useRef(() => {
    widget.current = document.activeElement?.closest('section') ?? null;
  }).current;
}
