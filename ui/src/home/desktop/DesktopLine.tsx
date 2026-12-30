/** The one line Home says about the desktop, at its top (`design/detail/desktop.html`, the layer and first states). */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLeave } from '../useLeave';
import './desktop.css';
import { WORDS, type DesktopView } from './view';

/** How long "Reconnecting to the app…" stands before Home says that what it shows may be old. */
export const OFFLINE_AFTER_MS = 10_000;

interface Props {
  /** The left edge of the board, in board pixels. */
  left: number;
  /** Stands in the middle of the top instead: the desktop's icons lie over the left corner. */
  middle?: boolean;
  view: DesktopView | null;
  /** The server does not answer. */
  lost: boolean;
  /** Stands in for the wait, for a page of design states. */
  offline?: boolean;
  onRetry: () => void;
}

/** True once the server has not answered for `OFFLINE_AFTER_MS`. */
function useLong(lost: boolean): [boolean, () => void] {
  const [long, setLong] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    setLong(false);
    if (!lost) return undefined;
    const timer = setTimeout(() => setLong(true), OFFLINE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [lost, round]);
  return [long, () => setRound((n) => n + 1)];
}

interface NewsProps {
  /** Where the line starts, in board pixels; `null` for the middle. */
  left: number | null;
  alert?: boolean;
  children: ReactNode;
}

function News({ left, alert, children }: NewsProps) {
  const Tag = alert ? 'div' : 'output';
  const ref = useRef<HTMLDivElement & HTMLOutputElement>(null);
  useLeave(ref);
  return (
    <Tag
      ref={ref}
      className={left === null ? 'hello hello-news is-middle' : 'hello hello-news'}
      role={alert ? 'alert' : undefined}
      style={left === null ? undefined : { left }}
    >
      {children}
    </Tag>
  );
}

/** A button that has the focus as it comes: the only thing to answer. */
function Ok({ onClick }: { onClick: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
  }, []);
  return (
    <button ref={button} type="button" onClick={onClick} onKeyDown={(event) => event.key === 'Escape' && onClick()}>
      OK
    </button>
  );
}

/** The most pressing line about the desktop, or nothing. */
export function DesktopLine({ left: edge, middle, view, lost, offline, onRetry }: Props) {
  const [long, again] = useLong(lost);
  const left = middle ? null : edge;
  const desktop = window.electronAPI?.homeDesktop;
  const ok = () => desktop?.acknowledge();
  // one key for each line: a new one comes while the old one fades
  if (view?.windowNews) {
    return (
      <News key="window" left={left} alert>
        <span>{WORDS.window}</span>
        <Ok onClick={ok} />
      </News>
    );
  }
  if (view?.paused) {
    return (
      <News key="paused" left={left}>
        <span>{WORDS.paused}</span>
        <button type="button" onClick={() => desktop?.resume()}>
          Resume
        </button>
      </News>
    );
  }
  if (view?.status === 'starting') {
    return (
      <News key="starting" left={left}>
        <span>{WORDS.starting}</span>
      </News>
    );
  }
  if (offline || (lost && long)) {
    const retry = () => {
      again();
      onRetry();
    };
    return (
      <News key="offline" left={left} alert>
        <span>{WORDS.offline}</span>
        <button type="button" onClick={retry}>
          Try again
        </button>
      </News>
    );
  }
  if (lost) {
    return (
      <News key="reconnecting" left={left}>
        <span>{WORDS.reconnecting}</span>
      </News>
    );
  }
  if (view?.done) {
    return (
      <News key="done" left={left}>
        <span>{WORDS.done}</span>
        <Ok onClick={ok} />
      </News>
    );
  }
  return null;
}
