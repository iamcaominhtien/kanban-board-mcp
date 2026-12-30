/** The list button of the days a project keeps its texts. It opens upwards: it stands low on the page. */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../notifications/notificationUi';

interface Props {
  /** The days shown on the button; 0 is "Keep everything". */
  value: number;
  options: number[];
  /** Why the button does nothing, or nothing. */
  off: string;
  onPick: (days: number) => void;
}

/** "90 days", or "Keep everything" for 0. */
export const daysText = (days: number) => (days === 0 ? 'Keep everything' : `${days} days`);

/** The list button and its choices. */
export function DaysList({ value, options, off, onPick }: Readonly<Props>) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus();
    const beside = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', beside);
    return () => document.removeEventListener('mousedown', beside);
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const move = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      // the list is closed, not what it stands in
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const now = all.indexOf(document.activeElement as HTMLElement);
    all[(now + step + all.length) % all.length]?.focus();
  };
  return (
    <span className="lg-pick" ref={box}>
      <button
        type="button"
        ref={button}
        className="lg-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`How long texts are kept: ${daysText(value)}`}
        aria-disabled={!!off}
        title={off || undefined}
        onClick={() => !off && setOpen(!open)}
      >
        {daysText(value)}
        <Icon name="down" size={14} />
      </button>
      {open ? (
        <div className="lg-menu" role="menu" tabIndex={-1} onKeyDown={move}>
          {options.map((days) => (
            <button
              key={days}
              type="button"
              role="menuitemradio"
              aria-checked={days === value}
              onClick={() => {
                close();
                onPick(days);
              }}
            >
              {daysText(days)}
              {days === value ? <span aria-hidden="true">✓</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
