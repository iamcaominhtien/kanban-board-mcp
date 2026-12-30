/**
 * "Settings, Home & lock screen" (`HaSet`): every change is saved at once and Home follows. "Lock screen" opens
 * a panel of its own. A setting of a later piece is not shown until that piece is there: gathering icons (B15).
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import '../layouts/layouts.css';
import { MOVEMENTS, LAYOUTS, PERIODS, SETTINGS_KEY, type HomeSettings } from '../settings';
import { asksSettings, desktopPage, severalScreens, type Screens, type ScreensView } from '../desktop/screens';
import { KINDS } from '../layouts/layouts';
import type { HomeProject, HomeSnapshot } from '../types';
import { useLeave } from '../useLeave';
import { useHeard } from '../useHeard';
import { loading as skeleton } from '../arrange/Gallery';
import { Choice, Row, Switch, type Option } from './controls';
import { ComputerRows } from './ComputerRows';
import { ScreensPart } from './screens/ScreensPart';
import { UnreadScreens } from './screens/UnreadScreens';
import { dayWords, MOVEMENT_WORDS } from './words';
import { keepInside } from './keys';
import type { Box } from '../layout';
import { LockSettings } from '../lock/LockSettings';
import { offered, paintingOf, PAINTING_NAMES, previewOf } from '../paint/paintings';
import { readLock } from '../lock/prefs';

/** "The last one shown" in the list of projects. */
const LAST = '';

export interface SettingsPanelProps {
  settings: HomeSettings;
  /** Stores a change; `false` when it could not be stored. */
  change: (part: Partial<HomeSettings>) => boolean;
  projects: HomeProject[];
  /** The settings are still being read. */
  loading: boolean;
  /** The settings cannot be read from this computer. */
  unreadable: boolean;
  onRead: () => void;
  onDone: () => void;
  /** Home on the desktop, each screen with its own setup: left out in a browser and in a normal window. */
  screens?: Screens;
  /** What the panel of the lock screen draws its preview from. */
  lock: { box: Box; snapshot: HomeSnapshot | null; now: number; off: boolean };
}

const NOT_SAVED = "Couldn't save. The setting is as it was.";

/** What the panel says above its rows: a change that did not save, or one another window made. */
function useNote() {
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY) setNote({ text: 'Changed in another window.' });
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  return { note, setNote };
}

/** The panel behind the gear; the lock screen's own panel takes its place while it is open. */
export function SettingsPanel(props: SettingsPanelProps) {
  const [lock, setLock] = useState<'closed' | 'open' | 'left'>('closed');
  if (lock === 'open') {
    return (
      <LockSettings
        {...props.lock}
        settings={props.settings}
        change={props.change}
        shared={withView(props.screens) !== null}
        onDone={() => setLock('left')}
      />
    );
  }
  return <Rows {...props} fromLock={lock === 'left'} onLock={() => setLock('open')} />;
}

type RowsProps = SettingsPanelProps & { fromLock: boolean; onLock: () => void };

type Save = (part: Partial<HomeSettings>) => void;
type PartProps = Pick<SettingsPanelProps, 'settings' | 'projects'> & { save: Save };

/** The row that opens the lock screen's own panel. */
interface LockOpener {
  lockRow: RefObject<HTMLButtonElement>;
  onLock: () => void;
}

const LOCK_WORDS = { board: 'Board', numbers: 'Numbers', picture: 'Picture' };

/** What is one for every screen. */
function EveryScreen({ settings, save }: Omit<PartProps, 'projects'>) {
  return (
    <>
      <Row name="Suggest a layout" help="A line in the Layouts menu. Uses no tokens.">
        <Switch name="Suggest a layout" on={settings.suggest !== false} onTurn={(suggest) => save({ suggest })} />
      </Row>
      <Row name="Ask AI for a layout" help="Only when you send a wish. Uses your Claude plan.">
        <Switch name="Ask AI for a layout" on={settings.askAi !== false} onTurn={(askAi) => save({ askAi })} />
      </Row>
    </>
  );
}

function Backlog({ settings, save }: Omit<PartProps, 'projects'>) {
  return (
    <Row name="Backlog column" help="On screens of 12 squares or more.">
      <Switch name="Backlog column" on={settings.backlog !== false} onTurn={(backlog) => save({ backlog })} />
    </Row>
  );
}

/** The rows of the one screen there is. */
function OneScreen({ settings, save, projects, lockRow, onLock }: PartProps & LockOpener) {
  const starts: Option<string>[] = [
    { value: LAST, words: 'The last one shown' },
    ...projects.map((p) => ({ value: p.id, words: p.name })),
  ];
  return (
    <>
      <h3 className="panel-h">Look</h3>
      <Row name="Background" help="The widgets change paint with it.">
        <Choice
          name="Background"
          value={paintingOf(settings.background)}
          options={offered().map((value) => ({ value, words: PAINTING_NAMES[value], picture: previewOf(value) }))}
          onChoose={(background) => save({ background })}
        />
      </Row>
      <Row name="Movement" help="Always still on battery.">
        <Choice
          name="Movement"
          value={settings.movement}
          options={MOVEMENTS.map((value) => ({ value, words: MOVEMENT_WORDS[value] }))}
          onChoose={(movement) => save({ movement })}
        />
      </Row>
      <Row name="Lock screen" help="What it shows while the computer is locked.">
        <button
          ref={lockRow}
          type="button"
          className="sel"
          // the value alone would not say what the button opens
          aria-label={`Lock screen: ${LOCK_WORDS[readLock(settings.lock).show]}`}
          onClick={onLock}
        >
          <span>{LOCK_WORDS[readLock(settings.lock).show]}</span>
        </button>
      </Row>
      <h3 className="panel-h">Active board</h3>
      <Row name="Project at start" help="Separate from the project open in the app.">
        <Choice
          name="Project at start"
          value={settings.startProject ?? LAST}
          options={starts}
          onChoose={(id) => save({ startProject: id || undefined, ...(id && { project: id }) })}
        />
      </Row>
      <Row name="Show changes from" help="Work in progress and what waits for you always show.">
        <Choice
          name="Show changes from"
          value={settings.days}
          options={PERIODS.map((value) => ({ value, words: dayWords(value) }))}
          words={dayWords(settings.days)}
          onChoose={(days) => save({ days })}
        />
      </Row>
      <Backlog settings={settings} save={save} />
      <h3 className="panel-h">Layouts</h3>
      <Row name="Start with" help="Each layout keeps its own changes.">
        <Choice
          name="Start with"
          value={settings.start ?? 'board-shelf'}
          options={LAYOUTS.map((value) => ({ value, words: KINDS[value].name }))}
          onChoose={(start) => save({ start })}
        />
      </Row>
      <EveryScreen settings={settings} save={save} />
    </>
  );
}

/** What is one for all screens, under the part "Screens". */
function SharedRows({ settings, save, lockRow, onLock }: Omit<PartProps, 'projects'> & LockOpener) {
  return (
    <>
      <h3 className="panel-h">Every screen</h3>
      <Backlog settings={settings} save={save} />
      <EveryScreen settings={settings} save={save} />
      <Row name="Lock screen widgets" help="What stands under the board while the computer is locked.">
        <button ref={lockRow} type="button" className="sel" aria-label="Lock screen widgets: choose" onClick={onLock}>
          <span>Choose</span>
        </button>
      </Row>
    </>
  );
}

/** The screens first, then what is one for all of them. */
function ManyScreens({
  screens,
  settings,
  save,
  projects,
  onFail,
  lockRow,
  onLock,
}: PartProps & LockOpener & { screens: Screens & { view: ScreensView }; onFail: () => void }) {
  return (
    <>
      <ScreensPart screens={screens} projects={projects} onFail={onFail} />
      <SharedRows settings={settings} save={save} lockRow={lockRow} onLock={onLock} />
    </>
  );
}

/**
 * The screens, when there is more than one with its own setup, or when the window was opened for them: there they are
 * all there is, also while none shows Home.
 */
const withView = (screens: Screens | undefined) =>
  screens?.view && (severalScreens(screens.view) || asksSettings()) ? { ...screens, view: screens.view } : null;

type BodyProps = RowsProps & {
  save: Save;
  again: RefObject<HTMLButtonElement>;
  lockRow: RefObject<HTMLButtonElement>;
  failed: () => void;
};

/** The rows: of the screens, of the one screen there is, or the line that the screens could not be read. */
function Body({ screens, settings, save, projects, lockRow, onLock, again, failed }: BodyProps) {
  const rows = { settings, save, lockRow, onLock };
  const several = withView(screens);
  if (several) return <ManyScreens {...rows} screens={several} projects={projects} onFail={failed} />;
  if (screens && !screens.view && desktopPage()) {
    return (
      <>
        <UnreadScreens onRead={screens.read} again={again} />
        <SharedRows {...rows} />
      </>
    );
  }
  return <OneScreen {...rows} projects={projects} />;
}

function Rows(props: RowsProps) {
  const { settings, change, unreadable, onRead, onDone } = props;
  const root = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const lockRow = useRef<HTMLButtonElement>(null);
  useLeave(root);
  const { note, setNote } = useNote();
  // "Try again" is what there is to do while the settings cannot be read
  useEffect(() => {
    const opened = props.fromLock ? lockRow.current : null;
    (again.current ?? opened ?? done.current)?.focus();
  }, [unreadable, props.fromLock]);

  /** Stores `part`; when that fails the control goes back to what it showed. */
  const save = (part: Partial<HomeSettings>) => {
    const before = Object.fromEntries(Object.keys(part).map((key) => [key, settings[key as keyof HomeSettings]]));
    if (change(part)) return setNote(null);
    change(before);
    return setNote({ text: NOT_SAVED, bad: true });
  };

  const onKey = (e: KeyboardEvent) => {
    // the question of B10 over the panel answers its own keys
    if (e.defaultPrevented) return;
    if (e.key === 'Tab') return keepInside(e, root.current);
    if (e.key !== 'Escape') return;
    e.preventDefault();
    onDone();
  };
  // a modal panel owns the keys also after a click that left nothing focused
  useHeard(root, 'keydown', onKey, true);
  const failed = () => setNote({ text: NOT_SAVED, bad: true });

  return (
    <>
      <div className="veil" />
      <dialog
        open
        ref={root}
        className="panel panel-settings"
        aria-modal="true"
        aria-label="Settings, Home & lock screen"
        // a click on its empty parts keeps the focus in the panel
        tabIndex={-1}
      >
        <div className="panel-head">
          <h2 className="panel-title">Settings, Home &amp; lock screen</h2>
          <button ref={done} type="button" className="bt" onClick={onDone}>
            Done
          </button>
        </div>
        {note && (
          <div className={note.bad ? 'line line-bad' : 'line'} role={note.bad ? 'alert' : 'status'}>
            <span className="grow">{note.text}</span>
          </div>
        )}
        {props.loading && skeleton}
        {!props.loading && unreadable && (
          <div className="line line-bad" role="alert">
            <span className="grow">Couldn&apos;t read your settings.</span>
            <button ref={again} type="button" className="bt bt-sand" onClick={onRead}>
              Try again
            </button>
          </div>
        )}
        {!props.loading && !unreadable && (
          <div className="settings-body">
            <Body {...props} save={save} again={again} lockRow={lockRow} failed={failed} />
            <ComputerRows onFail={failed} />
          </div>
        )}
      </dialog>
    </>
  );
}
