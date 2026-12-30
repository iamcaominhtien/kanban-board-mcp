/** The widgets of Home as pictures, in one centred row, and the two of the quiet night (`LkRest`). */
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

/** The widgets in one centred row, `lift` pixels higher than usual. */
export function WidgetRow({ box, picks, snapshot, now, lift = 0 }: RowProps) {
  const drawn = picks.filter((p) => widgetOf(p.id));
  const places = placeRow(
    box,
    drawn.map((p) => WIDE[p.size] ?? 140),
    box.height - WIDGETS_UP - lift,
  );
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

const DAY = 86_400_000;

/** "next run at 08:00" within a day, else "next run Friday at 08:00"; `''` without one. */
export function nextRun(snapshot: HomeSnapshot, now: number): string {
  const times = (snapshot.queue ?? []).map((q) => Date.parse(q.at ?? '')).filter((at) => at >= now);
  if (!times.length) return '';
  const at = Math.min(...times);
  // within a day the time alone names one moment
  if (at - now < DAY) return `next run at ${timeOf(at)}`;
  const day = new Date(at).toLocaleDateString('en-GB', { weekday: 'long' });
  return `next run ${day} at ${timeOf(at)}`;
}

/** "Nobody is working": the quiet night and what was done today. */
export function Rest({ box, snapshot, now }: { box: Box; snapshot: HomeSnapshot; now: number }) {
  const [quiet, done] = placeRow(box, [294, 294], box.height - WIDGETS_UP);
  const next = nextRun(snapshot, now);
  return (
    <Layer name="lock-row lock-rest">
      <div className="wg wg-2x1 t-navy" style={{ left: quiet.x, top: quiet.y }}>
        <div className="wg-p">
          <Art size="2x1">{moon(62)}</Art>
          <Head>Nobody is working</Head>
          <span className="wg-b b-18 w-150">Nothing waits for you</span>
          {next && <span className="wg-s low">{next}</span>}
        </div>
      </div>
      <div className="wg wg-2x1 t-cypress" style={{ left: done.x, top: done.y }}>
        <div className="wg-p">
          <Art size="2x1">
            {STARS.map(([x, y]) => (
              <g key={`${x}-${y}`}>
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
              </g>
            ))}
          </Art>
          <span className="wg-n">{snapshot.doneToday ?? 0}</span>
          <span className="wg-b b-17 low">done today</span>
        </div>
      </div>
    </Layer>
  );
}
