/** The small drawing of a layout on its tile: the columns of the board and the widgets in their colours. */
import type { CSSProperties } from 'react';
import type { Layout } from '../settings';
import { KINDS, placesOf } from './layouts';

/** The colour of each widget on a drawing; the others are cream. */
const TONES: Record<string, string> = {
  your_turn: 'orange',
  review: 'yellow',
  overdue: 'late',
  claude_usage: 'deep',
  tokens: 'deep',
  ticket: 'work',
  checks: 'deep',
  apps: 'deep',
  open_board: 'blue',
  new_ticket: 'butter',
  day_so_far: 'deep',
  next_up: 'butter',
};

const at = (left: number, top: number, width: number, height: number): CSSProperties => ({ left, top, width, height });

/** The small drawing of a layout on its tile. */
export function Thumb({ layout }: { layout: Layout }) {
  const { board } = KINDS[layout];
  const places = placesOf(layout, '16x10', 10);
  const cards = layout === 'board-shelf' ? 3 : 4;
  return (
    <span className="thumb" aria-hidden="true">
      <b className="sun" />
      <b className="tree" />
      {board &&
        Array.from({ length: 5 * cards }, (_, i) => {
          const [x, y] = [5 + Math.floor(i / cards) * 28, 14 + (i % cards) * 14];
          return <i key={`${x} ${y}`} className="top" style={at(x, y, 24, 11)} />;
        })}
      {places.map((place) => {
        const [wide, tall] = place.size.split('x').map(Number);
        return (
          <i
            key={`${place.id}-${place.col}-${place.row}`}
            className={`t-${TONES[place.id] ?? 'cream'}`}
            style={at(3 + place.col * 14, 91 - (place.row + tall) * 13, wide * 14 - 3, tall * 13 - 3)}
          />
        );
      })}
    </span>
  );
}
