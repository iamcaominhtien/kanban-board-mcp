/** Who waits: the first with its question, up to three more beside it, all one row (`CallLock`). */
import { Character } from '../characters/Character';
import type { Box } from '../layout';
import { placeRow, rowsOf } from './place';
import type { Waiter } from './waiting';
import { Layer } from './Layer';

const FACES = 3;
const BANNER = 756;
const FACE = 140;
/** How far the top of the row stands above the foot. */
const ROW_UP = 252;

interface Row {
  faces: Waiter[];
  /** How many more wait than have a face. */
  more: number;
  widths: number[];
}

function rowOf(waiters: readonly Waiter[]): Row {
  const rest = waiters.slice(1);
  const faces = rest.length > FACES ? rest.slice(0, FACES - 1) : rest;
  const more = rest.length - faces.length;
  const widths = [BANNER, ...faces.map(() => FACE), ...(more ? [FACE] : [])];
  return { faces, more, widths };
}

/** How far the counts of the look Numbers stand above their usual row while somebody waits. */
export function liftOver(box: Box, waiters: readonly Waiter[]): number {
  const places = placeRow(box, rowOf(waiters).widths, box.height - ROW_UP);
  return box.height - 72 - Math.min(...places.map((p) => p.y));
}

/** How many rows the question and the faces take. */
export const askRows = (box: Box, waiters: readonly Waiter[]): number => rowsOf(box, rowOf(waiters).widths);

export interface AsksProps {
  box: Box;
  waiters: readonly Waiter[];
  /** Titles are hidden: who waits, not what. */
  hidden: boolean;
  /** The saved picture has no running time. */
  timeless?: boolean;
}

/** Who waits: the first with its question, the others beside it. With `hidden` nothing is said of the question. */
export function Asks({ box, waiters, hidden, timeless = false }: AsksProps) {
  const [first] = waiters;
  const { faces, more, widths } = rowOf(waiters);
  const places = placeRow(box, widths, box.height - ROW_UP);
  const at = (i: number) => ({ left: places[i].x, top: places[i].y });
  return (
    <Layer name="lock-row">
      <div className="lock-asks" style={at(0)}>
        <Character
          role={first.role}
          team={first.team}
          state="ask"
          size={214}
          subject={first.subject}
          spoken
          tip={false}
        />
        <div className="lock-asks-head">
          <span>{`${first.who} ${hidden ? 'waits' : 'asks'}`}</span>
          {!hidden && !timeless && first.age && <span>{first.age}</span>}
        </div>
        {!hidden && <p className="lock-asks-text">{first.text}</p>}
        <p className="lock-asks-foot">Unlock to answer. Home opens on it.</p>
      </div>
      {faces.map((w, i) => (
        <div key={w.id} className={w.calm ? 'lock-face is-news' : 'lock-face'} style={at(i + 1)}>
          <Character
            role={w.role}
            team={w.team}
            state={w.news ? 'done' : 'ask'}
            size={96}
            subject={w.subject}
            spoken
            tip={false}
          />
          <span>{w.tag}</span>
        </div>
      ))}
      {more > 0 && (
        <div className="lock-face" style={at(widths.length - 1)}>
          <span>{`+${more} wait`}</span>
        </div>
      )}
    </Layer>
  );
}
