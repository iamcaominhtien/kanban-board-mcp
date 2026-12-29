/** The columns of the board: a head and the cards that fit above the shelf. */
import { useLayoutEffect, useRef } from 'react';
import { Card } from './Card';
import { cardOf, fill } from './cards';
import { columnAt, floorOf, GAP, HALF, CELL, shownColumns, type Box } from './layout';
import { endMoves, fadeContent, hasMoved, playMoves, type Spots } from './moves';
import { reducedMotion } from './motion';
import type { HomeColumn, Status } from './types';

/** The columns a board has before its first answer. */
const EMPTY: HomeColumn[] = (
  [
    ['backlog', 'Backlog'],
    ['todo', 'To do'],
    ['in-progress', 'In progress'],
    ['review', 'Review'],
    ['testing', 'Testing'],
    ['done', 'Done'],
  ] as const
).map(([status, name]) => ({ status, name, total: 0, tickets: [] }));

export interface BoardProps {
  box: Box;
  /** The columns of the answer; ignored while loading. */
  columns: HomeColumn[];
  state: 'loading' | 'failed' | 'ready';
  reviews: ReadonlySet<string>;
  /** The rows of widgets under the columns. */
  rows: number;
  now: number;
  off: boolean;
  onOpenTicket: (key: string) => void;
  onOpenColumn: (status: Status) => void;
  /** Changes with the project and the period shown. */
  question?: string;
  /** Home stands still: the new board is there at once. */
  still?: boolean;
}

/** What a head counts: the tickets of the period, and "5 of 18" when not all of them are on screen. */
export function countOf(total: number, shown: number): string {
  return total <= shown ? String(total) : `${shown} of ${total}`;
}

/** Reads where the cards stand from the page React has just drawn. */
function spotsIn(root: HTMLElement): Spots {
  const cards = [...root.querySelectorAll<HTMLElement>('.tk[data-key]')];
  return new Map(
    cards.map((el) => {
      const whole = el.dataset.whole !== undefined;
      const spot = { el, x: Number(el.dataset.x), y: Number(el.dataset.y), height: whole ? CELL : HALF, whole };
      return [el.dataset.key as string, spot];
    }),
  );
}

/** Plays the way to each new board. The elements React keeps are the same, so their old places are kept as numbers. */
function useMoves(box: Box, question: string, still: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<{ spots: Spots; size: string; question: string } | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const spots = spotsIn(el);
    const size = `${box.ratio} ${box.width} ${box.height}`;
    const before = last.current;
    // a copy of each card as it stands now: React changes the element itself before the next comparison
    const copies = [...spots].map(([k, s]) => [k, { ...s, el: s.el.cloneNode(true) as HTMLElement }] as const);
    last.current = { spots: new Map(copies), size, question };
    if (!before) return;
    // a window of another size has other places: nothing came or went
    if (still || reducedMotion() || before.size !== size) return endMoves(el);
    if (document.visibilityState === 'hidden') return;
    if (before.question !== question) return fadeContent(el);
    // drawn again for another reason: the moves that are going go on
    if (before.spots.size && hasMoved(before.spots, spots)) playMoves(el, before.spots, spots);
  });
  return root;
}

interface ColumnProps extends Omit<BoardProps, 'columns' | 'rows' | 'question' | 'still'> {
  column: HomeColumn;
  /** Where the column stands: its place from the left and the height its cards end at. */
  index: number;
  floor: number;
}

/** A head and the cards under it. */
function Column({ box, column, index, floor, state, reviews, now, off, onOpenTicket, onOpenColumn }: ColumnProps) {
  const at = columnAt(box, index);
  const cards = column.tickets.map((t) => cardOf(t, reviews));
  const shown = fill(cards, floor - at.cards, column.status);
  const count = state === 'ready' ? countOf(column.total, shown.length) : '';
  let y = at.cards;
  return (
    <section aria-label={column.name}>
      <button
        type="button"
        className="col-head"
        style={{ left: at.x, top: at.head }}
        aria-label={count ? `${column.name}, ${count}` : column.name}
        disabled={off || state !== 'ready'}
        onClick={() => onOpenColumn(column.status)}
      >
        <b>{column.name}</b>
        <span>{count}</span>
        <i className={`bar-${column.status}`} aria-hidden="true" />
      </button>
      {state === 'loading' && <div className="tk tk-skel" style={{ left: at.x, top: at.cards }} aria-hidden="true" />}
      {shown.map(([card, whole]) => {
        const top = y;
        y += (whole ? CELL : HALF) + GAP;
        return (
          <Card key={card.key} card={card} whole={whole} x={at.x} y={top} now={now} off={off} onOpen={onOpenTicket} />
        );
      })}
    </section>
  );
}

/** The board. */
export function Board({ box, columns, rows, question = '', still = false, ...props }: BoardProps) {
  const root = useMoves(box, question, still);
  const list = props.state === 'ready' ? columns : EMPTY;
  return (
    <div ref={root}>
      {shownColumns(box, list).map((column, i) => (
        <Column key={column.status} box={box} column={column} index={i} floor={floorOf(box, i, rows)} {...props} />
      ))}
    </div>
  );
}
