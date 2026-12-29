/** The small parts of the release screen (design/detail/parts.js): buttons, chips, lines and windows. */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../../../hooks/useDialogFocus';
import { useEscape } from '../questions/useEscape';
import { LineIcon, type LineIconName } from '../../ui/LineIcon';
import { useChanged } from '../code/checksMotion';
import type { Chip } from './releaseLogic';
import '../code/checks.css';
import './release.css';

/** The `ref` of what takes the focus when it comes on the page. */
export const focusNow = (el: HTMLElement | null) => el?.focus();

/** Whether the person has the focus in something they type in or choose from. */
export const isTyping = () =>
  document.activeElement?.closest('input, textarea, select, [contenteditable="true"]') != null;

/** Like `focusNow`, for what appears by itself: it takes the focus from nobody who is typing. */
const focusUnlessTyping = (el: HTMLElement | null) => {
  if (!isTyping()) el?.focus();
};

/** A button that is off keeps its words and its place in the order of Tab, and says why. */
export function Button({
  children,
  onClick,
  primary = false,
  small = false,
  icon,
  busy = false,
  why = null,
  focus = false,
  submit = false,
}: Readonly<{
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  small?: boolean;
  icon?: LineIconName;
  /** Its action is on the way: it does nothing meanwhile. */
  busy?: boolean;
  /** Why it is off; null when it can be used. */
  why?: string | null;
  /** Takes the focus when it appears. */
  focus?: boolean;
  submit?: boolean;
}>) {
  const classes = ['rl-btn', primary && 'rl-btn-primary', small && 'rl-btn-sm'].filter(Boolean).join(' ');
  return (
    <button
      type={submit ? 'submit' : 'button'}
      className={classes}
      ref={focus ? focusNow : undefined}
      aria-disabled={why ? true : undefined}
      aria-busy={busy || undefined}
      title={why ?? undefined}
      onClick={why || busy ? undefined : onClick}
    >
      {icon && <LineIcon name={icon} />}
      {busy && <span className="ck-spin" />}
      <span>{children}</span>
    </button>
  );
}

/** Words that lead somewhere. */
export function TextLink({
  children,
  onClick,
  focus = false,
  why = null,
}: Readonly<{ children: ReactNode; onClick: () => void; focus?: boolean; why?: string | null }>) {
  return (
    <button
      type="button"
      className="rl-link"
      ref={focus ? focusUnlessTyping : undefined}
      aria-disabled={why ? true : undefined}
      title={why ?? undefined}
      onClick={why ? undefined : onClick}
    >
      {children}
    </button>
  );
}

/** A state in a few words. A new `mark` comes to rest; what the page opened with is there at once. */
export function StateChip({ chip, mark }: Readonly<{ chip: Chip; mark: string }>) {
  const moved = useChanged(mark);
  return (
    <span key={mark} className={`rl-chip rl-chip-${chip.tone}${moved ? ' rl-chip-in' : ''}`}>
      {chip.icon && <LineIcon name={chip.icon} size={11} />}
      {chip.busy && <span className="ck-spin" />}
      <span>{chip.text}</span>
    </span>
  );
}

/** One line that says what happened. A failure is an alert; everything else is read out quietly. */
export function Note({
  tone = 'plain',
  icon,
  children,
  action,
}: Readonly<{ tone?: 'plain' | 'warn' | 'bad'; icon?: LineIconName; children: ReactNode; action?: ReactNode }>) {
  const body = (
    <>
      <LineIcon name={icon ?? (tone === 'plain' ? 'clock' : 'warning')} />
      <span className="rl-grow">{children}</span>
      {action}
    </>
  );
  const className = `rl-note rl-note-${tone}`;
  if (tone === 'bad')
    return (
      <div className={className} role="alert">
        {body}
      </div>
    );
  return <output className={className}>{body}</output>;
}

/** Whether things on this page may move. */
export const moves = () =>
  typeof document.getAnimations === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Lets an element fade away after it has left the page: a copy that takes no click and that nobody is told of. The
 * element itself is gone at once, so the focus is where it belongs without a wait.
 */
export function useFadeAway(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    const home = el?.parentElement;
    return () => {
      if (!el || !home || !moves()) return;
      const copy = el.cloneNode(true) as HTMLElement;
      for (const node of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
        node.removeAttribute('id');
        node.removeAttribute('role');
        node.removeAttribute('aria-modal');
        delete node.dataset.testid;
      }
      copy.setAttribute('aria-hidden', 'true');
      copy.setAttribute('inert', '');
      copy.classList.add('rl-gone');
      copy.addEventListener('animationend', (e) => e.target === copy && copy.remove());
      // where the element stood: it is still there while its part is being taken away
      if (el.parentNode === home) el.before(copy);
      else home.append(copy);
      // whatever happens to the animation, the copy does not stay
      window.setTimeout(() => copy.remove(), 400);
    };
    // once: the element is on the page as long as its part is
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** A window over the page. Esc closes it; the focus stays inside and goes back when it closes. */
export function Dialog({
  title,
  onClose,
  children,
  buttons,
  quick = false,
}: Readonly<{
  title: string;
  onClose: () => void;
  children: ReactNode;
  buttons: ReactNode;
  /** It closes in 120 ms, as the windows of the plan page are drawn, not in 180. */
  quick?: boolean;
}>) {
  const ref = useRef<HTMLDialogElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  useFadeAway(scrim);
  useDialogFocus(ref, undefined, undefined, true);
  // Esc is used here: the page under the window stays open
  useEscape(ref, (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClose();
  });
  return createPortal(
    <div className={quick ? 'rl rl-scrim rl-quick' : 'rl rl-scrim'} ref={scrim}>
      <button type="button" className="rl-beside" tabIndex={-1} aria-hidden="true" onClick={onClose} />
      <dialog open className="rl-dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <h2>{title}</h2>
        {children}
        <div className="rl-row-end">{buttons}</div>
      </dialog>
    </div>,
    document.body,
  );
}

export interface MenuItem {
  key: string;
  text: string;
  /** What it does, or why it is off. */
  small?: string;
  off?: boolean;
  onChoose: () => void;
}

/** The menu of a row. It opens upwards when there is no room below. */
export function Menu({ items, onClose }: Readonly<{ items: MenuItem[]; onClose: () => void }>) {
  const ref = useRef<HTMLDivElement>(null);
  useFadeAway(ref);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.getBoundingClientRect().bottom > window.innerHeight) el.classList.add('rl-menu-up');
    el.querySelector<HTMLElement>('button')?.focus();
  }, []);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close.current();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const now = all.indexOf(document.activeElement as HTMLElement);
    all[(now + step + all.length) % all.length]?.focus();
  };
  return (
    <div className="rl-menu" role="menu" tabIndex={-1} ref={ref} onKeyDown={onKeyDown}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          aria-disabled={item.off || undefined}
          onClick={item.off ? undefined : item.onChoose}
        >
          {item.text}
          {item.small && <small>{item.small}</small>}
        </button>
      ))}
    </div>
  );
}
