/** Home: the painting, the grid, the board and its widgets (`index.html?home=1`). */
import { useOlder } from './useOlder';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import './arrange/arrange.css';
import { ArrangeLayer } from './arrange/ArrangeLayer';
import { Gallery, type GalleryProps } from './arrange/Gallery';
import { useArrange, type Mode, type Arrangement, type Scene } from './arrange/useArrange';
import { useHands } from './arrange/useHands';
import { canReadLayout } from './arrange/useStoredPlaces';
import './layouts/layouts.css';
import { filled } from './layouts/filled';
import { boxFor, KINDS, placesOf } from './layouts/layouts';
import { LayoutsButtons } from './layouts/LayoutsButtons';
import { LayoutsMenu } from './layouts/LayoutsMenu';
import { Preview } from './layouts/Preview';
import { otherThan, suggestionOf } from './layouts/suggest';
import { useLayouts, useShared } from './layouts/useLayouts';
import { NewScreen, SetupBack } from './settings/screens/NewScreen';
import { lineView, useAsking, useAskedSettings, useChoices, useScreenHome } from './settings/screens/useScreenHome';
import { SettingsPanel, type SettingsPanelProps } from './settings/SettingsPanel';
import { HEADER_TAKEN, WidgetsButton } from './arrange/WidgetsButton';
import { useBackendStatus } from '../hooks/useBackendStatus';
import { askApp, type HomeAction } from './actions';
import './assets/fonts/fonts.css';
import { Board, type BoardProps } from './Board';
import { CallStage } from './call/CallStage';
import type { StagedCall } from './kit/callStates';
import { useCall } from './call/useCall';
import { RestingTeams } from './characters/RestingTeams';
import { CastContext, useCastLog } from './characters/stage';
import { deskStyle, useNoSplash } from './desk';
import { DesktopLine } from './desktop/DesktopLine';
import { useDeskHome } from './desktop/useDesktop';
import type { DesktopScene } from './desktop/view';
import './home.css';
import { Header } from './Header';
import { designCols, floorOf, keyOf, rowsAsked, shelfRows, shownColumns, slot, type Box } from './layout';
import { OPENING_MS, useStill } from './motion';
import { Line, NoProject, Nothing } from './notices';
import { Painting } from './Painting';
import { PaintingContext } from './paint/context';
import { paintingOf } from './paint/paintings';
import { placesAsked } from './places';
import { ratioKey, useHomeSettings, type HomeSettings, type Movement } from './settings';
import { Shelf } from './Shelf';
import './tokens.css';
import type { HomeColumn, HomeSnapshot, Period } from './types';
import { useHeld, type HoldHandlers } from './useHeld';
import { useSnapshot, type Reading } from './useSnapshot';
import { useAway } from './useAway';
import { useBox, useNow } from './useWindow';

const NO_COLUMNS: HomeColumn[] = [];

/** "14:32". */
const clock = (time: number) =>
  new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** The words while the app is asked to show something. */
const OPENING: Record<HomeAction['command'], (action: HomeAction) => string> = {
  'open-ticket': (a) => `${(a as { ticket: string }).ticket} opens in the app`,
  'open-column': () => 'The column opens in the app',
  'open-board': () => 'The board opens in the app',
  'new-ticket': () => 'A new ticket opens in the app',
  'new-project': () => 'The app opens to add a project',
  'ask-board-ai': () => 'Board AI answers in the app',
  'open-board-ai': () => 'Board AI opens in the app',
};

/** The second click of a double click comes within this. */
const TWICE_MS = 600;

/** Asks the app and says so, until the app comes to the front or a few seconds pass. */
function useAsk() {
  const [opening, setOpening] = useState<string | null>(null);
  useEffect(() => {
    if (!opening) return undefined;
    const done = () => setOpening(null);
    const timer = setTimeout(done, OPENING_MS);
    window.addEventListener('blur', done);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('blur', done);
    };
  }, [opening]);
  const last = useRef({ asked: '', at: 0 });
  const ask = useCallback((action: HomeAction) => {
    const asked = JSON.stringify(action);
    // a double click asks once: a browser would open two tabs
    const twice = asked === last.current.asked && Date.now() - last.current.at < TWICE_MS;
    last.current = { asked, at: Date.now() };
    setOpening(OPENING[action.command](action));
    if (!twice) askApp(action);
  }, []);
  return { opening, ask };
}

/** The project the app's own window shows, as it keeps it. */
function appProject(): string | null {
  try {
    return window.localStorage.getItem('activeProjectId');
  } catch {
    return null;
  }
}

/** Tells when another window of the app wrote what it keeps. */
function onStorage(changed: () => void) {
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
}

/** The button of a board that could not be read: it has the focus. */
function TryAgain({ retry }: { retry: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
  }, []);
  return (
    <button ref={button} type="button" onClick={retry}>
      Try again
    </button>
  );
}

interface LineProps {
  reading: Reading;
  opening: string | null;
  otherWaits: boolean;
  waiting: number;
  /** The pointer is what holds the changes, not only the keyboard. */
  pointer: boolean;
  hold: HoldHandlers;
  onShowNow: () => void;
  /** Set while the layout could not be stored: stores it. */
  onSave?: () => void;
  /** Set after "Keep": takes the kept layout back. */
  onKeptBack?: () => void;
  /** Behind the desktop the line about a lost server is `DesktopLine`'s. */
  desktop: boolean;
}

/** The one line beside the project, the most pressing first; the orange button of `Header` counts as one. */
function Lines(props: LineProps) {
  const { reading, opening, otherWaits, waiting, pointer, hold, onShowNow, onSave, onKeptBack, desktop } = props;
  // one key for each kind of line: a new one rises while the old one fades
  if (reading.state === 'offline' && reading.since !== null && !desktop) {
    return <Line key="offline">Not connected since {clock(reading.since)}</Line>;
  }
  if (reading.state === 'failed') {
    return (
      <Line key="failed" alert>
        Couldn't read the board.
        <TryAgain retry={reading.retry} />
      </Line>
    );
  }
  if (onSave) {
    return (
      <Line key="unsaved" alert>
        {"Couldn't save Home."}
        <button type="button" onClick={onSave}>
          Try again
        </button>
      </Line>
    );
  }
  if (opening) return <Line key="opening">{opening}</Line>;
  if (onKeptBack) {
    return (
      <Line key="kept">
        {'Kept as your own layout'}
        <button type="button" onClick={onKeptBack}>
          Put back
        </button>
      </Line>
    );
  }
  if (otherWaits || !waiting) return null;
  return (
    <Line key="waiting" hold={hold}>
      {waiting === 1 ? '1 change waits' : `${waiting} changes wait`}
      {pointer && ' while the pointer is on the board'}
      <button type="button" onClick={onShowNow}>
        Show now
      </button>
    </Line>
  );
}

/**
 * "Show now" takes its own line away, so the focus goes to the first head of the board once that is drawn: nobody is
 * left on nothing.
 */
function useFocusBoard(showNow: () => void) {
  const [asked, setAsked] = useState(false);
  useLayoutEffect(() => {
    if (!asked) return;
    document.querySelector<HTMLElement>('.col-head:not(:disabled)')?.focus();
    setAsked(false);
  }, [asked]);
  return useCallback(() => {
    showNow();
    setAsked(true);
  }, [showNow]);
}

/** What the board draws: its answer, the words that it failed, or heads without cards. */
function boardStateOf({ data, state }: Reading): BoardProps['state'] {
  if (data) return 'ready';
  return state === 'failed' ? 'failed' : 'loading';
}

/** Home keeps its own project: the one the server picked the first time stays. */
function useKeepProject(stored: string | null, picked: string | undefined, change: (c: { project: string }) => void) {
  useEffect(() => {
    if (!stored && picked) change({ project: picked });
  }, [stored, picked, change]);
}

/** The name of Home's project when the app's own window shows another one: the widgets that open the app say it. */
function otherThanApps(project: HomeSnapshot['project'], shown: string | null): string | null {
  if (!project || !shown || shown === project.id) return null;
  return project.name;
}

/**
 * The snapshot for the widgets: what the call answered keeps its Undo at the call alone, and is not offered again while
 * the last reading of the board still asks it.
 */
function notAnsweredHere(
  data: HomeSnapshot | null,
  here: ReadonlySet<string>,
  justNow: ReadonlySet<string>,
): HomeSnapshot | null {
  if (!data) return data;
  const answering = data.answering?.filter((q) => !here.has(q.id));
  const questions = data.questions?.filter((q) => !justNow.has(q.id));
  const same = answering?.length === data.answering?.length && questions?.length === data.questions?.length;
  return same ? data : { ...data, answering, questions };
}

interface BoardAreaProps extends Omit<BoardProps, 'reviews' | 'onOpenTicket' | 'onOpenColumn'> {
  data: HomeSnapshot | null;
  held: HoldHandlers;
  ask: (action: HomeAction) => void;
}

/** The board and the ground around it that tells when someone is on it. */
function BoardArea({ data, held, ask, ...board }: BoardAreaProps) {
  const { box, rows } = board;
  const project = data?.project?.id ?? '';
  const floor = floorOf(box, box.ratio === '9x16' ? 3 : 0, rows);
  return (
    <div data-hold="" {...held}>
      <div
        className="board-area"
        style={{ left: box.left, top: box.head, width: box.right - box.left, height: floor - box.head }}
      />
      <Board
        {...board}
        reviews={new Set(data?.reviews?.map((r) => r.key))}
        onOpenTicket={(ticket) => ask({ command: 'open-ticket', project, ticket })}
        onOpenColumn={(status) => ask({ command: 'open-column', project, status })}
      />
    </div>
  );
}

/** Whether the gallery can show the layout: it is read from this computer, and the pictures wait for the board. */
function useLayoutRead(reading: Reading, scene: Scene | undefined) {
  const [readable, setReadable] = useState(canReadLayout);
  const read = () => setReadable(canReadLayout());
  let layout: GalleryProps['layout'] = !reading.data && reading.state === 'loading' ? 'loading' : 'ready';
  if (!readable) layout = 'failed';
  return { layout: scene?.layout ?? layout, read };
}

/** What a widget shows apart from its place. */
type Shown = Omit<Parameters<typeof Shelf>[0], 'box' | 'places' | 'size'>;

interface WidgetsAreaProps {
  box: Box;
  arranging: Arrangement;
  hands: ReturnType<typeof useHands>;
  places: Parameters<typeof Shelf>[0]['places'];
  shown: Shown;
  layout: ReturnType<typeof useLayoutRead>;
  live: boolean;
  scene: Scene | undefined;
}

/** The widget a page of design states draws as carried. */
function heldOf(box: Box, places: WidgetsAreaProps['places'], held: Scene['held']) {
  const place = held && places.find((p) => keyOf(p) === held.key);
  if (!held || !place) return null;
  const [left, top] = slot(box, { ...place, col: held.col, row: held.row });
  return { key: held.key, place, size: place.size, left, top, square: held };
}

/** The gallery, the shelf and what arranging draws over it, in the order Tab takes them. */
function WidgetsArea({ box, arranging, hands, places, shown, layout, live, scene }: WidgetsAreaProps) {
  const { mode, ring } = arranging;
  const carried = hands.carried ?? heldOf(box, places, scene?.held);
  return (
    <>
      {mode === 'gallery' && (
        <Gallery
          box={box}
          arranging={arranging}
          shown={shown}
          times={{ now: shown.now, backAt: shown.backAt }}
          layout={layout.layout}
          onRead={layout.read}
          onPress={(event, place, grab) => hands.start(event, place, true, grab)}
          wasDragged={hands.wasDragged}
          start={scene?.start}
        />
      )}
      <div {...hands.press}>
        <Shelf
          {...shown}
          box={box}
          places={places}
          live={live}
          arranged={mode === 'arrange'}
          ring={ring}
          carried={carried}
        />
      </div>
      {mode === 'arrange' && (
        <ArrangeLayer
          box={box}
          arranging={arranging}
          snapshot={shown.snapshot}
          carried={carried}
          onPress={(event, place, grab) => hands.start(event, place, false, grab)}
        />
      )}
    </>
  );
}

interface TopRowProps {
  box: Box;
  /** "Widgets" stands at the right, so the row ends before it. */
  offered: boolean;
  /** "Layouts" and the gear; `null` on the page of asked widgets. */
  buttons: Omit<Parameters<typeof LayoutsButtons>[0], 'box' | 'layouts'> | null;
  /** There is no project to name, or no board: the chip leaves its place empty. */
  bare: boolean;
  header: Omit<Parameters<typeof Header>[0], 'box'>;
  lines: LineProps;
  onWidgets: () => void;
}

/** The project and, in one row with it, what there is to say: a long name pushes the rest along. Then "Widgets". */
function TopRow({ box, offered, buttons, bare, header, lines, onWidgets }: TopRowProps) {
  const across = box.right - box.left;
  return (
    <>
      <div
        className="dtop"
        style={{ marginLeft: box.left, maxWidth: offered ? across - HEADER_TAKEN : across, paddingTop: box.head - 62 }}
      >
        {bare ? <span className="dtop-chip" /> : <Header box={box} {...header} />}
        <Lines {...lines} />
      </div>
      {offered && <WidgetsButton box={box} onOpen={onWidgets} />}
      {buttons && <LayoutsButtons box={box} layouts={offered} {...buttons} />}
    </>
  );
}

interface Facts {
  data: HomeSnapshot | null;
  columns: HomeColumn[];
  box: Box;
  off: boolean;
  days: Period;
}

/** What the header and the ground say about the board as it is on screen. */
function useBoardFacts({ data, columns, box, off, days }: Facts) {
  const project = data?.project ?? null;
  const empty = Boolean(project) && columns.every((c) => c.total === 0);
  const older = useOlder(project?.id ?? null, empty && data?.days !== 'all', `${project?.id}/${data?.days}`);
  // the card says why it is empty, so it waits until it knows whether older tickets exist
  const nothing = empty && (data?.days === 'all' || older !== null);
  const columnsShown = shownColumns(box, columns);
  const hidden = columns.filter((c) => c.total > 0 && !columnsShown.includes(c));
  // what is on screen is the last answer: its period is the one to name
  const period = off && data ? (data.days as Period) : days;
  const otherWaits = Boolean(data?.projects.some((p) => p.id !== project?.id && p.waits > 0));
  return { older, nothing, hidden, period, otherWaits };
}

/** Whether this window is a later or a picture-only one of the desktop's: those keep the project now chosen. */
const notTheStart = (search = window.location.search) => {
  const asked = new URLSearchParams(search);
  return asked.has('again') || asked.get('desktop') === 'painting';
};

/** The project Home shows when it opens, when one was chosen for that. */
function useStartProject(settings: HomeSettings, change: (c: { project: string }) => void) {
  const first = useRef(notTheStart() ? undefined : settings.startProject);
  useEffect(() => {
    if (first.current) change({ project: first.current });
  }, [change]);
}

/** The columns as the settings want them: without Backlog when it is turned off. */
function useWanted(columns: HomeColumn[], backlog: boolean): HomeColumn[] {
  return useMemo(() => (backlog ? columns : columns.filter((c) => c.status !== 'backlog')), [columns, backlog]);
}

interface MenuProps {
  box: Box;
  layouts: ReturnType<typeof useLayouts>;
  arranging: Arrangement;
  data: HomeSnapshot | null;
  places: Parameters<typeof Shelf>[0]['places'];
  now: number;
  settings: HomeSettings;
  read: ReturnType<typeof useLayoutRead>;
  /** A layout was chosen here: with several screens it is this screen's. */
  onLayout: ReturnType<typeof useChoices>['layout'];
}

/** A proposal and "Put back" hold for the layout, the screen and the moment they were made at. */
function useDropped(layouts: ReturnType<typeof useLayouts>, mode: Mode, ratio: Box['ratio']) {
  const { clear, setKept } = layouts;
  useEffect(() => {
    if (mode !== 'closed') setKept(null);
  }, [mode, setKept]);
  useEffect(() => clear(), [ratio, clear]);
}

/** The Layouts menu with what it takes from Home. */
function Menu({ box, layouts, arranging, data, places, now, settings, read, onLayout }: MenuProps) {
  const shared = useShared(true);
  const suggested = settings.suggest !== false;
  return (
    <LayoutsMenu
      box={box}
      current={layouts.current}
      suggestion={suggested ? otherThan(layouts.current, suggestionOf(data, new Date(now).getHours(), shared)) : null}
      places={places}
      waiting={data?.questions?.length ?? 0}
      loading={read.layout === 'loading'}
      unreadable={read.layout === 'failed'}
      onRead={read.read}
      askAi={settings.askAi !== false}
      onChoose={(next) => {
        layouts.choose(next);
        onLayout(next);
      }}
      onProposal={layouts.propose}
      onArrange={() => {
        layouts.close(null);
        layouts.clear();
        arranging.enter('arrange');
      }}
      onReset={arranging.reset}
      onClose={() => layouts.close('layouts')}
      onLeft={() => layouts.close(null)}
    />
  );
}

/** The layout Claude proposed, kept or put back. */
function Proposed({ box, layouts, arranging }: Pick<MenuProps, 'box' | 'layouts' | 'arranging'>) {
  const { proposal } = layouts;
  if (!proposal) return null;
  // the focus goes back once the header is in reach again
  const done = () => {
    layouts.clear();
    layouts.close('layouts');
  };
  return (
    <Preview
      box={box}
      note={proposal.note}
      onPutBack={done}
      onKeep={() => {
        const kept = arranging.keep(proposal.places);
        done();
        // what could not be stored is said by the line that offers to try again
        if (kept.stored) layouts.setKept(kept);
      }}
    />
  );
}

/** What the gallery covers and what arranging leaves out of reach. */
const outOfReach = (covered: boolean) => (covered ? { inert: '' } : {}) as object;

interface HomeAppProps {
  movement?: Movement;
  sample?: boolean;
  scene?: Scene;
  desktop?: DesktopScene;
  staged?: StagedCall;
}

/** What says on the screen how much of a call moves. */
const DESK_CLASS: Record<Movement, string> = { full: 'desk is-live', calm: 'desk is-calm', still: 'desk' };

/** The movement on screen: `still` without a connection, when the pictures of the last reading stand. */
function useMovement(chosen: Movement, stands: boolean): Movement {
  const allowed = useStill(chosen);
  return stands ? 'still' : allowed;
}

/** What an open proposal or the settings hold back: all but their own panel. */
function heldBy(layouts: ReturnType<typeof useLayouts>) {
  const waits = layouts.proposal !== null;
  // while a proposal waits, the header's buttons look as dead as they are
  return { held_back: waits || layouts.open === 'settings', proposed: waits ? 'is-proposed' : undefined };
}

/** "Try again" for a change that did not save; `undefined` while there is none, or arranging shows its own. */
function retryOf({ mode, unsaved, retry }: Arrangement) {
  return mode === 'closed' && unsaved ? retry : undefined;
}

/** "Put back" for a layout just kept; `undefined` when there is none. */
function putBackOf({ kept, clear }: ReturnType<typeof useLayouts>) {
  if (!kept) return undefined;
  return () => {
    kept.undo();
    clear();
    document.querySelector<HTMLElement>('[data-focus="layouts"]')?.focus();
  };
}

/** The panel behind the gear, while it is open. */
function Settings({ open, ...panel }: SettingsPanelProps & { open: boolean }) {
  return open ? <SettingsPanel {...panel} /> : null;
}

/** "Home settings" opens the panel; it never closes one that is open. */
function useOpenOnAsk({ open, show }: ReturnType<typeof useLayouts>) {
  useAskedSettings(() => open !== 'settings' && show('settings'));
}

/**
 * The Home screen.
 * @param props.movement - Stands in for the chosen setting, for the page of character states.
 * @param props.staged - A state of the call drawn as given, for the page of those states; the board's own call
 *   does not run.
 * @param props.sample - The board is made up: its project is not one to keep.
 * @param props.scene - How a page of design states opens the gallery or arranging; nothing is stored then.
 * @param props.desktop - How a page of design states shows Home behind the desktop.
 */
export default function HomeApp({ movement: forced, sample = false, scene, desktop, staged }: HomeAppProps) {
  useNoSplash();
  const { status } = useBackendStatus();
  const [settings, change] = useHomeSettings();
  const gone = useCallback(() => change({ project: null }), [change]);
  const away = useAway();
  const { project: chosen, days } = settings;
  const desk = useDeskHome(desktop);
  const { screens, fresh, unsure, restored, several } = useScreenHome();
  // a screen with only the painting shows nothing of the board; Settings on a new one needs the projects
  const [setting, setSetting] = useState(false);
  const painting = desk.painting || unsure;
  // the painting and not the board: a page that only paints, or a screen nobody has set up
  const bare = painting || fresh !== null;
  const wanted = status === 'ready' && !painting && (!fresh || setting);
  const reading = useSnapshot({ project: chosen, days, since: away?.since }, wanted, gone, desk.pace);
  const { data, state } = reading;
  const windowBox = useBox();
  const layouts = useLayouts(settings);
  const { current } = layouts;
  const open = layouts.open === 'settings';
  useEffect(() => setSetting(open), [open]);
  useOpenOnAsk(layouts);
  const choices = useChoices(settings, change, several);
  const elsewhere = useAsking(data, screens.view);
  const defaults = placesOf(current, windowBox.ratio, designCols(windowBox.ratio));
  const stored = settings.own?.[current]?.[ratioKey(windowBox.ratio)];
  const box = boxFor(windowBox, current, layouts.proposal?.places ?? stored ?? defaults);
  const { board } = KINDS[current];
  useStartProject(settings, change);
  const movement = useMovement(forced ?? settings.movement, state === 'offline' || desk.still);
  // nothing but a character moves by itself with "Calm"
  const still = movement !== 'full';
  // the call is a character's own doing: it runs in once with "Calm" too
  const deskClass = DESK_CLASS[movement];
  const chosenPainting = paintingOf(settings.background);
  const cast = useCastLog(data, movement, reading.answers);
  const now = useNow(data);
  const { opening, ask } = useAsk();
  useKeepProject(settings.project, sample ? undefined : data?.project?.id, change);

  const project = data?.project ?? null;
  const question = `${project?.id}/${data?.days}`;
  const off = state === 'offline';
  const held = useHeld(data?.columns ?? NO_COLUMNS, question, off);
  const showNow = useFocusBoard(held.showNow);
  const appShows = useSyncExternalStore(onStorage, appProject);
  const asked = placesAsked(window.location.search, box.cols, box.ratio === '9x16' ? 4 : 3);
  const arranging = useArrange({ settings, change, box, snapshot: data, sample: scene, layout: current, defaults });
  const places = filled(asked ?? layouts.proposal?.places ?? arranging.places, data);
  useDropped(layouts, arranging.mode, windowBox.ratio);
  const rows = shelfRows(box, rowsAsked(box, places));
  const hands = useHands(box, arranging, asked !== null);
  const layout = useLayoutRead(reading, scene);
  const { mode } = arranging;
  const live = useCall({
    // a made-up board calls nobody
    snapshot: sample ? null : data,
    offline: off,
    away: desk.away,
    elsewhere,
    // nothing comes over what stands open either
    dragging: hands.carried !== null || mode !== 'closed' || layouts.open !== null,
    open: (projectId, ticket) => ask({ command: 'open-ticket', project: projectId, ticket }),
  });
  const called = staged ? { ...live, ...staged, holding: staged.holding ?? false, quiet: false } : live;
  const here = useMemo(() => ({ ...cast, calls: called.cards }), [cast, called.cards]);

  const boardState = boardStateOf(reading);
  const noProject = Boolean(data && !project);
  const offered = !noProject && !asked;
  const { held_back, proposed } = heldBy(layouts);
  const covered = outOfReach(mode !== 'closed' || held_back);
  const columns = useWanted(held.columns, settings.backlog !== false);
  const facts = useBoardFacts({ data, columns, box, off, days: settings.days });
  const { older, nothing, period, otherWaits } = facts;
  // without a board no column is missing from it
  const hidden = board ? facts.hidden : [];
  const empty = board && nothing;

  // one key, so that the panel stays as it is when its screen gets set up and the board comes under it
  const panel = (
    <Settings
      key="settings"
      open={open}
      settings={settings}
      change={change}
      projects={data?.projects ?? []}
      loading={layout.layout === 'loading'}
      unreadable={layout.layout === 'failed'}
      onRead={layout.read}
      onDone={() => layouts.close('gear')}
      // a screen nobody has set up draws no ticket, also not in the small picture of the lock screen
      lock={{ box, snapshot: fresh ? null : data, now, off }}
      screens={screens}
    />
  );

  if (bare) {
    return (
      <CastContext.Provider value={here}>
        <PaintingContext.Provider value={chosenPainting}>
          <main className={deskClass} style={deskStyle(box)} data-painting={chosenPainting}>
            <Painting box={box} />
            {!painting && fresh && screens.view && (
              <NewScreen
                view={screens.view}
                screen={fresh}
                inset={fresh.inset / box.zoom}
                settings={open}
                onSetUp={() => layouts.show('settings')}
                onAnswer={screens.answer}
              />
            )}
            {!painting && panel}
          </main>
        </PaintingContext.Provider>
      </CastContext.Provider>
    );
  }

  return (
    <CastContext.Provider value={here}>
      <PaintingContext.Provider value={chosenPainting}>
        <main className={deskClass} style={deskStyle(box)} data-painting={chosenPainting}>
          <Painting box={box} />
          {desk.role && (
            <DesktopLine
              left={box.left}
              middle={desk.underIcons}
              view={lineView(desk.view, screens.view)}
              lost={desk.link !== undefined || state === 'offline'}
              offline={desk.link === 'offline'}
              onRetry={reading.retry}
            />
          )}
          {mode !== 'arrange' && (
            <div className={proposed} {...covered}>
              <TopRow
                box={box}
                offered={offered}
                buttons={
                  asked
                    ? null
                    : {
                        open: layouts.open === 'layouts',
                        onLayouts: () => layouts.show('layouts'),
                        onSettings: () => layouts.show('settings'),
                      }
                }
                bare={noProject || boardState === 'failed' || !board}
                header={{
                  project,
                  projects: data?.projects ?? [],
                  days: period,
                  quiet: off || opening !== null,
                  off,
                  hidden,
                  onColumn: (status) => ask({ command: 'open-column', project: project?.id ?? '', status }),
                  onProject: choices.project,
                  onDays: (days) => change({ days }),
                }}
                lines={{
                  reading,
                  opening,
                  otherWaits,
                  waiting: held.waiting,
                  pointer: held.pointer,
                  hold: held.handlers,
                  onShowNow: showNow,
                  onSave: retryOf(arranging),
                  onKeptBack: putBackOf(layouts),
                  desktop: desk.role !== null,
                }}
                onWidgets={() => arranging.enter('gallery')}
              />
            </div>
          )}
          {noProject && <NoProject box={box} off={off} onAdd={() => ask({ command: 'new-project' })} />}
          <div className={mode === 'arrange' ? 'dimmed' : undefined} {...covered}>
            {project && empty && (
              <Nothing
                box={box}
                days={period}
                project={project.name}
                older={older}
                off={off}
                onShowAll={() => change({ days: 'all' })}
                onNewTicket={() => ask({ command: 'new-ticket', project: project.id })}
              />
            )}
            {board && !noProject && !empty && !desk.starting && (
              <BoardArea
                data={data}
                held={held.handlers}
                // a card whose question was put off brings it in front
                ask={(action) => {
                  if (action.command !== 'open-ticket' || !called.takeCard(action.ticket)) ask(action);
                }}
                box={box}
                columns={columns}
                state={boardState}
                rows={rows}
                now={now}
                off={off}
                question={question}
                still={still}
              />
            )}
          </div>
          {!noProject && !desk.starting && (
            <div {...outOfReach(held_back)}>
              <WidgetsArea
                box={box}
                arranging={arranging}
                hands={hands}
                places={places}
                shown={{
                  snapshot: notAnsweredHere(data, called.answeredHere, called.justAnswered),
                  later: called.putOffIds,
                  // "Your turn" counts what a call asks; "1 waits for later" is still the call while nothing else is asked
                  called:
                    called.holding ||
                    // also while the caller still runs in, and while a list of the call is open
                    called.view.caller !== null ||
                    called.panel !== null ||
                    called.view.card !== null ||
                    called.view.row.length > 0 ||
                    (called.view.calm?.again === true && called.onlyPutOff),
                  state: boardState,
                  now,
                  off,
                  backAt: away?.backAt,
                  otherProject: otherThanApps(project, appShows),
                  ask,
                  retry: reading.retry,
                }}
                layout={layout}
                live={!still}
                scene={scene}
              />
            </div>
          )}
          {board && !noProject && !empty && !desk.starting && data && mode !== 'arrange' && (
            <div {...outOfReach(held_back)}>
              <RestingTeams
                box={box}
                snapshot={data}
                columns={columns}
                places={places}
                rows={rows}
                off={off}
                ask={ask}
              />
            </div>
          )}
          {!noProject && !desk.starting && (
            <div {...outOfReach(held_back)}>
              <CallStage
                view={called.view}
                panel={called.panel}
                room={{ width: box.width, height: box.height, head: box.head }}
                actions={called.actions}
                quiet={called.quiet}
                look={staged?.look}
              />
            </div>
          )}
          {layouts.open === 'layouts' && mode === 'closed' && (
            <Menu
              box={box}
              layouts={layouts}
              arranging={arranging}
              data={data}
              places={places}
              now={now}
              settings={settings}
              read={layout}
              onLayout={choices.layout}
            />
          )}
          <Proposed box={box} layouts={layouts} arranging={arranging} />
          {panel}
          {restored && <SetupBack />}
        </main>
      </PaintingContext.Provider>
    </CastContext.Provider>
  );
}
