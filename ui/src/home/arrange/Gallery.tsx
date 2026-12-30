/**
 * The gallery over the top of Home (`design/detail/gallery.md`): the categories, a field to find a widget, and each
 * widget with its picture, its sizes and "Add" or "Take off". It is no window: Tab goes on into Home's widgets.
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { fits, keyOf, slot, type Box, type Place, type WidgetSize } from '../layout';
import { useLeave } from '../useLeave';
import { usePainting } from '../paint/context';
import type { PaintingId } from '../paint/paintings';
import { widgetOf } from '../widgets';
import type { WidgetKind } from '../widgets/types';
import {
  aboutIn,
  CATEGORIES,
  inCategory,
  matching,
  reasonFor,
  type CategoryId,
  type Item,
  type Times,
} from './catalog';
import { choicesFor } from './choices';
import { Picture, pictureOf, type Shown } from './Picture';
import { Question } from './Question';
import { nameOf, type Arrangement, type Note } from './useArrange';

/** Where the gallery starts, its height at most, and the gap between Home's squares. */
const TOP = 24;
const TALLEST = 578;
/** Under this it would show no widget whole. */
const SHORTEST = 240;
const GAP = 14;

const written = (size: WidgetSize) => size.replace('x', ' × ');

/** The gallery ends above the shelf, so that a picture can be dragged down onto it. */
export function galleryHeight(box: Box, places: readonly Place[]): number {
  const tops = places.filter((p) => fits(box, p) && widgetOf(p.id)).map((p) => slot(box, p)[1]);
  const above = Math.min(...tops) - TOP - GAP;
  return Math.max(SHORTEST, Math.min(box.height - 240, TALLEST, above));
}

/** How a page of design states opens the gallery. */
export interface GalleryStart {
  category?: CategoryId;
  query?: string;
  picks?: Record<string, WidgetSize>;
  /**
   * "Show all again" has the focus, as the design draws a search without a match. While someone types, the focus stays
   * in the field.
   */
  showAllFocused?: boolean;
  /** A category drawn as under the pointer, held down or reached by Tab. */
  look?: { category: CategoryId; name: 'is-hover' | 'is-pressed' | 'is-tabbed' };
}

export interface GalleryProps {
  box: Box;
  arranging: Arrangement;
  shown: Shown;
  times: Times;
  /** The layout is being read, or could not be. */
  layout: 'loading' | 'failed' | 'ready';
  onRead: () => void;
  onPress: (event: PointerEvent, place: Place, grab: [number, number]) => void;
  wasDragged: () => boolean;
  start?: GalleryStart;
}

interface ItemProps extends Pick<GalleryProps, 'arranging' | 'shown' | 'onPress' | 'wasDragged'> {
  kind: WidgetKind;
  words: string;
  pick: WidgetSize | undefined;
  onPick: (size: WidgetSize) => void;
}

/** One widget: its picture, its name, why it is there, its sizes and the button that adds or takes it off. */
function GalleryItem({ kind, words, pick, onPick, arranging, shown, onPress, wasDragged }: ItemProps) {
  const there = arranging.places.filter((p) => p.id === kind.id);
  const on = there.length > 0;
  // of two about different tickets or columns, the buttons are about the one added last, as "Take off" is
  const last = there[there.length - 1];
  const size = (on ? last.size : pick) ?? kind.sizes[0];
  const picture = pictureOf(size);
  const box = { width: Math.round(picture.width * picture.scale), height: Math.round(picture.height * picture.scale) };
  const choose = (next: WidgetSize) => {
    onPick(next);
    if (on && next !== size) arranging.setSize(keyOf(last), next, false);
  };
  return (
    <div className="gal-item">
      <div className="gal-stage">
        <Picture kind={kind} size={size} shown={shown} />
        <button
          type="button"
          className="gal-prev"
          style={box}
          aria-label={`Drag ${kind.name}, ${written(size)}, to its place`}
          // carried by its middle
          onPointerDown={(e) =>
            onPress(e, { id: kind.id, size, col: 0, row: 0 }, [picture.width / 2, picture.height / 2])
          }
          onClick={() => !wasDragged() && arranging.addWidget(kind.id, size)}
        />
      </div>
      <span className="gal-name">{kind.name}</span>
      <span className="gal-why">{words}</span>
      <span className="btns">
        {kind.sizes.map((s) => (
          <button
            key={s}
            type="button"
            className="size"
            aria-pressed={s === size}
            aria-label={`${kind.name}, ${written(s)}`}
            onClick={() => choose(s)}
          >
            {written(s)}
          </button>
        ))}
        <button
          type="button"
          className={on ? 'bt bt-sand' : 'bt'}
          data-focus={`add:${kind.id}`}
          aria-label={on ? `Take off ${kind.name}` : `Add ${kind.name}, ${written(size)}`}
          onClick={() => (on ? arranging.takeOff(kind.id) : arranging.addWidget(kind.id, size))}
        >
          {on ? 'Take off' : 'Add'}
        </button>
      </span>
    </div>
  );
}

/** What the gallery has to say: a question, a failure with "Try again", or a line. */
function GalleryLine({ note, arranging, shown }: { note: Note; arranging: Arrangement; shown: Shown }) {
  const { ask } = note;
  if (ask) {
    return (
      <Question
        className="line line-wrap"
        words={ask.id === 'ticket' ? 'Which ticket?' : 'Which column?'}
        choices={choicesFor(ask.id, shown.snapshot, arranging.places)}
        onChoose={(choice) => arranging.choose(ask, choice)}
      />
    );
  }
  if (!note.text) return null;
  if (!note.bad) {
    return (
      <output className="line">
        <span className="grow">{note.text}</span>
      </output>
    );
  }
  return (
    <div className="line line-bad" role="alert">
      <span className="grow">{note.text}</span>
      {note.retry && <RetryButton retry={arranging.retry} />}
    </div>
  );
}

/** "Try again" of a failure: it has the focus. */
export function RetryButton({ retry }: { retry: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
  }, []);
  return (
    <button ref={button} type="button" className="bt bt-sand" data-focus="retry" onClick={retry}>
      Try again
    </button>
  );
}

/** The layout on this computer could not be read. */
function Unread({ onRead }: { onRead: () => void }) {
  return (
    <div className="line line-bad" role="alert">
      <span className="grow">Couldn't read your layout.</span>
      <RetryButton retry={onRead} />
    </div>
  );
}

export const loading = (
  <output className="gal-loading">
    <span className="wg-skel" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
    <span className="sr">Loading</span>
  </output>
);

/** What a widget's line says: why it is offered now, on "For you now" and in a search, else what it is. */
function wordsOf(item: Item, offered: boolean, shown: Shown, times: Times, painting: PaintingId): string {
  return (offered && reasonFor(item.id, shown.snapshot, times)) || aboutIn(item, painting);
}

/** The gallery: its categories and find field at the left, the widgets of the chosen category at the right. */
export function Gallery(props: GalleryProps) {
  const { box, arranging, shown, times, layout, start } = props;
  const painting = usePainting();
  const [category, setCategory] = useState<CategoryId>(start?.category ?? 'now');
  const [query, setQuery] = useState(start?.query ?? '');
  const [picks, setPicks] = useState<Record<string, WidgetSize>>(start?.picks ?? {});
  const root = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useLeave(root);

  const ready = layout === 'ready';
  const searching = query.trim() !== '';
  let items: Item[] = [];
  if (ready) items = searching ? matching(query, nameOf, painting) : inCategory(category, shown.snapshot, times);
  const title = searching ? `Found ${items.length}` : CATEGORIES.find(([id]) => id === category)?.[1];
  const offered = searching || category === 'now';
  const height = galleryHeight(box, arranging.places);

  return (
    <dialog
      open
      ref={root}
      className="panel gallery"
      aria-label="Widgets"
      style={{ left: box.left, width: box.right - box.left, height }}
    >
      <div className="gal-side">
        <h2 className="panel-title">Widgets</h2>
        <input
          ref={field}
          className="field"
          data-focus="find"
          aria-label="Find a widget"
          placeholder="Find a widget"
          aria-describedby="gal-keys"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className="sr" id="gal-keys">
          Tab goes through categories and widgets. Enter on a picture adds it. Escape closes.
        </span>
        {CATEGORIES.map(([id, name]) => (
          <button
            key={id}
            type="button"
            className={start?.look?.category === id ? `cat ${start.look.name}` : 'cat'}
            aria-pressed={id === category}
            // typing goes on after a click: the field keeps the focus
            onMouseDown={(e) => document.activeElement === field.current && e.preventDefault()}
            onClick={() => {
              setCategory(id);
              setQuery('');
            }}
          >
            <span>{name}</span>
            <span>{inCategory(id, shown.snapshot, times).length}</span>
          </button>
        ))}
      </div>
      <div className="gal-main">
        <div className="panel-head">
          <div>
            <h3 className="gal-title">{title}</h3>
            <p className="gal-why">Drag one down to its place, or press Add.</p>
          </div>
          <span className="btns">
            <button type="button" className="bt bt-sand" onClick={() => arranging.enter('arrange')}>
              Arrange
            </button>
            <button type="button" className="bt" onClick={arranging.done}>
              Done
            </button>
          </span>
        </div>
        {layout === 'failed' && (
          <Unread
            onRead={() => {
              props.onRead();
              // its button goes with the failure
              field.current?.focus();
            }}
          />
        )}
        {layout === 'loading' && loading}
        {arranging.note && <GalleryLine note={arranging.note} arranging={arranging} shown={shown} />}
        <div className="gal-grid" key={searching ? `find ${items.length}` : category}>
          {items.map((item) => {
            const kind = widgetOf(item.id);
            if (!kind) return null;
            return (
              <GalleryItem
                key={item.id}
                kind={kind}
                words={wordsOf(item, offered, shown, times, painting)}
                pick={picks[item.id]}
                onPick={(size) => setPicks((p) => ({ ...p, [item.id]: size }))}
                arranging={arranging}
                shown={shown}
                onPress={props.onPress}
                wasDragged={props.wasDragged}
              />
            );
          })}
          {ready && searching && !items.length && (
            <div className="gal-none">
              <b>No widget matches “{query.trim()}”</b>
              <p className="ask-line">Try a word such as review, tokens or people.</p>
              <div className="btns">
                <button
                  type="button"
                  className="bt"
                  autoFocus={start?.showAllFocused}
                  onClick={() => {
                    setQuery('');
                    field.current?.focus();
                  }}
                >
                  Show all again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
