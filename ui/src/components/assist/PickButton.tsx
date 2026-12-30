import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LineIcon } from '../ui/LineIcon';

export interface Option {
  id: string;
  text: string;
}

/** A button that opens a menu: ↑ and ↓ move in it, Enter chooses, Esc closes it, and so does leaving it. */
export function PickButton({
  name,
  label,
  className,
  options,
  current,
  onChoose,
  children,
}: {
  /** The menu's name. */
  name: string;
  /** What the button is called. */
  label: string;
  className: string;
  options: Option[];
  /** The id of the option in force; without it the options are actions. */
  current?: string;
  onChoose: (id: string) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) menu.current?.querySelector('button')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      // the menu closes first; what it is in stays
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(menu.current?.querySelectorAll('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <span
      className="bh-pick"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onKeyDown={onKeyDown}
        // Safari does not focus a button it is clicked on, and the menu closes when the focus leaves
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
      >
        {children}
      </button>
      {open && (
        <div ref={menu} className="bh-menu" role="menu" aria-label={name} tabIndex={-1} onKeyDown={onKeyDown}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role={current === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={current === undefined ? undefined : o.id === current}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                close();
                onChoose(o.id);
              }}
            >
              {o.text}
              {o.id === current && <LineIcon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
