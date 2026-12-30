/** The columns of the board: a head and the cards that fit above the shelf. */
import { useLayoutEffect, useRef } from 'react';
import { Card } from './Card';
import { Tile } from './Tile';
import { MOVERS } from './characters/cast';
import { changedAt, shownState, useCast, type Cast } from './characters/stage';
import { cardOf, fill, staying, type CardView } from './cards';
import { columnAt, floorOf, GAP, HALF, CELL, shownColumns, type Box } from './layout';
import { endMoves, fadeContent, fadeRows, hasMoved, playMoves, type Spots } from './moves';
import { reducedMotion } from './motion';
import type { HomeColumn, HomeTicket, Status } from './types';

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
  /** The lock screen: the board is a picture to look at. */
  locked?: boolean;
  /** Changes what a card says, for the lock screen. */
  words?: (card: CardView, ticket: HomeTicket) => CardView;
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
function useMoves(box: Box, rows: number, question: string, still: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<{ spots: Spots; size: string; rows: number; question: string } | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const spots = spotsIn(el);
    const size = `${box.ratio} ${box.width} ${box.height}`;
    const before = last.current;
    // a copy of each card as it stands now: React changes the element itself before the next comparison
    const copies = [...spots].map(([k, s]) => [k, { ...s, el: s.el.cloneNode(true) as HTMLElement }] as const);
    last.current = { spots: new Map(copies), size, rows, question };
    if (!before) return;
    // a window of another size has other places: nothing came or went
    if (still || reducedMotion() || before.size !== size) return endMoves(el);
    if (document.visibilityState === 'hidden') return;
    if (before.question !== question) return fadeContent(el);
    if (before.rows !== rows) return fadeRows(el, before.spots, spots);
    // drawn again for another reason: the moves that are going go on
    if (before.spots.size && hasMoved(before.spots, spots)) playMoves(el, before.spots, spots);
  });
  return root;
}

/** The card with its character as it is drawn now: one that cheers gets a whole card, like one at work. */
function dressed(card: CardView, cast: Cast): CardView {
  if (!card.cast) return card;
  // the cards can be held under the pointer; the log follows the newest reading
  const seen = cast.log.get(`ticket:${card.key}`);
  const state = cast.calls?.get(card.key)?.state ?? shownState(seen?.state ?? card.cast.state, seen, cast.now);
  const role = seen?.role ?? card.cast.role;
  return { ...card, grows: card.grows || state === 'done', cast: { ...card.cast, role, state } };
}

/** The columns on screen with the room each has, and which cards keep a whole one. */
export function laidOut(
  box: Box,
  list: HomeColumn[],
  rows: number,
  reviews: ReadonlySet<string>,
  cast: Cast,
  words: BoardProps['words'] = (card) => card,
) {
  const drawn = shownColumns(box, list).map((column, i) => ({
    column,
    cards: column.tickets.map((t) => dressed(words(cardOf(t, reviews), t), cast)),
    floor: floorOf(box, i, rows),
    room: floorOf(box, i, rows) - columnAt(box, i).cards,
    status: column.status,
  }));
  return { drawn, stay: staying(drawn, changedAt(cast.log), MOVERS) };
}

/** How far the words on pointing reach past a card: the space beside it and their widest (`tokens.css`). */
const TIP_REACH = 14 + 280;

interface ColumnProps extends Omit<BoardProps, 'columns' | 'rows' | 'question' | 'still' | 'reviews' | 'words'> {
  column: HomeColumn;
  cards: CardView[];
  stay: ReadonlySet<string>;
  /** Where the column stands: its place from the left and the height its cards end at. */
  index: number;
  floor: number;
}

/** A head and the cards under it. */
function Column(props: ColumnProps) {
  const { box, column, cards, stay, index, floor, state, now, off, onOpenTicket, onOpenColumn, locked } = props;
  const at = columnAt(box, index);
  // an upright window has two rows of columns, so the side follows the place and not the column's number
  const tipLeft = at.x + CELL * 2 + GAP + TIP_REACH > box.width;
  // a locked board is a picture: no card is kept whole for having just moved, so the upper ones stay whole
  const shown = fill(cards, floor - at.cards, column.status, locked ? undefined : stay);
  const count = state === 'ready' ? countOf(column.total, shown.length) : '';
  let y = at.cards;
  return (
    <section aria-label={column.name}>
      <Tile
        locked={locked}
        className="col-head"
        style={{ left: at.x, top: at.head }}
        aria-label={count ? `${column.name}, ${count}` : column.name}
        disabled={off || state !== 'ready'}
        onClick={() => onOpenColumn(column.status)}
      >
        <b>{column.name}</b>
        <span>{count}</span>
        <i className={`bar-${column.status}`} aria-hidden="true" />
      </Tile>
      {state === 'loading' && <div className="tk tk-skel" style={{ left: at.x, top: at.cards }} aria-hidden="true" />}
      {shown.map(([card, whole]) => {
        const top = y;
        y += (whole ? CELL : HALF) + GAP;
        return (
          <Card
            key={card.key}
            card={card}
            whole={whole}
            x={at.x}
            y={top}
            now={now}
            off={off}
            onOpen={onOpenTicket}
            tipLeft={tipLeft}
            locked={locked}
          />
        );
      })}
    </section>
  );
}

/** The board. */
export function Board({ box, columns, rows, reviews, question = '', still = false, words, ...props }: BoardProps) {
  const root = useMoves(box, rows, question, still);
  const cast = useCast();
  const list = props.state === 'ready' ? columns : EMPTY;
  const { drawn, stay } = laidOut(box, list, rows, reviews, cast, words);
  return (
    <div ref={root}>
      {drawn.map(({ column, cards, floor }, i) => (
        <Column
          key={column.status}
          box={box}
          column={column}
          cards={cards}
          stay={stay}
          index={i}
          floor={floor}
          {...props}
        />
      ))}
    </div>
  );
}
