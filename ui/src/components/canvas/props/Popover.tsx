import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import styles from './Props.module.css';

/** A card beside the field it belongs to. Escape or a press outside closes it. */
export function Popover({
  from,
  label,
  onClose,
  children,
  testId,
}: {
  from: RefObject<HTMLElement | null>;
  label: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const el = ref.current;
    const field = from.current;
    const root = field?.closest('[data-look]');
    if (!el || !field || !root) return;
    const place = () => {
      const [box, f] = [root.getBoundingClientRect(), field.getBoundingClientRect()];
      const panel = field.closest('[data-right]')?.getBoundingClientRect() ?? f;
      // on the plane beside the panel; where there is no room, over the panel under its field
      const beside = panel.left - 8 - el.offsetWidth;
      const left = beside >= box.left + 8 ? beside : box.right - 8 - el.offsetWidth;
      const top = beside >= box.left + 8 ? f.top : f.bottom + 4;
      el.style.left = `${left}px`;
      el.style.top = `${Math.max(box.top + 8, Math.min(top, box.bottom - 8 - el.offsetHeight))}px`;
    };
    place();
    const seen = new ResizeObserver(place);
    seen.observe(el);
    window.addEventListener('resize', place);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [from]);
  useEffect(() => {
    const field = from.current;
    const el = ref.current;
    el?.querySelector<HTMLElement>('[data-first], input, button')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const t = e.target as Element;
      if (el?.contains(t) || field?.contains(t) || t.closest('[role="dialog"][aria-modal]')) return;
      close.current();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      if (el?.contains(document.activeElement) || document.activeElement === document.body)
        field?.focus({ preventScroll: true });
    };
  }, [from]);
  const root = from.current?.closest('[data-look]') ?? document.body;
  return createPortal(
    <div
      ref={ref}
      className={styles.pop}
      role="dialog"
      aria-label={label}
      data-ui
      data-right
      data-pop
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
        // its keys are its own: none of them is a shortcut of the editor
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') e.stopPropagation();
        if (e.key !== 'Tab') return;
        const stops = Array.from(ref.current?.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]') ?? []);
        const at = stops.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      }}
      data-testid={testId}
    >
      {children}
    </div>,
    root,
  );
}
