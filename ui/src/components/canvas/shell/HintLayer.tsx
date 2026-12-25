import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { sayKeys } from './sayKeys';
import styles from './Shell.module.css';

/** How long the pointer or the keyboard rests on a control before its hint shows. */
export const HINT_WAIT_MS = 500;

interface Shown {
  text: string;
  keys: string;
  target: HTMLElement;
}

/**
 * The names of the controls that are drawn as icons, and the full text of names that are cut. Any element inside `root`
 * with `data-hint` gets one: `data-hint-keys` adds its shortcut, `data-hint-side` says where it goes (`right` or `top`;
 * below by default), and `data-hint-cut` shows it only when the text of the element does not fit.
 */
export function HintLayer({ root }: { root: RefObject<HTMLElement | null> }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer: number | undefined;
    let over: HTMLElement | null = null;
    const leave = () => {
      window.clearTimeout(timer);
      over = null;
      setShown(null);
    };
    const enter = (e: Event) => {
      const t = (e.target as HTMLElement).closest?.<HTMLElement>('[data-hint]') ?? null;
      if (t === over) return;
      leave();
      if (!t) return;
      // a click with the mouse focuses too: only the keyboard's focus asks for a name
      if (e.type === 'focusin' && !(e.target as HTMLElement).matches(':focus-visible')) return;
      over = t;
      timer = window.setTimeout(() => {
        if (!t.isConnected) return;
        const cut = t.dataset.hintCut !== undefined ? (t.querySelector<HTMLElement>('[data-cut]') ?? t) : null;
        if (cut && cut.scrollWidth <= cut.clientWidth) return;
        setShown({ text: t.dataset.hint ?? '', keys: t.dataset.hintKeys ?? '', target: t });
      }, HINT_WAIT_MS);
    };
    el.addEventListener('pointerover', enter);
    el.addEventListener('focusin', enter);
    el.addEventListener('focusout', leave);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerdown', leave, true);
    el.addEventListener('keydown', leave, true);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener('pointerover', enter);
      el.removeEventListener('focusin', enter);
      el.removeEventListener('focusout', leave);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointerdown', leave, true);
      el.removeEventListener('keydown', leave, true);
    };
  }, [root]);

  useLayoutEffect(() => {
    const el = ref.current;
    const box = root.current?.getBoundingClientRect();
    if (!shown || !el || !box) return;
    const t = shown.target.getBoundingClientRect();
    const side = shown.target.dataset.hintSide;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = t.left + t.width / 2 - w / 2;
    let top = t.bottom + 6;
    if (side === 'right') {
      left = t.right + 8;
      // no room there: the other side, not over what it is about
      if (left + w > box.right - 4) left = t.left - w - 8;
      top = t.top + t.height / 2 - h / 2;
    } else if (side === 'top' || top + h > box.bottom - 4) top = t.top - h - 12;
    el.style.left = `${Math.max(4, Math.min(left - box.left, box.width - w - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(top - box.top, box.height - h - 4))}px`;
  }, [shown, root]);

  if (!shown) return null;
  return (
    <div ref={ref} className={styles.hint} role="tooltip" data-testid="canvas-hint">
      {shown.text}
      {shown.keys && <span className={styles.hintKey}>{sayKeys(shown.keys)}</span>}
    </div>
  );
}
