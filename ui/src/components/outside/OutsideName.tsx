import { useEffect, useId, useRef, useState } from 'react';
import { LineIcon } from '../ui/LineIcon';
import css from './outside.module.css';
import { splitLabel } from './words';

/** How long the pointer rests on a name before its small window shows. */
const REST_MS = 400;
/** The height the small window needs below the name. */
const ROOM_PX = 120;

/** The terminal glyph in grey, with the AI mark: not a person's letters and not a team's star. */
export function OutsideAvatar({ size = 30 }: { size?: 24 | 30 }) {
  return (
    <span
      className={size === 24 ? [css.avatar, css.small].join(' ') : css.avatar}
      data-testid="outside-avatar"
      aria-hidden="true"
    >
      <LineIcon name="terminal" size={size === 24 ? 13 : 16} strokeWidth={2.2} />
      <b>
        <LineIcon name="asterisk" size={6} strokeWidth={2.2} />
      </b>
    </span>
  );
}

/** The mark "AI" beside the name of an AI from outside. */
export function OutsideBadge() {
  return <span className={css.badge}>AI</span>;
}

/** The name of an AI from outside. Resting the pointer on it, or reaching it with Tab, says what it is. */
export function OutsideName({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const rest = useRef<number | undefined>(undefined);
  const holder = useRef<HTMLSpanElement>(null);
  // near the bottom of the screen the small window stands above the name
  const [above, setAbove] = useState(false);
  const tip = useId();
  const [text, number] = splitLabel(label);
  const close = () => {
    window.clearTimeout(rest.current);
    setOpen(false);
  };
  const show = () => {
    const bottom = holder.current?.getBoundingClientRect().bottom ?? 0;
    setAbove(window.innerHeight - bottom < ROOM_PX);
    setOpen(true);
  };
  useEffect(() => () => window.clearTimeout(rest.current), []);
  useEffect(() => {
    if (!open) return;
    // the window closes, and nothing behind it does
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [open]);
  return (
    <span className={css.holder} ref={holder}>
      <button
        type="button"
        className={css.name}
        aria-describedby={open ? tip : undefined}
        data-testid="outside-name"
        onPointerEnter={() => {
          rest.current = window.setTimeout(show, REST_MS);
        }}
        onPointerLeave={close}
        onFocus={show}
        onBlur={close}
      >
        <span className={css.nameText}>{text}</span>
        {number && <span className={css.nameNumber}>{number}</span>}
      </button>
      {open && (
        <span role="tooltip" id={tip} className={above ? [css.pop, css.above].join(' ') : css.pop}>
          <span className={css.popName}>{label}</span>
          <span>An AI from outside, over MCP</span>
          <span className={css.muted}>The board did not start it, so it has no run.</span>
        </span>
      )}
    </span>
  );
}
