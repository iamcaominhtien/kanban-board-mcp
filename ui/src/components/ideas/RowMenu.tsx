import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LineIcon } from '../ui/LineIcon';

/** One entry of a row's menu. */
export interface RowMenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

/**
 * The "…" button of a table row with its menu. Enter, Space or the arrow keys open it; arrows, Home and End move; Esc
 * closes and gives the focus back.
 * @param props.label - Accessible name of the button.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [place, setPlace] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = place !== null;

  const close = (focus = true) => {
    setPlace(null);
    if (focus) button.current?.focus();
  };

  function show() {
    const r = button.current!.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    const tall = items.length * 34 + 16;
    setPlace(
      r.bottom + tall > window.innerHeight
        ? { right, bottom: window.innerHeight - r.top + 4 }
        : { right, top: r.bottom + 4 },
    );
  }

  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setPlace(null);
    };
    document.addEventListener('mousedown', away);
    // the menu does not follow its row
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    const all = [...menu.current!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      all[(to + all.length) % all.length].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close();
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`is-row-menu${open ? ' is-row-menu-open' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            show();
          }
        }}
      >
        <LineIcon name="more" size={15} />
      </button>
      {open &&
        createPortal(
          <div ref={menu} id={id} role="menu" aria-label={label} className="is-switch-menu is-row-pop" style={place}>
            {items.map((i) => (
              <button
                key={i.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                // on the items, which hold the keyboard while the menu is open
                onKeyDown={onKeyDown}
                className={`is-switch-item${i.danger ? ' is-danger' : ''}`}
                onClick={() => {
                  close();
                  i.onSelect();
                }}
              >
                {i.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
