/** The widgets of Home as pictures, in one centred row, and the two of the quiet night (`LkRest`). */
import { useDrawings } from '../paint/drawings';
import type { Box } from '../layout';
import { moon } from '../widgets/shelfArt';
import type { HomeSnapshot } from '../types';
import { widgetOf } from '../widgets';
import { Guard } from '../widgets/Guard';
import type { WidgetProps } from '../widgets/types';
import { Art, Head, PictureContext } from '../widgets/Widget';
import { placeRow } from './place';
import { keyOfPick, type LockPick } from './prefs';
import { timeOf } from './words';
import { Layer } from './Layer';

const WIDE: Partial<Record<LockPick['size'], number>> = { '1x1': 140, '2x1': 294, '4x1': 602 };
/** How far the top of the widgets stands above the foot. */
const WIDGETS_UP = 260;

/** What a widget of the lock screen is given: nothing in it acts. */
export const pictureProps = (snapshot: HomeSnapshot, now: number): Omit<WidgetProps, 'size'> => ({
  snapshot,
  state: 'ready',
  now,
  off: false,
  otherProject: null,
  ask: () => undefined,
  retry: () => undefined,
});

/** One small widget as a picture: nothing in it can be pressed or focused. */
export function LockWidget({ pick, snapshot, now }: { pick: LockPick; snapshot: HomeSnapshot; now: number }) {
  const kind = widgetOf(pick.id);
  if (!kind) return null;
  const Body = kind.component;
  const props = { ...pictureProps(snapshot, now), size: pick.size };
  return (
    <Guard answer={snapshot} fallback={<Body {...props} snapshot={null} state="failed" />}>
      <Body {...props} />
    </Guard>
  );
}

export interface RowProps {
  box: Box;
  picks: readonly LockPick[];
  snapshot: HomeSnapshot;
  now: number;
  /** Board pixels above the usual row: the question of somebody who waits stands there. */
  lift?: number;
}

/** The widths of the picks that can be drawn. */
export const widthsOf = (picks: readonly LockPick[]): number[] =>
  picks.filter((p) => widgetOf(p.id)).map((p) => WIDE[p.size] ?? 140);

/** The widgets in one centred row, `lift` pixels higher than usual. */
export function WidgetRow({ box, picks, snapshot, now, lift = 0 }: RowProps) {
  const drawn = picks.filter((p) => widgetOf(p.id));
  const places = placeRow(box, widthsOf(drawn), box.height - WIDGETS_UP - lift);
  return (
    <PictureContext.Provider value>
      <Layer name="lock-row lock-tiles">
        {drawn.map((pick, i) => (
          <div key={keyOfPick(pick)} className="place" style={{ left: places[i].x, top: places[i].y }}>
            <LockWidget pick={pick} snapshot={snapshot} now={now} />
          </div>
        ))}
      </Layer>
    </PictureContext.Provider>
  );
}

const STARS: readonly (readonly [number, number])[] = [
  [118, 34],
  [188, 30],
  [252, 38],
  [152, 82],
  [222, 90],
];

/** The star of The Starry Night, one of those on "done today". */
const star = (x: number, y: number) => (
  <>
    <circle
      cx={x}
      cy={y}
      r="11"
      fill="none"
      stroke="var(--yellow)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeDasharray="4 7"
    />
    <circle cx={x} cy={y} r="5" fill="var(--orange)" />
  </>
);

const DAY = 86_400_000;

/** The calendar day after the day of `now`. */
const tomorrow = (now: number): string => {
  const day = new Date(now);
  day.setDate(day.getDate() + 1);
  return day.toDateString();
};

/** "next run at 08:00" today, then "tomorrow at", within a week the day, else its date; `''` without one. */
export function nextRun(snapshot: HomeSnapshot, now: number): string {
  const times = (snapshot.queue ?? []).map((q) => Date.parse(q.at ?? '')).filter((at) => at >= now);
  if (!times.length) return '';
  const at = Math.min(...times);
  const date = new Date(at);
  if (date.toDateString() === new Date(now).toDateString()) return `next run at ${timeOf(at)}`;
  if (date.toDateString() === tomorrow(now)) return `next run tomorrow at ${timeOf(at)}`;
  // a week later the weekday would name today again
  const far = at - now >= 6 * DAY;
  const day = date.toLocaleDateString('en-GB', far ? { day: 'numeric', month: 'short' } : { weekday: 'long' });
  return `next run ${day} at ${timeOf(at)}`;
}

/** What waits for the person: a question of any asker, something to review, or something overdue. */
function waitingWords(snapshot: HomeSnapshot): string {
  const questions = (snapshot.questions ?? []).filter((q) => q.state === 'open').length;
  const reviews = snapshot.reviews.length;
  const overdue = snapshot.overdue?.length ?? 0;
  const words = [
    questions && `${questions} to answer`,
    reviews && `${reviews} to review`,
    overdue && `${overdue} overdue`,
  ].filter(Boolean);
  return words.join(', ') || 'Nothing waits for you';
}

/** "Nobody is working": the quiet night and what was done today. */
export function Rest({ box, snapshot, now }: { box: Box; snapshot: HomeSnapshot; now: number }) {
  const drawings = useDrawings();
  const [quiet, done] = placeRow(box, [294, 294], box.height - WIDGETS_UP);
  const next = nextRun(snapshot, now);
  return (
    <Layer name="lock-row lock-rest">
      <div className="wg wg-2x1 t-navy" style={{ left: quiet.x, top: quiet.y }}>
        <div className="wg-p">
          <Art size="2x1">{moon(62, undefined, drawings)}</Art>
          <Head>Nobody is working</Head>
          <span className="wg-b b-18 w-150">{waitingWords(snapshot)}</span>
          {next && <span className="wg-s low">{next}</span>}
        </div>
      </div>
      <div className="wg wg-2x1 t-cypress" style={{ left: done.x, top: done.y }}>
        <div className="wg-p">
          <Art size="2x1">
            {STARS.map(([x, y]) => (
              <g key={`${x}-${y}`}>{drawings ? drawings.small(x, y, 14) : star(x, y)}</g>
            ))}
          </Art>
          <span className="wg-n">{snapshot.doneToday ?? 0}</span>
          <span className="wg-b b-17 low">done today</span>
        </div>
      </div>
    </Layer>
  );
}
