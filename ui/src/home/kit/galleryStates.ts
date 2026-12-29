/**
 * Every state of the gallery and of arranging (`design/detail/gallery.html`), by the design's name: what Home is opened
 * with to show it on the kit page.
 */
import { NO_ROOM, type Note, type Scene } from '../arrange/useArrange';
import type { Place, WidgetSize } from '../layout';
import { defaultPlaces } from '../places';

/** The design's board and shelf, as its pages open. */
const SHELF = defaultPlaces('16x10', 10);

const at = (id: string, size: WidgetSize, col: number, row: number): Place => ({ id, size, col, row });

/** The shelf with some widgets elsewhere or in another size. */
const moved = (change: Record<string, Partial<Place>>): Place[] => SHELF.map((p) => ({ ...p, ...change[p.id] }));

const without = (id: string) => SHELF.filter((p) => p.id !== id);
const withMore = (place: Place) => [...SHELF, place];
const away = withMore(at('away', '2x1', 0, 2));

const said = (text: string): Note => ({ text });
const bad = (text: string): Note => ({ text, bad: true });
const unsaved = (text: string): Note => ({ text, bad: true, retry: said('') });

const gallery = (part: Omit<Scene, 'mode'> = {}): Scene => ({ mode: 'gallery', ...part });
const arrange = (part: Omit<Scene, 'mode'> = {}): Scene => ({ mode: 'arrange', ...part });

const OPEN: Record<string, Scene> = {
  loading: gallery({ layout: 'loading' }),
  failed: gallery({ layout: 'failed' }),
  now: gallery({ focus: 'find' }),
  needs_you: gallery({ start: { category: 'you' } }),
  work: gallery({ start: { category: 'work' } }),
  costs: gallery({ start: { category: 'cost' } }),
  board: gallery({ start: { category: 'board' } }),
  computer: gallery({ start: { category: 'pc' } }),
  results: gallery({ start: { query: 'review' } }),
  no_match: gallery({ start: { query: 'calendar', showAllFocused: true } }),
  added: gallery({ places: away, note: said('While you were away is on Home. The board gave it a row.') }),
  added_ticket: gallery({
    start: { category: 'work' },
    places: withMore({ ...at('ticket', '2x1', 0, 2), ticket: 'KAN-140' }),
    note: said('KAN-140 is on Home. The board gave it a row.'),
  }),
  already: gallery({ start: { category: 'you' }, note: said('Review is already on Home.'), ring: 'review' }),
  column: gallery({ start: { category: 'board' }, note: { text: '', ask: { id: 'one_column', size: '2x2' } } }),
  added_column: gallery({
    start: { category: 'board' },
    places: withMore({ ...at('one_column', '2x2', 0, 2), column: 'in-progress', columnName: 'In progress' }),
    note: said('In progress is on Home. The board gave it a row.'),
  }),
  save_failed: gallery({ places: away, note: unsaved("Couldn't save Home. Your change is still here.") }),
  taken_off: gallery({ places: without('review'), note: said('Review is off Home. Its data stays on the board.') }),
  no_room: gallery({ start: { category: 'work' }, note: bad(NO_ROOM) }),
  size: gallery({
    start: { category: 'cost', picks: { claude_usage: '1x1' } },
    places: moved({ claude_usage: { size: '1x1' } }),
  }),
  which: gallery({ start: { category: 'work' }, note: { text: '', ask: { id: 'ticket', size: '2x1' } } }),
  hover: gallery({ start: { look: { category: 'you', name: 'is-hover' } } }),
  pressed: gallery({ start: { look: { category: 'you', name: 'is-pressed' } } }),
  focus: gallery({ start: { look: { category: 'you', name: 'is-tabbed' } } }),
};

/** Checks carried to the square over Claude usage. */
const CARRIED = { places: SHELF, held: { key: 'checks', col: 4, row: 2 } };
const FAR = moved({ checks: { col: 8, row: 2 } });

const ARRANGE: Record<string, Scene> = {
  on: arrange({ focus: 'rm:your_turn' }),
  drag: arrange(CARRIED),
  drag_change: arrange(CARRIED),
  dropped_free: arrange({
    places: moved({ checks: { col: 4, row: 2 } }),
    note: said('Checks moved.'),
    focus: 'done',
  }),
  swapped: arrange({
    places: moved({ checks: { col: 4, row: 1 }, waiting_on: { col: 2, row: 1 } }),
    note: said('Checks and Waiting on someone changed places.'),
  }),
  refused: arrange({ note: bad(NO_ROOM) }),
  no_size: arrange({ note: bad(NO_ROOM), focus: 'size:claude_usage' }),
  keyboard: arrange({ places: FAR, note: said('Moved Checks to column 9, row 3.'), focus: 'rm:checks' }),
  resized: arrange({
    places: moved({ claude_usage: { size: '1x1' } }),
    note: said('Claude usage is now 1 × 1.'),
    focus: 'size:claude_usage',
  }),
  removed: arrange({
    places: without('review'),
    note: said('Review is off Home. Its data stays on the board.'),
    focus: 'rm:overdue',
  }),
  undone: arrange({ note: said('Undone.') }),
  save_failed: arrange({ places: FAR, note: unsaved("Couldn't save Home.") }),
  put_back: arrange({ note: said('Put back as it was before arranging.') }),
  other_window: arrange({ places: FAR, note: said('Home was changed in another window. That change wins.') }),
};

const named = (part: string, scenes: Record<string, Scene>) =>
  Object.entries(scenes).map(([state, scene]) => [`gallery.${part}.${state}`, scene] as const);

/** The scene of each state, by its name. */
export const GALLERY_SCENES: Readonly<Record<string, Scene>> = Object.fromEntries([
  ...named('open', OPEN),
  ...named('arrange', ARRANGE),
]);
