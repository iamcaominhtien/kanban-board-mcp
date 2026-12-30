/**
 * Every state of the ready layouts, the Layouts menu and Home's settings (`design/detail/layouts.html`), by the
 * design's name: the sample board each starts from and the clicks that lead to it.
 */
import type { HomeSettings } from '../settings';
import type { HomeSnapshot } from '../types';
import sample from './designSnapshot.json';

/** What the sample server says to a wish; `never` leaves it on its way. */
export type WishAnswer = 'layout' | 'never' | 'not_possible' | 'ai_failed';

/** What a step needs of the page. */
export interface Page {
  /** The element of that selector, once it is there. */
  find: (selector: string) => Promise<HTMLElement>;
  click: (selector: string) => Promise<void>;
  type: (selector: string, text: string) => Promise<void>;
}

export interface LayoutState {
  snapshot: HomeSnapshot;
  /** The local time of 14 October 2026 the page opens at. */
  time: [number, number];
  settings?: Partial<HomeSettings>;
  layout?: 'loading' | 'failed';
  wish?: WishAnswer;
  /** Claude cannot be asked, for this reason. */
  noAccount?: string;
  /** Saving settings fails. */
  unsaved?: boolean;
  play: (page: Page) => Promise<void>;
}

const BOARD = sample as unknown as HomeSnapshot;

export const WISH = 'I want to see tokens and reviews';

/** What Claude answers in "asked", as the design places it. */
export const PROPOSAL = {
  note: 'Tokens, usage and reviews are on top. Your turn stays, because a question waits.',
  places: [
    ['tokens', '2x1', 0, 1],
    ['claude_usage', '2x1', 2, 1],
    ['context', '2x1', 4, 1],
    ['review', '2x1', 6, 1],
    ['checks', '2x1', 8, 1],
    ['day_so_far', '4x1', 0, 0],
    ['your_turn', '3x1', 4, 0],
    ['overdue', '1x1', 7, 0],
    ['apps', '1x1', 8, 0],
    ['new_ticket', '1x1', 9, 0],
  ].map(([id, size, col, row]) => ({ id, size, col, row })),
};

/** So many items: the list's own, again and again. */
const times = <T>(list: T[] | undefined, n: number): T[] => {
  const own = list as T[];
  return Array.from({ length: n }, (_, i) => own[i % own.length]);
};

/** The sample with so many waiting questions, reviews and tickets being worked on. */
function board(questions: number, reviews: number, working = 0): HomeSnapshot {
  const tickets = BOARD.columns.flatMap((c) => c.tickets);
  const at = new Set(tickets.slice(0, working).map((t) => t.key));
  const columns = BOARD.columns.map((column) => ({
    ...column,
    tickets: column.tickets.map((t) => ({
      ...t,
      worker: at.has(t.key) ? { ...(t.worker ?? { kind: 'team', name: 'Frontend team' }), state: 'work' } : null,
    })),
  }));
  return {
    ...BOARD,
    columns: columns as HomeSnapshot['columns'],
    questions: times(BOARD.questions, questions),
    reviews: times(BOARD.reviews, reviews),
  };
}

const AFTERNOON: [number, number] = [14, 32];

const state = (part: Partial<LayoutState> = {}): LayoutState => ({
  snapshot: board(3, 2),
  time: AFTERNOON,
  play: async () => undefined,
  ...part,
});

const LAYOUTS_BUTTON = '[data-focus="layouts"]';
const GEAR = '[data-focus="gear"]';
const tile = (name: string) => `.tile[aria-label^="${name}."]`;
const FIELD = '#home-wish';
const ASK = '.panel-layouts form button';

/** The menu open over "Board and shelf". */
const menu = (part: Partial<LayoutState> = {}, then?: LayoutState['play']): LayoutState =>
  state({
    ...part,
    play: async (page) => {
      await page.click(LAYOUTS_BUTTON);
      await then?.(page);
    },
  });

/** A wish typed and, unless it is only typed, sent. */
const wished =
  (words: string, sent = true): LayoutState['play'] =>
  async (page) => {
    await page.type(FIELD, words);
    if (sent) await page.click(`${ASK}:not([disabled])`);
  };

const chosen = (name: string, snapshot?: HomeSnapshot): LayoutState =>
  menu(snapshot ? { snapshot } : {}, (page) => page.click(tile(name)));

/** The panel of the settings open. */
const settings = (part: Partial<LayoutState> = {}, then?: LayoutState['play']): LayoutState =>
  state({
    ...part,
    play: async (page) => {
      await page.click(GEAR);
      await then?.(page);
    },
  });

const list = (name: string) => `.panel-settings button[aria-label^="${name}:"]`;
const turn = (name: string) => `.panel-settings [role="switch"][aria-label="${name}"]`;
const click =
  (...selectors: string[]): LayoutState['play'] =>
  async (page) => {
    for (const selector of selectors) await page.click(selector);
  };
const focus =
  (selector: string): LayoutState['play'] =>
  async (page) =>
    (await page.find(selector)).focus();

const calm = click(list('Movement'), '[role="option"]:nth-child(2)');

const HOME: Record<string, LayoutState> = {
  full: chosen('Board and shelf'),
  board: chosen('Board'),
  shelf: chosen('Shelf'),
  turn: chosen('Your turn'),
  side: chosen('Side'),
  picture: chosen('Picture'),
  asked: menu({ wish: 'layout' }, wished(WISH)),
  kept: menu({ wish: 'layout' }, async (page) => {
    await wished(WISH)(page);
    await page.click('.panel.preview .bt:not(.bt-sand)');
  }),
};

const MENU: Record<string, LayoutState> = {
  loading: menu({ layout: 'loading' }),
  failed: menu({ layout: 'failed' }),
  open: menu(),
  quiet: menu({ snapshot: board(0, 0) }),
  runs: menu({ snapshot: board(1, 2, 3) }),
  evening: menu({ snapshot: board(1, 2), time: [19, 10] }),
  no_suggestion: menu({ snapshot: board(1, 2) }),
  hover: menu({}, async (page) => (await page.find(tile('Board'))).classList.add('is-hover')),
  pressed: menu({}, async (page) => (await page.find(tile('Board'))).classList.add('is-pressed')),
  focus: menu({}, focus(tile('Board'))),
  typed: menu({}, wished(WISH, false)),
  asking: menu({ wish: 'never' }, wished(WISH)),
  not_possible: menu({ wish: 'not_possible' }, wished('Show my calendar')),
  ai_failed: menu({ wish: 'ai_failed' }, wished(WISH)),
  ai_off: menu({ settings: { askAi: false } }),
  no_account: menu({ noAccount: 'No Claude account on this computer. Sign in with claude to ask.' }),
  reset_ask: menu({}, click('.panel-layouts .foot:last-child .bt:last-child')),
  reset_done: menu({}, click('.panel-layouts .foot:last-child .bt:last-child', '.panel-ask .bt:not(.bt-sand)')),
  long: menu(
    { snapshot: board(1240, 0) },
    wished('Tôi muốn xem số token đã dùng, các lượt review và những việc đang chờ tôi trả lời', false),
  ),
};

const SETTINGS: Record<string, LayoutState> = {
  loading: settings({ layout: 'loading' }),
  failed: settings({ layout: 'failed' }),
  open: settings(),
  choosing: settings({}, click(list('Movement'))),
  choosing_background: settings({}, click(list('Background'))),
  choosing_start: settings({}, click(list('Project at start'))),
  choosing_days: settings({}, click(list('Show changes from'))),
  choosing_layout: settings({}, click(list('Start with'))),
  saved: settings({}, calm),
  switched: settings({}, click(turn('Backlog column'))),
  suggest_off: settings({}, click(turn('Suggest a layout'))),
  ai_off: settings({}, click(turn('Ask AI for a layout'))),
  not_saved: settings({ unsaved: true }, calm),
  other_window: settings({ settings: { movement: 'still' } }, async (page) => {
    await page.find('.panel-settings');
    window.dispatchEvent(new StorageEvent('storage', { key: 'kb.home.v1' }));
  }),
  web: settings(),
  focus: settings({}, focus(list('Movement'))),
};

const named = (part: string, states: Record<string, LayoutState>) =>
  Object.entries(states).map(([name, value]) => [`layouts.${part}.${name}`, value] as const);

/** The states by the design's name. Those of pieces not built yet (lock screen, displays) are not here. */
export const LAYOUT_STATES: Record<string, LayoutState> = Object.fromEntries([
  ...named('home', HOME),
  ...named('menu', MENU),
  ...named('settings', SETTINGS),
]);
