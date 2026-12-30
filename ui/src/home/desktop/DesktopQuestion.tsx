/**
 * The page shown before Home goes behind the desktop for the first time, and the two macOS pages about its permission
 * (`design/detail/desktop.html`, `first.*`). It is shown in the app's window.
 */
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../motion';
import '../assets/fonts/fonts.css';
import './desktop.css';

export type Question = 'page' | 'permission' | 'denied';

const CLOSING = 'Turn it off in View, in Settings, or from its icon there.';

/** The words of each page. `saved`: the wallpaper setting is changed and put back (KDE). */
export function questionOf(kind: Question, saved: boolean): { title: string; lines: string[]; yes: string | null } {
  if (kind === 'permission') {
    return {
      title: 'macOS will ask for one permission',
      lines: ['Kanban needs it to put Home behind your icons. Without it Home stays a window.'],
      yes: 'Continue',
    };
  }
  if (kind === 'denied') {
    return {
      title: 'Home stays a window',
      lines: ['Without the permission it cannot stand behind your icons. You can allow it later in System Settings.'],
      yes: null,
    };
  }
  const wallpaper = saved
    ? 'Your wallpaper setting is saved, and put back when Home goes.'
    : 'Your wallpaper setting is not changed.';
  const tray = saved
    ? 'The app goes on in the menu bar or the tray, and starts with your computer.'
    : 'The app goes on in the menu bar or the tray.';
  return {
    title: 'Home on the desktop',
    lines: [
      `Home will stand behind your icons, in place of the wallpaper. ${wallpaper}`,
      `Closing the window then hides it. ${tray}`,
      CLOSING,
    ],
    yes: 'Turn on',
  };
}

/** How long the page takes to go (`states.json`). */
export const LEAVE_MS = 180;

interface Props {
  kind?: Question;
  saved: boolean;
  /** The work that follows "Turn on" is going on: the button says so. */
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}

/** The page over a veil: its main button has the focus, Tab stays on the buttons, Esc is the quiet answer. */
export function DesktopQuestion({ kind = 'page', saved, busy, onYes, onNo }: Props) {
  const { title, lines, yes } = questionOf(kind, saved);
  const main = useRef<HTMLButtonElement>(null);
  const other = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);
  const no = useRef(onNo);
  no.current = onNo;

  useEffect(() => {
    main.current?.focus();
  }, [kind]);

  const close = useRef(() => {
    if (reducedMotion()) no.current();
    else setLeaving(true);
  }).current;

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = setTimeout(() => no.current(), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  // Tab goes through the two buttons only, and Esc is the quiet answer
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const next = document.activeElement === main.current ? (other.current ?? main.current) : main.current;
        next?.focus();
      }
    };
    document.addEventListener('keydown', keys, true);
    return () => document.removeEventListener('keydown', keys, true);
  }, [close]);

  return (
    <div className={leaving ? 'home-veil is-leaving' : 'home-veil'}>
      <dialog open className="home-question" aria-label={title} aria-modal="true">
        <h2>{title}</h2>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="home-buttons">
          {yes && (
            <button ref={other} type="button" className="is-quiet" onClick={close}>
              Not now
            </button>
          )}
          <button ref={main} type="button" disabled={busy} onClick={yes ? onYes : close}>
            {busy ? 'Turning on…' : (yes ?? 'OK')}
          </button>
        </div>
      </dialog>
    </div>
  );
}
