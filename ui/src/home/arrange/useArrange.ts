/**
 * The state of the gallery and of arranging: what is shown, every step with the line it says, the last 20 steps to take
 * back, and what "Put back" returns to. Every finished step is stored.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  designCols,
  fits,
  keyOf,
  mostRows,
  rowsAsked,
  shelfRows,
  type Box,
  type Place,
  type WidgetSize,
} from '../layout';
import { filled } from '../layouts/filled';
import { defaultPlaces } from '../places';
import { ratioKey, type HomeSettings, type Layout } from '../settings';
import type { HomeSnapshot } from '../types';
import { widgetOf } from '../widgets';
import { choicesFor, type Choice } from './choices';
import type { GalleryStart } from './Gallery';
import {
  add,
  dims,
  inside,
  nudge,
  resize,
  settle,
  STEPS,
  without,
  type Direction,
  type Grid,
  type Moved,
  tidy,
} from './grid';
import { useStoredPlaces } from './useStoredPlaces';

export type Mode = 'closed' | 'gallery' | 'arrange';

/** How many steps can be taken back. */
export const UNDO_STEPS = 20;
/** How long a line stays while arranging. */
export const LINE_MS = 5000;
/** How long the ring shows where a widget already stands. */
export const RING_MS = 1000;

export const NO_ROOM = 'No room. Take one off or choose a smaller size.';

/** A widget that is to be added once it is known which ticket or column it is about. */
export interface Asked {
  id: 'ticket' | 'one_column';
  size: WidgetSize;
  /** Where it was dropped; the first free place without it. */
  at?: { col: number; row: number };
}

/** What the line says, and what it asks for. */
export interface Note {
  text: string;
  bad?: boolean;
  /** "Try again" stores what is shown; what the line says once it is stored. */
  retry?: Note;
  /** A question with its answers. */
  ask?: Asked;
}

export interface ArrangeOptions {
  settings: HomeSettings;
  change: (part: Partial<HomeSettings>) => boolean;
  box: Box;
  /** `null` while the board is not read: it names the tickets "Which ticket?" offers. */
  snapshot: HomeSnapshot | null;
  /** Set for a page of design states: nothing is read or stored. */
  sample?: Scene;
  /** The layout on screen, "Board and shelf" without one, and its default places. */
  layout?: Layout;
  defaults?: Place[];
}

/** How a page of design states opens the gallery or arranging. */
export interface Scene {
  mode: Mode;
  note?: Note;
  places?: Place[];
  ring?: string;
  focus?: string;
  /** How the gallery is opened. */
  start?: GalleryStart;
  /** The layout as not read yet, or unreadable. */
  layout?: 'loading' | 'failed';
  /** Saving fails. */
  unsaved?: boolean;
  /** A widget drawn as carried over a square. */
  held?: { key: string; col: number; row: number };
}

/** The squares widgets may stand in: three rows, four on an upright screen, less in a low window. */
export const gridOf = (box: Box): Grid => ({ cols: box.cols, rows: shelfRows(box, mostRows(box)) });

const rowsOf = (box: Box, places: readonly Place[]) => shelfRows(box, rowsAsked(box, places));

/** The name of a widget, or its id when it is not built. */
export const nameOf = (id: string): string => widgetOf(id)?.name ?? id;

/** Every widget is on Home only once; only Ticket and One column can be there again, about another one. */
export const isOnce = (id: string): boolean => id !== 'ticket' && id !== 'one_column';

/** What a place is called in a line: its ticket or column where there is one. */
const calledAfter = (place: Place): string => place.ticket ?? place.columnName ?? nameOf(place.id);

/** The line of a widget that was added. */
function addedWords(box: Box, before: readonly Place[], after: readonly Place[], place: Place): string {
  const row = rowsOf(box, after) > rowsOf(box, before) ? ' The board gave it a row.' : '';
  return `${calledAfter(place)} is on Home.${row}`;
}

/** The line of a widget that was carried to another place. */
function movedWords(places: readonly Place[], key: string, moved: Moved, plain: (place: Place) => string): string {
  const after = moved.places.find((p) => keyOf(p) === key);
  const other = places.find((p) => keyOf(p) === moved.swapped[0]);
  if (!after) return '';
  if (other && moved.swapped.length === 1) return `${nameOf(after.id)} and ${nameOf(other.id)} changed places.`;
  return plain(after);
}

/** The places the window draws: one outside its squares, or of a widget that is not built, has no button. */
const drawn = (box: Box, places: readonly Place[]) => places.filter((p) => fits(box, p) && widgetOf(p.id));

/** The first thing to focus of a list of places: the take-off button of the one at `index`, else "Add widgets". */
const takeOffAt = (places: readonly Place[], index: number): string =>
  places[index] ? `rm:${keyOf(places[index])}` : 'add-widgets';

/** The places shown, what is open, and every step that changes them. */
export function useArrange(options: ArrangeOptions) {
  const { settings, change, box, snapshot, sample, layout = 'board-shelf' } = options;
  const ratio = ratioKey(box.ratio);
  const grid = gridOf(box);
  const scene = sample;
  const [mode, setMode] = useState<Mode>(scene?.mode ?? 'closed');
  const [note, setNote] = useState<Note | null>(scene?.note ?? null);
  const [ring, setRing] = useState<string | null>(scene?.ring ?? null);
  const [focus, setFocus] = useState<string | null>(scene?.focus ?? null);
  const history = useRef<Place[][]>([]);
  const baseline = useRef<Place[]>([]);
  /** Whether arranging began since Home was last left alone: "Put back" returns to that moment. */
  const arranged = useRef(false);

  const onOther = useCallback(
    (theirs: Place[]) => {
      history.current = [];
      baseline.current = theirs;
      if (mode !== 'closed') setNote({ text: 'Home was changed in another window. That change wins.' });
    },
    [mode],
  );
  const store = useStoredPlaces({
    settings,
    change,
    layout,
    ratio,
    defaults: scene?.places ?? options.defaults ?? defaultPlaces(box.ratio, designCols(box.ratio)),
    design: { cols: designCols(box.ratio), rows: grid.rows },
    cols: box.cols,
    onOther,
    sample: sample && { saves: !sample.unsaved },
  });
  const { places } = store;

  // another screen ratio or layout has its own places: there is nothing of this one to take back there
  const lastRatio = useRef(`${layout} ${ratio}`);
  if (lastRatio.current !== `${layout} ${ratio}`) {
    lastRatio.current = `${layout} ${ratio}`;
    history.current = [];
    baseline.current = store.whole;
  }

  // a line while arranging goes by itself, unless it asks for something
  useEffect(() => {
    if (sample || mode !== 'arrange' || !note || note.retry || note.ask) return undefined;
    const timer = setTimeout(() => setNote(null), LINE_MS);
    return () => clearTimeout(timer);
  }, [note, mode, sample]);

  useEffect(() => {
    if (sample || !ring) return undefined;
    const timer = setTimeout(() => setRing(null), RING_MS);
    return () => clearTimeout(timer);
  }, [ring, sample]);

  const unstored = (words: Note, inGallery: boolean): Note => {
    const text = inGallery ? "Couldn't save Home. Your change is still here." : "Couldn't save Home.";
    return { text, bad: true, retry: words };
  };

  /** Says `words` once the places are stored, else that they could not be. */
  const tell = (stored: boolean, words: Note, inGallery = mode === 'gallery') =>
    setNote(stored ? words : unstored(words, inGallery));

  const remember = () => {
    history.current = [...history.current, store.whole].slice(-UNDO_STEPS);
  };

  /** A step that can be taken back. */
  const step = (next: Place[], words: Note, inGallery?: boolean) => {
    remember();
    tell(store.save(next), words, inGallery);
  };

  const noRoom = () => setNote({ text: NO_ROOM, bad: true });

  const onHome = (id: string) => places.filter((p) => p.id === id);

  const already = (place: Place) => {
    setRing(keyOf(place));
    setNote({ text: `${nameOf(place.id)} is already on Home.` });
  };

  /** Puts a new widget on the square it was dropped on, else on the first free one. */
  const put = (widget: Omit<Place, 'col' | 'row'>, at: Asked['at'], inGallery: boolean) => {
    const next = at ? settle(grid, places, { ...widget, ...at }, null)?.places : add(grid, places, widget);
    if (!next) return noRoom();
    const placed = next.find((p) => keyOf(p) === keyOf(widget)) as Place;
    return step(next, { text: addedWords(box, places, next, placed) }, inGallery);
  };

  /** Adds a widget; Ticket and One column ask which one first. */
  const addWidget = (id: string, size: WidgetSize, at?: Asked['at']) => {
    const there = onHome(id)[0];
    if (id === 'ticket' || id === 'one_column') {
      if (choicesFor(id, snapshot, filled(places, snapshot)).length)
        return setNote({ text: '', ask: { id, size, at } });
      // every ticket or column is on Home already; with no ticket in progress the widget picks one itself
    }
    if (there) return already(there);
    return put({ id, size }, at, !at);
  };

  /** The answer to "Which ticket?" or "Which column?". */
  const choose = (asked: Asked, { about }: Choice) => {
    const widget = { id: asked.id, size: asked.size, ...about };
    // dropped, so arranging: its own button takes the focus; else the gallery's
    setFocus(asked.at ? `rm:${keyOf(widget)}` : `add:${asked.id}`);
    return put(widget, asked.at, !asked.at);
  };

  const offWords = (place: Place): Note => ({
    text: `${calledAfter(place)} is off Home. Its data stays on the board.`,
  });

  /** Takes a widget off from the gallery: of two about different tickets or columns, the one added last. */
  const takeOff = (id: string) => {
    const place = onHome(id).pop();
    if (place) step(without(places, keyOf(place)), offWords(place));
  };

  const setSize = (key: string, size: WidgetSize, words = true) => {
    const next = resize(grid, places, key, size);
    if (!next) return noRoom();
    const [wide, tall] = dims(size);
    const place = places.find((p) => keyOf(p) === key) as Place;
    return step(next, { text: words ? `${nameOf(place.id)} is now ${wide} × ${tall}.` : '' });
  };

  /** A widget let go on a square. */
  const moveTo = (key: string, col: number, row: number) => {
    const from = places.find((p) => keyOf(p) === key);
    if (!from || (from.col === col && from.row === row)) return;
    const moved = settle(grid, places, { ...from, col, row }, from);
    if (!moved) return noRoom();
    step(moved.places, { text: movedWords(places, key, moved, (p) => `${nameOf(p.id)} moved.`) });
  };

  /** An arrow key on a widget. */
  const arrow = (key: string, way: Direction) => {
    const from = places.find((p) => keyOf(p) === key);
    if (!from) return;
    const [dc, dr] = STEPS[way];
    if (!inside(grid, { ...from, col: from.col + dc, row: from.row + dr })) return;
    const moved = nudge(grid, places, key, way);
    if (!moved) return noRoom();
    const words = (p: Place) => `Moved ${nameOf(p.id)} to column ${p.col + 1}, row ${p.row + 1}.`;
    step(moved.places, { text: movedWords(places, key, moved, words) });
  };

  const remove = (key: string) => {
    const place = places.find((p) => keyOf(p) === key);
    if (!place) return;
    const next = without(places, key);
    setFocus(takeOffAt(drawn(box, next), drawn(box, places).indexOf(place)));
    step(next, offWords(place));
  };

  const undo = () => {
    const before = history.current.pop();
    if (!before) return setNote({ text: 'Nothing to undo.' });
    // "Delete" of the last widget left the focus on "Add widgets": the one that comes back takes it
    const back = before.find((p) => !store.whole.some((q) => keyOf(q) === keyOf(p)));
    const from = document.activeElement as HTMLElement | null;
    if (back && from?.dataset.focus === 'add-widgets') setFocus(`rm:${keyOf(back)}`);
    return tell(store.restore(before), { text: 'Undone.' });
  };

  const putBack = () => {
    const words = { text: 'Put back as it was before arranging.' };
    // nothing changed: no step, so "Undo" does not take back one that did nothing
    if (JSON.stringify(store.whole) === JSON.stringify(baseline.current)) return setNote(words);
    remember();
    return tell(store.restore(baseline.current), words);
  };

  /** "Try again", in the gallery, while arranging, and beside the project once both are closed. */
  const retry = () => {
    if (!store.flush()) return;
    setNote(note?.retry ?? null);
    if (mode === 'closed') setFocus('widgets');
  };

  /** Opens the gallery or arranging; from closed there is nothing to take back yet. */
  const enter = (to: Exclude<Mode, 'closed'>) => {
    if (mode === 'closed') {
      history.current = [];
      arranged.current = false;
    }
    if (to === 'arrange' && !arranged.current) {
      arranged.current = true;
      baseline.current = store.whole;
    }
    // what could not be stored is still to be said
    setNote(store.unsaved ? unstored({ text: '' }, to === 'gallery' && store.onScreen) : null);
    setMode(to);
    setFocus(to === 'gallery' ? 'find' : takeOffAt(drawn(box, places), 0));
  };

  const done = () => {
    history.current = [];
    setNote(null);
    setRing(null);
    setMode('closed');
    setFocus('widgets');
  };

  /** Escape drops a question first. */
  const escape = () => {
    if (!note?.ask) return done();
    setFocus(mode === 'gallery' ? `add:${note.ask.id}` : 'add-widgets');
    return setNote(null);
  };

  /** Stores a layout Claude proposed; returns a way back to what stood before. */
  const keep = (next: Place[]) => {
    const before = store.own();
    const stored = store.save(next);
    history.current = [];
    baseline.current = next;
    const first = tidy(options.defaults ?? []);
    // without a list before, the default places again; written out when the list cannot be taken away
    const undo = () => (before ? store.restore(before) : store.forget() || store.restore(first));
    return { stored, undo };
  };

  /** "Reset": the layout on screen gets its first places again. */
  const reset = () => {
    const done = store.forget();
    if (done) history.current = [];
    return done;
  };

  return {
    keep,
    reset,
    mode,
    places,
    unsaved: store.unsaved,
    grid,
    note,
    ring,
    focus,
    setFocus,
    enter,
    done,
    escape,
    addWidget,
    choose,
    takeOff,
    setSize,
    moveTo,
    arrow,
    remove,
    undo,
    putBack,
    retry,
    already,
  };
}

export type Arrangement = ReturnType<typeof useArrange>;
