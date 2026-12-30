/**
 * The part "Screens" of Settings: the screens as they stand on the desk and the setup of the chosen one
 * (`design/detail/screens.html`). It is there with more than one screen, on a page behind the desktop.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ownScreen, type ScreenSetup, type Screens, type ScreensView } from '../../desktop/screens';
import { KINDS } from '../../layouts/layouts';
import { LAYOUTS, MOVEMENTS, PERIODS } from '../../settings';
import { offered, paintingOf, PAINTING_NAMES, previewOf } from '../../paint/paintings';
import type { HomeProject } from '../../types';
import { Choice, Row, type Option } from '../controls';
import { dayWords, MOVEMENT_WORDS } from '../words';
import { alike, leftToRight, nameOf, onMap, placed } from './names';
import './screens.css';

/** How long each screen shows its number (`desktop/home-numbers.js`). */
const NUMBERS_S = 3;
/** "Its own" in "Same as", and "The last one shown" in "Project". */
const NONE = '';
const ALL = 'all';

/** What the last thing done left to say, until the next one. */
type Done =
  | { what: 'numbers'; at: number }
  | { what: 'swapped' }
  | { what: 'forgotten' }
  | { what: 'no' }
  | { what: 'back' }
  | { what: 'copied'; from: string }
  | null;

interface MapProps {
  view: ScreensView;
  chosen: string;
  /** While the screens show their numbers, the map shows them too. */
  numbers: boolean;
  /** The screen whose box takes the focus. */
  focus?: string;
  onChoose: (key: string) => void;
}

/**
 * The screens as the map and the heading have them: while one asks which screen it is, it stands under the name it
 * asks about, and the unplugged one of that name is not drawn beside it.
 */
function whileAsking(view: ScreensView): ScreensView {
  const names = new Map(view.screens.map((s) => [s.key, s.name]));
  const askedAbout = new Set(view.screens.map((s) => s.ask));
  const screens = view.screens
    .filter((s) => s.connected || !askedAbout.has(s.key))
    .map((s) => (s.ask ? { ...s, name: names.get(s.ask) ?? s.name } : s));
  return { ...view, screens };
}

/** Puts the focus on what just appeared: "Yes" of a question, or the box of the screen that "Yes" brought back. */
const focusOnce = (button: HTMLButtonElement | null) => button?.focus();

/**
 * The class of the map's fade: none at first, and another name each time `of` changes, which starts the fade again
 * without drawing the boxes anew (they keep the focus). While `quiet`, a change starts none: the numbers that come
 * have a move of their own.
 */
function useTurn(of: string, quiet: boolean): string {
  const [seen, setSeen] = useState({ of, turns: 0 });
  if (seen.of !== of) setSeen({ of, turns: seen.turns + (quiet ? 0 : 1) });
  if (seen.turns === 0) return '';
  return seen.turns % 2 ? ' is-turn-a' : ' is-turn-b';
}

/** The screens drawn as they stand; a dashed edge means unplugged. */
function DeskMap({ view, chosen, numbers, focus, onChoose }: MapProps) {
  const { list, width, height } = placed(onMap(view.screens));
  // the order of the app's own numbers: the connected screens from left to right
  const order = numbers ? view.screens.filter((s) => s.connected).sort(leftToRight) : [];
  const turn = useTurn([chosen, numbers, ...list.map((p) => `${p.screen.key} ${p.screen.connected}`)].join(), numbers);
  return (
    <div className="desk-map">
      <div className={`desk-map-in${turn}`} style={{ width, height }}>
        {list.map(({ screen, ...at }) => {
          const name = nameOf(screen, view.screens);
          const size = screen.connected ? `${screen.match.w} × ${screen.match.h}` : 'Unplugged';
          return (
            <button
              key={screen.key}
              ref={screen.key === focus ? focusOnce : undefined}
              type="button"
              className={screen.connected ? 'mon' : 'mon mon-off'}
              style={at}
              aria-pressed={screen.key === chosen}
              aria-label={`${name}, ${size}${screen.main ? ', main screen' : ''}`}
              title={name}
              onClick={() => onChoose(screen.key)}
            >
              {order.includes(screen) && <span className="mon-num">{order.indexOf(screen) + 1}</span>}
              <b>{name}</b>
              <span>{size}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The screens that "Copy from…" offers: those set up, but not this one. */
const sources = (view: ScreensView, screen: ScreenSetup) =>
  view.screens.filter((s) => s.set_up && s.key !== screen.key);

/** Why "Copy from…" is off; `undefined` while it is not. */
function copyOff(view: ScreensView, screen: ScreenSetup): string | undefined {
  const followed = view.screens.find((s) => s.key === screen.same_as);
  if (followed) return `Copy from is off while this screen follows ${nameOf(followed, view.screens)}.`;
  return sources(view, screen).length ? undefined : 'Copy from is off: no other screen is set up.';
}

function numbersOff(view: ScreensView): string | undefined {
  if (view.mirrored) return 'Show numbers is off while the screens show the same picture.';
  return view.screens.filter((s) => s.connected).length > 1 ? undefined : 'Show numbers is off with one screen.';
}

interface ButtonsProps {
  view: ScreensView;
  screen: ScreenSetup;
  onNumbers: () => void;
  onCopy: (from: string) => void;
  onSwap: (from: string) => void;
}

/** The menu of "Copy from…": arrows move, Enter copies, Escape and a click outside close it. */
function CopyMenu({
  view,
  screen,
  onCopy,
  onClose,
}: Pick<ButtonsProps, 'view' | 'screen' | 'onCopy'> & { onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    root.current?.querySelector('button')?.focus();
    const outside = (e: Event) => {
      const at = e.target as Element;
      if (root.current?.parentElement?.contains(at)) return;
      // on empty ground the press would take the focus from the button that opened the menu
      if (!at.closest('button, input, select, textarea, a')) e.preventDefault();
      close.current();
    };
    const keys = (e: KeyboardEvent) => {
      const items = [...(root.current?.querySelectorAll('button') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      if (at < 0) return;
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
      if (e.key !== 'Escape' && to === undefined) return;
      // the panel's own Escape would close the panel too
      e.preventDefault();
      if (to === undefined) return close.current();
      items[(to + items.length) % items.length]?.focus();
    };
    const node = root.current;
    node?.addEventListener('keydown', keys);
    document.addEventListener('pointerdown', outside);
    return () => {
      node?.removeEventListener('keydown', keys);
      document.removeEventListener('pointerdown', outside);
    };
  }, []);
  return (
    <div ref={root} className="panel panel-menu copy-menu" role="menu" aria-label="Copy from">
      {sources(view, screen).map((source) => (
        <button key={source.key} type="button" className="sel" role="menuitem" onClick={() => onCopy(source.key)}>
          <span>{nameOf(source, view.screens)}</span>
        </button>
      ))}
    </div>
  );
}

/** "Show numbers", "Copy from…" and, for screens that look alike, "Swap". */
function Buttons({ view, screen, onNumbers, onCopy, onSwap }: ButtonsProps) {
  const [menu, setMenu] = useState<'copy' | 'swap' | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setMenu(null);
    opener.current?.focus();
  };
  const noNumbers = numbersOff(view);
  const noCopy = copyOff(view, screen);
  const twins = alike(screen, view.screens).filter((s) => s.key !== screen.key);
  // with one twin there is nothing to choose
  const swap = () => {
    if (twins.length === 1) return onSwap(twins[0].key);
    setMenu(menu === 'swap' ? null : 'swap');
  };
  return (
    <div>
      <div className="btns desk-btns">
        <button
          type="button"
          className="bt bt-sand"
          aria-disabled={noNumbers ? true : undefined}
          title={noNumbers}
          onClick={() => !noNumbers && onNumbers()}
        >
          Show numbers
        </button>
        <button
          ref={opener}
          type="button"
          className="bt bt-sand"
          aria-haspopup="menu"
          aria-expanded={menu === 'copy'}
          aria-disabled={noCopy ? true : undefined}
          title={noCopy}
          onClick={() => !noCopy && setMenu(menu === 'copy' ? null : 'copy')}
        >
          Copy from…
        </button>
        {twins.length > 0 && (
          <button type="button" className="bt bt-sand" onClick={swap}>
            Swap
          </button>
        )}
      </div>
      {menu === 'copy' && (
        <CopyMenu
          view={view}
          screen={screen}
          onCopy={(from) => {
            close();
            onCopy(from);
          }}
          onClose={close}
        />
      )}
      {menu === 'swap' && (
        <div className="btns">
          {twins.map((twin) => (
            <button
              key={twin.key}
              type="button"
              className="bt bt-sand"
              onClick={() => {
                setMenu(null);
                onSwap(twin.key);
              }}
            >
              {`With ${nameOf(twin, view.screens)}`}
            </button>
          ))}
        </div>
      )}
      {noNumbers && <p className="set-help">{noNumbers}</p>}
    </div>
  );
}

interface SetupProps {
  view: ScreensView;
  screen: ScreenSetup;
  projects: HomeProject[];
  change: (change: Partial<ScreenSetup>) => void;
}

/** Why a row is off: the screen shows nothing, or it follows another one. */
function offOf(view: ScreensView, screen: ScreenSetup): { rows?: string; same?: string; lock?: string } {
  if (screen.show === 'nothing') {
    // the lock screen is the system's own picture, so it stays to be chosen
    const why = 'This screen shows nothing';
    return { rows: why, same: why };
  }
  const followed = view.screens.find((s) => s.key === screen.same_as);
  if (!followed) return {};
  const why = `Follows ${nameOf(followed, view.screens)}`;
  return { rows: why, lock: why };
}

/** The rows of one screen's setup. */
function SetupRows({ view, screen, projects, change }: SetupProps) {
  const off = offOf(view, screen);
  // only a screen that was set up has a setup to share, and a screen that others follow keeps its own
  const followers = view.screens.filter((s) => s.same_as === screen.key);
  const others = view.screens.filter((s) => s.key !== screen.key && !s.same_as && s.set_up);
  const followed = followers.length > 0 ? `${nameOf(followers[0], view.screens)} follows this screen` : undefined;
  const same: Option<string>[] = [
    { value: NONE, words: 'Its own' },
    ...others.map((s) => ({ value: s.key, words: nameOf(s, view.screens) })),
  ];
  const known: Option<string>[] = [
    ...projects.map((p) => ({ value: p.id, words: p.name })),
    { value: ALL, words: 'All runs' },
    { value: NONE, words: 'The last one shown' },
  ];
  return (
    <>
      <Row name="Show" help="What this screen shows.">
        <Choice
          name="Show"
          value={screen.show}
          options={[
            { value: 'home', words: 'Home' },
            { value: 'nothing', words: 'Nothing' },
          ]}
          onChoose={(show) => change({ show })}
        />
      </Row>
      <Row name="Same as" help={followed ?? 'One setup for several screens.'}>
        <Choice
          name="Same as"
          value={screen.same_as ?? NONE}
          options={same}
          off={off.same ?? followed}
          onChoose={(key) => change({ same_as: key || null })}
        />
      </Row>
      <Row name="Layout" help="">
        <Choice
          name="Layout"
          value={screen.layout}
          options={LAYOUTS.map((value) => ({ value, words: KINDS[value].name }))}
          off={off.rows}
          onChoose={(layout) => change({ layout })}
        />
      </Row>
      <Row name="Project" help="">
        <Choice
          name="Project"
          value={screen.project ?? NONE}
          options={known}
          // a project that was deleted is not named: the screen shows the one it fell back to
          words={projects.find((p) => p.id === screen.last)?.name ?? 'The last one shown'}
          off={off.rows}
          onChoose={(project) => change({ project: project || null })}
        />
      </Row>
      <Row name="Show changes from" help="">
        <Choice
          name="Show changes from"
          value={screen.days}
          options={PERIODS.map((value) => ({ value, words: dayWords(value) }))}
          words={dayWords(screen.days)}
          off={off.rows}
          onChoose={(days) => change({ days })}
        />
      </Row>
      <Row name="Background" help="">
        <Choice
          name="Background"
          value={paintingOf(screen.background)}
          options={offered().map((value) => ({ value, words: PAINTING_NAMES[value], picture: previewOf(value) }))}
          off={off.rows}
          onChoose={(background) => change({ background })}
        />
      </Row>
      <Row name="Movement" help="">
        <Choice
          name="Movement"
          value={screen.movement}
          options={MOVEMENTS.map((value) => ({ value, words: MOVEMENT_WORDS[value] }))}
          off={off.rows}
          onChoose={(movement) => change({ movement })}
        />
      </Row>
      <Row name="Lock screen" help="What it shows.">
        <Choice
          name="Lock screen"
          value={screen.lock}
          options={[
            { value: 'board', words: 'Board' },
            { value: 'numbers', words: 'Numbers only' },
            { value: 'picture', words: 'Picture' },
          ]}
          off={off.lock}
          onChoose={(lock) => change({ lock })}
        />
      </Row>
    </>
  );
}

function Line({ children }: { children: ReactNode }) {
  return <output className="line screens-line">{children}</output>;
}

/** The seconds left while the screens show their numbers. */
function Countdown() {
  const [left, setLeft] = useState(NUMBERS_S);
  useEffect(() => {
    if (left <= 1) return undefined;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <Line>
      <span className="grow">
        Each screen shows its number for <b>{left}</b> s.
      </span>
    </Line>
  );
}

interface LinesProps {
  view: ScreensView;
  screen: ScreenSetup;
  projects: HomeProject[];
  done: Done;
  onAnswer: (yes: boolean) => void;
  onUndo: () => void;
}

/** The line about the thing last done. */
function ResultLine({ view, done, onUndo }: Pick<LinesProps, 'view' | 'done' | 'onUndo'>) {
  if (done === null) return null;
  // a second click starts the three seconds again
  if (done.what === 'numbers') return <Countdown key={done.at} />;
  if (done.what === 'swapped') return <Line>Swapped. Each setup moved to the other screen.</Line>;
  if (done.what === 'forgotten') return <Line>The screen is forgotten. Plugged in again, it is a new screen.</Line>;
  if (done.what === 'no') return <Line>Kept as a new screen. Its old setup is still saved.</Line>;
  if (done.what === 'back') return <Line>Its setup is back.</Line>;
  const from = view.screens.find((s) => s.key === done.from);
  return (
    <Line>
      <span className="grow">{`Copied from ${from ? nameOf(from, view.screens) : 'the other screen'}.`}</span>
      <button type="button" className="bt bt-sand" onClick={onUndo}>
        Undo
      </button>
    </Line>
  );
}

/** What there is to say of the chosen screen itself, the first that holds. */
function aboutScreen({ view, screen, projects }: Pick<LinesProps, 'view' | 'screen' | 'projects'>): string | null {
  const followed = view.screens.find((s) => s.key === screen.same_as);
  const shown = projects.find((p) => p.id === screen.last)?.name;
  const gone = screen.project !== null && screen.project !== ALL && !projects.some((p) => p.id === screen.project);
  const instead = shown ? ` It shows ${shown} now.` : '';
  const twins = alike(screen, view.screens).length;
  const lines: [boolean, string][] = [
    [gone && projects.length > 0, `The project of this screen was deleted.${instead}`],
    [!screen.connected, 'Its setup is kept for when it comes back.'],
    [twins > 1, `These ${twins === 2 ? 'two ' : ''}screens look alike. Show numbers to tell them apart.`],
    [view.mirrored, 'Mirrored screens show one Home.'],
    [!screen.set_up, 'Until you set it up, it shows the painting only.'],
    [screen.show === 'nothing', 'Home leaves this screen to the system.'],
    [Boolean(followed), `This screen follows ${followed ? nameOf(followed, view.screens) : ''}.`],
    // a normal window is on no screen of its own
    [view.desktop && screen.key === view.key, 'This is the screen you are on.'],
  ];
  return lines.find(([holds]) => holds)?.[1] ?? null;
}

/** The lines under the buttons: the question, then what was done, else what there is to say of the screen. */
function Lines(props: LinesProps) {
  const { view, screen, done, onAnswer } = props;
  const asked = view.screens.find((s) => s.key === screen.ask);
  if (asked) {
    return (
      <Line>
        <span className="grow">{`Is this ${nameOf(asked, view.screens)}?`}</span>
        <button ref={focusOnce} type="button" className="bt" onClick={() => onAnswer(true)}>
          Yes
        </button>
        <button type="button" className="bt bt-sand" onClick={() => onAnswer(false)}>
          No
        </button>
      </Line>
    );
  }
  if (done) return <ResultLine {...props} />;
  const about = aboutScreen(props);
  return about ? <Line>{about}</Line> : null;
}

export interface ScreensPartProps {
  screens: Screens & { view: ScreensView };
  projects: HomeProject[];
  onFail: () => void;
}

/** The map, its buttons and the setup of the chosen screen. */
export function ScreensPart({ screens, projects, onFail }: ScreensPartProps) {
  const { view, act, answer } = screens;
  // Settings opens on the screen that was clicked; only a screen that asks which one it is takes the choice
  const [chosen, setChosen] = useState(view.key);
  const [done, setDone] = useState<Done>(null);
  const asking = view.screens.find((s) => s.ask)?.key;
  useEffect(() => {
    if (asking) setChosen(asking);
  }, [asking]);
  useEffect(() => {
    if (done?.what !== 'numbers') return undefined;
    const timer = setTimeout(() => setDone(null), NUMBERS_S * 1000);
    return () => clearTimeout(timer);
  }, [done]);
  // a mirrored copy has no box: the main screen stands for the picture it shows
  const screen =
    view.screens.find((s) => s.key === chosen && !s.copy) ?? view.screens.find((s) => s.main) ?? ownScreen(view);
  if (!screen) return null;
  const run = (ok: boolean, next: Done) => {
    if (!ok) onFail();
    setDone(ok ? next : null);
  };
  const drawn = whileAsking(view);
  // with one screen alone "Show numbers" already says why there is nothing to do between screens
  const sayCopyOff = copyOff(view, screen) !== undefined && (screen.same_as !== null || onMap(view.screens).length > 1);
  const forget = () => {
    run(act({ do: 'forget', key: screen.key }), { what: 'forgotten' });
    setChosen(view.key);
  };
  return (
    <>
      <h3 className="panel-h">Screens</h3>
      <DeskMap
        view={drawn}
        chosen={screen.key}
        numbers={done?.what === 'numbers'}
        focus={done?.what === 'back' ? screen.key : undefined}
        onChoose={(key) => {
          setChosen(key);
          setDone(null);
        }}
      />
      <Buttons
        key={screen.key}
        view={view}
        screen={screen}
        onNumbers={() => {
          window.electronAPI?.homeScreens?.showNumbers();
          setDone({ what: 'numbers', at: Date.now() });
        }}
        onCopy={(from) => run(act({ do: 'copy', key: screen.key, from }), { what: 'copied', from })}
        onSwap={(from) => run(act({ do: 'swap', key: screen.key, from }), { what: 'swapped' })}
      />
      <h3 className="panel-h">{`Setup of ${nameOf(drawn.screens.find((s) => s.key === screen.key) ?? screen, drawn.screens)}`}</h3>
      {sayCopyOff && <p className="set-help">{copyOff(view, screen)}</p>}
      <Lines
        view={view}
        screen={screen}
        projects={projects}
        done={done}
        onUndo={() => run(act({ do: 'undo' }), null)}
        onAnswer={(yes) => {
          // the screen that asked now is the one it was asked about
          if (yes && screen.ask) setChosen(screen.ask);
          answer(yes, screen.key);
          setDone({ what: yes ? 'back' : 'no' });
        }}
      />
      <SetupRows
        view={view}
        screen={screen}
        projects={projects}
        change={(change) => run(act({ do: 'change', key: screen.key, change }), null)}
      />
      {!screen.connected && (
        <div className="btns">
          <button type="button" className="bt bt-sand" onClick={forget}>
            Forget this screen
          </button>
        </div>
      )}
    </>
  );
}
