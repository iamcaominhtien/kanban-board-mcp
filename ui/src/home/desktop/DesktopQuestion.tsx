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
  onYes: () => void;
  onNo: () => void;
}

/**
 * The page over a veil: its main button has the focus, Tab stays on the buttons, Esc is the quiet answer. It goes
 * before the answer is told, so what tells it closes the page at once.
 */
export function DesktopQuestion({ kind = 'page', saved, onYes, onNo }: Props) {
  const { title, lines, yes } = questionOf(kind, saved);
  const main = useRef<HTMLButtonElement>(null);
  const other = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState<'yes' | 'no' | null>(null);
  const answers = useRef({ yes: onYes, no: onNo });
  answers.current = { yes: onYes, no: onNo };

  useEffect(() => {
    main.current?.focus();
    setLeaving(null);
  }, [kind]);

  // the first answer counts
  const answer = useRef((which: 'yes' | 'no') => {
    if (reducedMotion()) answers.current[which]();
    else setLeaving((before) => before ?? which);
  }).current;

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = setTimeout(() => answers.current[leaving](), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  // Tab goes through the two buttons only, and Esc is the quiet answer
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        answer('no');
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const next = document.activeElement === main.current ? (other.current ?? main.current) : main.current;
        next?.focus();
      }
    };
    document.addEventListener('keydown', keys, true);
    return () => document.removeEventListener('keydown', keys, true);
  }, [answer]);

  return (
    <div className={leaving ? 'home-veil is-leaving' : 'home-veil'}>
      <dialog open className="home-question" aria-label={title} aria-modal="true">
        <h2>{title}</h2>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="home-buttons">
          {yes && (
            <button ref={other} type="button" className="is-quiet" onClick={() => answer('no')}>
              Not now
            </button>
          )}
          <button ref={main} type="button" onClick={() => answer(yes ? 'yes' : 'no')}>
            {yes ?? 'OK'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
