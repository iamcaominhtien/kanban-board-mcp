/** "Settings, Lock screen" (`LkEdit`): what the lock screen shows, with a small picture of it. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import '../layouts/layouts.css';
import type { Box } from '../layout';
import { SETTINGS_KEY, loadSettings, type HomeSettings } from '../settings';
import { keepInside } from '../settings/keys';
import type { HomeSnapshot } from '../types';
import { useHeard } from '../useHeard';
import { useLeave } from '../useLeave';
import { LockView } from './LockView';
import { Picks } from './Picks';
import { readLock, widgetsOf, type LockPrefs, type LockShow, type LockTitles } from './prefs';
import { Segments } from './Segments';

/** The room of the small picture in board pixels, and how small a 16:10 screen is drawn in it. */
const MINI = { width: 1600, height: 1000, scale: 0.45 };

/** Draws a screen of any shape as large as the room of the small picture allows, in its middle. */
function miniStyle(box: Box): CSSProperties {
  const fit = Math.min(MINI.width / box.width, MINI.height / box.height);
  return {
    width: box.width,
    height: box.height,
    left: ((MINI.width - box.width * fit) / 2) * MINI.scale,
    top: ((MINI.height - box.height * fit) / 2) * MINI.scale,
    transform: `scale(${MINI.scale * fit})`,
  };
}

/** What the looks without cards say of a question, which they show too. */
const ASKED_HELP: Record<LockTitles, string> = {
  shown: 'When somebody asks, the question is shown. Choose Board to change that.',
  hidden: 'When somebody asks, only who waits is shown.',
};

const SHOW_HELP: Record<LockShow, string> = {
  board: 'The columns of the project shown on Home, for the same period.',
  numbers: 'Only counts: nothing about one ticket.',
  picture: 'Only the painting and the clock.',
};

const TITLE_HELP: Record<LockTitles, string> = {
  shown: 'Anyone who passes your screen can read them.',
  hidden: 'Cards keep the ticket number, who works on it and how far it is.',
};

/** What the line under the title says. */
export type LockLine = 'saving' | 'failed' | 'changed';

export interface LockSettingsProps {
  box: Box;
  settings: HomeSettings;
  /** Stores a change; `false` when it could not be stored. */
  change: (part: Partial<HomeSettings>) => boolean;
  snapshot: HomeSnapshot | null;
  now: number;
  /** The board cannot be reached: changes are off. */
  off: boolean;
  onDone: () => void;
  /** For the page of design states: the line it opens with. */
  line?: LockLine;
}

/** Says when another window changed what the lock screen shows. */
function useChanged(lock: LockPrefs | undefined, say: () => void) {
  const known = useRef(JSON.stringify(lock ?? {}));
  known.current = JSON.stringify(lock ?? {});
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      // no key: the whole storage was cleared
      if ((e.key === SETTINGS_KEY || e.key === null) && JSON.stringify(loadSettings().lock ?? {}) !== known.current)
        say();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [say]);
}

/** The choice of the look, stored at once; what could not be stored is kept to be tried again. */
function useSave({ settings, change, line: first }: LockSettingsProps) {
  const [line, setLine] = useState<LockLine | null>(first ?? null);
  const unsaved = useRef<LockPrefs>({});
  const save = (part: LockPrefs) => {
    const before = settings.lock;
    if (change({ lock: { ...loadSettings().lock, ...part } })) {
      // a choice that failed is applied only when "Try again" asks for it, never with a later one
      unsaved.current = {};
      return setLine(null);
    }
    change({ lock: before });
    // every failed choice is kept for "Try again", so that none is lost
    unsaved.current = { ...unsaved.current, ...part };
    return setLine('failed');
  };
  const [sayChanged] = useState(() => () => {
    unsaved.current = {};
    setLine('changed');
  });
  useChanged(settings.lock, sayChanged);
  const close = () => {
    unsaved.current = {};
    setLine(null);
  };
  return { line, save, retry: () => save(unsaved.current), close };
}

interface NoteProps {
  line: LockLine | null;
  off: boolean;
  onRetry: () => void;
  onClose: () => void;
}

function Note(props: NoteProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLeave(ref);
  return (
    <div ref={ref}>
      <Said {...props} />
    </div>
  );
}

function Said({ line, off, onRetry, onClose }: NoteProps) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
  }, [line]);
  if (off) {
    return (
      <div className="line line-bad" role="alert">
        <span className="grow">Not connected. Trying again. Changes are off until then.</span>
      </div>
    );
  }
  if (line === 'saving') {
    return (
      <output className="line">
        <span className="grow">Saving…</span>
      </output>
    );
  }
  if (line === 'failed') {
    return (
      <div className="line line-bad" role="alert">
        <span className="grow">Couldn&apos;t save the lock screen settings.</span>
        <button ref={close} type="button" className="bt" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  if (line !== 'changed') return null;
  return (
    <output className="line">
      <span className="grow">Changed on another computer just now.</span>
      <button ref={close} type="button" className="bt bt-sand" onClick={onClose}>
        Close
      </button>
    </output>
  );
}

/** The lock screen's settings with a live preview of it, as a dialog over Home. */
export function LockSettings(props: LockSettingsProps) {
  const { box, settings, snapshot, now, off, onDone } = props;
  const root = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  useLeave(root);
  useEffect(() => {
    done.current?.focus();
  }, []);
  const { line, save, retry, close } = useSave(props);
  const prefs = readLock(settings.lock);
  const chosen = widgetsOf(prefs, box.width);
  useHeard(
    root,
    'keydown',
    (e) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Tab') return keepInside(e, root.current);
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onDone();
    },
    true,
  );
  const size = { width: Math.min(box.width - 32, 1480), height: Math.min(box.height - 32, 920) };
  const place = {
    ...size,
    left: Math.max(16, Math.round((box.width - 1480) / 2)),
    top: Math.max(16, Math.round((box.height - 920) / 2)),
  };
  return (
    <>
      <div className="veil" />
      <dialog
        open
        ref={root}
        className="panel panel-lock"
        style={place}
        aria-modal="true"
        aria-label="Lock screen"
        tabIndex={-1}
      >
        <div className="panel-head">
          <h2 className="panel-title">Lock screen</h2>
          <button ref={done} type="button" className="bt" onClick={onDone}>
            Done
          </button>
        </div>
        {(off || line) && <Note line={line} off={off} onRetry={retry} onClose={close} />}
        <div className="lock-scroll">
          <div className="lock-cols">
            <div className="lock-preview" aria-hidden="true">
              <div key={prefs.show} className="lock-mini" style={miniStyle(box)}>
                <LockView
                  preview
                  box={box}
                  data={snapshot}
                  state="ready"
                  since={null}
                  now={now}
                  prefs={prefs}
                  backlog={settings.backlog !== false}
                />
              </div>
            </div>
            <div className="lock-side">
              <div>
                <p className="set-name">What it shows</p>
                <Segments<LockShow>
                  name="What it shows"
                  value={prefs.show}
                  off={off}
                  options={[
                    { value: 'numbers', words: 'Numbers' },
                    { value: 'board', words: 'Board' },
                    { value: 'picture', words: 'Picture' },
                  ]}
                  onChoose={(show) => save({ show })}
                />
                <p className="lock-help">{SHOW_HELP[prefs.show]}</p>
                {prefs.show !== 'board' && <p className="lock-help">{ASKED_HELP[prefs.titles]}</p>}
              </div>
              {prefs.show === 'board' && (
                <div>
                  <p className="set-name">Ticket titles</p>
                  <Segments<LockTitles>
                    name="Ticket titles"
                    value={prefs.titles}
                    off={off}
                    options={[
                      { value: 'hidden', words: 'Hidden' },
                      { value: 'shown', words: 'Shown' },
                    ]}
                    onChoose={(titles) => save({ titles })}
                  />
                  <p className="lock-help">{TITLE_HELP[prefs.titles]}</p>
                </div>
              )}
              <div>
                <p className="set-name">On this screen</p>
                <p className="lock-help">
                  You can look, but not click. To answer a question, unlock first: Home opens on it.
                </p>
              </div>
            </div>
          </div>
          {prefs.show === 'board' && (
            <Picks chosen={chosen} snapshot={snapshot} now={now} off={off} onPick={(widgets) => save({ widgets })} />
          )}
          {prefs.show === 'numbers' && (
            <div className="lock-head">
              <p className="set-name">Widgets</p>
              <p className="lock-help">They stand under the board. Choose Board to pick them.</p>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
