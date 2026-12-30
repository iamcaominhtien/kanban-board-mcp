/** The lock screen page: the clock, the board to look at, who waits, and room for the system's password field. */
import { useMemo, useRef, type CSSProperties } from 'react';
import '../assets/fonts/fonts.css';
import { Board } from '../Board';
import type { CardView } from '../cards';
import { deskStyle } from '../desk';
import '../home.css';
import { shownColumns, type Box } from '../layout';
import { Painting } from '../Painting';
import { PaintingContext, usePainting } from '../paint/context';
import { paintingOf } from '../paint/paintings';
import '../tokens.css';
import type { HomeSnapshot, HomeTicket } from '../types';
import type { Reading } from '../useSnapshot';
import { SavedContext } from '../widgets/Widget';
import { Asks, askRows, liftOver } from './Asks';
import './lock.css';
import { NUMBER_WIDGETS, widgetsOf, type LockPrefs, type LockShow, type LockTitles } from './prefs';
import { useLeave } from '../useLeave';
import { Layer } from './Layer';
import { rowsOf } from './place';
import { withoutTimes, withoutTitles } from './redact';
import { nobodyWorks, waitersOf, type Waiter } from './waiting';
import { Rest, WidgetRow, widthsOf } from './Widgets';
import { dateOf, lockCard, timeOf } from './words';

/** The clock of each ratio: its look and where its box starts. */
const CLOCKS = {
  '16x10': ['', 40],
  '16x9': [' is-wide', 44],
  '21x9': [' is-wide', 44],
  '9x16': [' is-upright', 166],
} as const;

const NO_REVIEWS: ReadonlySet<string> = new Set();

/** How much higher the cards end under a question, whose character stands above it, or under two rows. */
const FACE_ROOM = 40;
/** How much higher they end above one row of widgets, which stands higher here than on Home. */
const ROW_ROOM = 34;

export interface LockViewProps {
  box: Box;
  data: HomeSnapshot | null;
  state: Reading['state'];
  /** When the last good answer was, for "as of". */
  since: number | null;
  now: number;
  prefs: LockPrefs & { show: LockShow; titles: LockTitles };
  /** All the project's tickets, however old, when the period shows none; `null` while that is not known. */
  older?: number | null;
  /** The reviews there were when the screen was locked: those that came later are news. */
  seen?: ReadonlySet<string>;
  /** Leaves Backlog out, as Home does. */
  backlog?: boolean;
  /** The characters move. */
  lively?: boolean;
  /** A picture that stays: no clock, no running time, no password field. */
  saved?: boolean;
  /** The small one in Settings: unscaled, and not the page's main content. */
  preview?: boolean;
  /** The stored name of the painting; The Starry Night when it is missing or not known. */
  background?: string;
}

/** Where the column heads stand: higher while a question stands under the board. */
function headOf(box: Box, asks: boolean): number {
  if (box.ratio === '9x16') return asks ? box.head : Math.max(box.head, box.height - 1184);
  // below the date also in a low window
  return Math.max(212, box.height - (asks ? 778 : 722));
}

function AsOf({ at }: { at: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLeave(ref);
  return <span ref={ref} className="lock-asof">{` · as of ${timeOf(at)}`}</span>;
}

function Clock({ box, now, asOf, head }: { box: Box; now: number; asOf: number | null; head: number }) {
  const [look, top] = CLOCKS[box.ratio];
  const painting = usePainting();
  // on a wide screen the white roses of the garden stand in the middle: its clock stands left of them
  const aside = painting === 'garden' && (box.ratio === '16x9' || box.ratio === '21x9');
  const style: CSSProperties = {
    left: Math.round(box.width * (aside ? 0.22 : 0.5)) - 170,
    top: box.ratio === '9x16' ? Math.min(top, head - 240) : top,
  };
  // a 12-hour time says AM or PM small beside it, so that the clock stays one line
  const [digits, period] = timeOf(now).split(/\s/);
  return (
    <div className={`lock-time${look}`} style={style}>
      {/* a new minute comes up into place */}
      <span key={timeOf(now)} className="lock-clock">
        {digits}
        {period && <small className="lock-period"> {period}</small>}
      </span>
      <span className="lock-date">
        {dateOf(now)}
        {asOf !== null && <AsOf at={asOf} />}
      </span>
    </div>
  );
}

interface LockBoardProps {
  box: Box;
  data: HomeSnapshot;
  now: number;
  asks: boolean;
  /** The rows of widgets, or of the question and faces, under the columns. */
  rows: number;
  hidden: boolean;
  backlog: boolean;
}

/** The columns of Home's project in the middle of the screen, with the words of a locked screen. */
function LockBoard({ box, data, now, asks, rows, hidden, backlog }: LockBoardProps) {
  const columns = backlog ? data.columns : data.columns.filter((c) => c.status !== 'backlog');
  const count = shownColumns(box, columns).length;
  const upright = box.ratio === '9x16';
  const dx = upright ? 0 : Math.round((box.width - (count * 308 - 14)) / 2) - box.left;
  const reviews = useMemo(() => new Set(data.reviews.map((r) => r.key)), [data.reviews]);
  const words = (card: CardView, ticket: HomeTicket) => lockCard(card, ticket, { now, asks, hidden });
  return (
    <Layer name="lock-board" style={{ left: dx }}>
      <Board
        locked
        box={{ ...box, head: headOf(box, asks), height: box.height - (asks || rows > 1 ? FACE_ROOM : ROW_ROOM) }}
        columns={columns}
        reviews={reviews}
        rows={rows}
        state="ready"
        now={now}
        off={false}
        question={`${data.project?.id}/${data.days}`}
        words={words}
        onOpenTicket={() => undefined}
        onOpenColumn={() => undefined}
      />
    </Layer>
  );
}

/** Why a project that is there shows no card at all. */
function emptyWords(days: HomeSnapshot['days'], older: number | null): string {
  if (days === 'all' || older === 0) return 'This project has no tickets.';
  return days === 1 ? 'Nothing changed today' : `Nothing changed in ${days} days`;
}

/** Whether the counts have something to say: a question of any asker, or something to review or overdue. */
function somethingWaits(data: HomeSnapshot): boolean {
  const open = (data.questions ?? []).some((q) => q.state === 'open');
  return open || data.reviews.length > 0 || Boolean(data.overdue?.length);
}

/** What stands on the painting when there is no board to show; `''` when there is one, or somebody asks. */
function noteOf(data: HomeSnapshot | null, state: Reading['state'], asks: boolean, older: number | null): string {
  if (!data) return state === 'failed' ? "Couldn't read the board." : 'Reading the board…';
  if (!data.project) return 'No project yet.';
  if (asks || data.columns.some((c) => c.total > 0)) return '';
  // a project with work at hand but no card in the period is not an empty one
  return emptyWords(data.days, older);
}

interface BodyProps {
  props: LockViewProps;
  data: HomeSnapshot;
  waiters: Waiter[];
  backlog: boolean;
}

/** What the look chosen puts between the clock and the password field. */
function Body({ props, data, waiters, backlog }: BodyProps) {
  const { box, now, prefs } = props;
  const asks = waiters.length > 0;
  if (prefs.show === 'picture') return null;
  // the small picture in Settings shows the look that is chosen, also while nobody works
  if (!asks && !props.preview && nobodyWorks(data)) return <Rest box={box} snapshot={data} now={now} />;
  if (prefs.show === 'numbers') {
    const lift = asks ? liftOver(box, waiters) : 0;
    return <WidgetRow box={box} picks={NUMBER_WIDGETS} snapshot={data} now={now} lift={lift} />;
  }
  const hidden = prefs.titles === 'hidden';
  const picks = widgetsOf(prefs, box.width);
  const rows = asks ? askRows(box, waiters) : rowsOf(box, widthsOf(picks));
  return (
    <>
      <LockBoard box={box} data={data} now={now} asks={asks} rows={rows || 1} hidden={hidden} backlog={backlog} />
      {!asks && <WidgetRow box={box} picks={picks} snapshot={data} now={now} />}
    </>
  );
}

/** The lock screen drawn from one reading of the board: the page, the saved picture and the preview in Settings. */
export function LockView(props: LockViewProps) {
  const { box, state, since, now, prefs, seen = NO_REVIEWS, lively = false, saved = false, preview = false } = props;
  const { backlog = true } = props;
  const hidden = prefs.titles === 'hidden';
  // before anything is drawn from it: what has no title cannot show one, and a picture that stays has no running time
  const data = useMemo(() => {
    const titled = props.data && hidden ? withoutTitles(props.data) : props.data;
    return titled && saved ? withoutTimes(titled) : titled;
  }, [props.data, hidden, saved]);
  // the preview calls nobody, and its counts still have who waits
  const waiters = data?.project && !preview ? waitersOf(data, seen, now) : [];
  const asks = waiters.length > 0;
  const note = noteOf(data, state, asks || (data !== null && somethingWaits(data)), props.older ?? null);
  // a saved picture is drawn unscaled and scaled as a picture
  const style = saved || preview ? { ...deskStyle(box), zoom: 1 } : deskStyle(box);
  const Root = preview ? 'div' : 'main';
  const classes = ['desk lock', lively && 'is-live', saved && 'is-saved'].filter(Boolean).join(' ');
  const painting = paintingOf(props.background);
  return (
    <SavedContext.Provider value={saved}>
      <PaintingContext.Provider value={painting}>
        <Root className={classes} style={style} data-painting={painting}>
          <Painting box={box} />
          {!saved && <Clock box={box} now={now} asOf={state === 'offline' ? since : null} head={headOf(box, asks)} />}
          {saved && state === 'offline' && since !== null && (
            <div className="lock-line" style={{ top: 40 }}>{`as of ${timeOf(since)}`}</div>
          )}
          {data && !note && <Body props={props} data={data} waiters={waiters} backlog={backlog} />}
          {asks && <Asks box={box} waiters={waiters} hidden={hidden} timeless={saved} />}
          {note && (
            <div className="lock-line" style={{ top: box.height - 160 }}>
              {note}
            </div>
          )}
          {!saved && (
            <div className="lock-pass" style={{ left: Math.round(box.width / 2) - 162, top: box.height - 88 }}>
              Password, drawn by the system
            </div>
          )}
        </Root>
      </PaintingContext.Provider>
    </SavedContext.Provider>
  );
}
