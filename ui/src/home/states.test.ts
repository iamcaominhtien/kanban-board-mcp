// @vitest-environment jsdom
/**
 * Every state `design/detail/states.json` names for this screen is opened once, and its words are looked for. A state
 * added to the design without a way to open it fails the first test. The tickets are the design's sample ones; a line
 * the design page writes by hand under a card (an age, "new") is data of the sample, not a rule of the card.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Board } from './Board';
import HomeApp from './HomeApp';
import { boxOf } from './layout';
import { SETTINGS_KEY } from './settings';
import type { HomeColumn, HomeProject, HomeSnapshot, HomeTicket, Status } from './types';
import { widgetOf } from './widgets';

const get = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({ client: { get } }));
vi.mock('../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

const PART = /^(widgets\.(open_board_2x1|new_ticket_1x1)|home\.(board|menu|card|head|day))\./;
// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string }[]>('../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const design = Object.values(found)[0];
const CSS = readFileSync(join(process.cwd(), 'src/home/home.css'), 'utf8');

const ticket = (key: string, title: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title,
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: null,
  tasksDone: 0,
  tasksTotal: 0,
  person: null,
  worker: null,
  note: null,
  runId: null,
  startedAt: null,
  lastStepAt: null,
  ...over,
});

const FILTER = ticket('KAN-140', 'Filter bar keeps its state');
const ATTACH = ticket('KAN-155', 'Attach files to a test case');

const columns = (tickets: HomeTicket[], totals: Partial<Record<Status, number>> = {}): HomeColumn[] =>
  (
    [
      ['backlog', 'Backlog'],
      ['todo', 'To do'],
      ['in-progress', 'In progress'],
      ['review', 'Review'],
      ['testing', 'Testing'],
      ['done', 'Done'],
    ] as const
  ).map(([status, name]) => {
    const own = tickets.filter((t) => t.status === status);
    return { status, name, total: totals[status] ?? own.length, tickets: own };
  });

const project = (id: string, name: string, over: Partial<HomeProject> = {}): HomeProject => ({
  id,
  name,
  prefix: 'KAN',
  open: 2,
  waits: 0,
  ...over,
});
const KAN = project('p1', 'Kanban Redesign');
const SHOP = project('p2', 'Cửa hàng');

const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: KAN,
  projects: [KAN, SHOP],
  days: 7,
  columns: columns([FILTER, ATTACH]),
  reviews: [],
  ...over,
});

let board: (params: { project?: string; days: unknown }) => HomeSnapshot | Error | 'never';

beforeEach(() => {
  vi.useFakeTimers();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  window.electronAPI = { homeAction: vi.fn() } as unknown as Window['electronAPI'];
  board = () => snapshot();
  get.mockImplementation((_path: string, { params }: { params: { days: unknown } }) => {
    const answer = board(params);
    if (answer === 'never') return new Promise(() => undefined);
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve({ status: 200, data: answer, headers: {} });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  delete window.electronAPI;
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

/** Home, once its first answer (or none) is there. */
async function open(answer?: typeof board) {
  if (answer) board = answer;
  render(createElement(HomeApp));
  await wait();
}
const stored = (value: object) =>
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ version: 1, project: null, days: 7, movement: 'full', ...value }),
  );
/** Everything the page says, the names of its buttons included. */
const said = () =>
  [
    document.body.textContent,
    ...[...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')),
  ]
    .join(' | ')
    .replaceAll('\u00a0', ' ');
function says(...words: string[]) {
  for (const word of words) expect(said()).toContain(word);
}
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const click = async (name: RegExp | string) => {
  fireEvent.click(button(name));
  await wait();
};
const chip = () => click(/^Kanban Redesign last/);
const styled = (selector: string) => expect(CSS).toContain(selector);
const widget = (name: string) => document.querySelector(`section[aria-label="${name}"]`) as HTMLElement;
const longName = 'Cửa hàng trực tuyến của gia đình chúng tôi ở Đà Nẵng';

/** How each widget shows each state; `WORD` is its name. */
function widgetStates(id: string, name: string, failed: string): Record<string, () => Promise<void>> {
  const [kind, size] = id === 'open_board_2x1' ? ['open_board', '2x1' as const] : ['new_ticket', '1x1' as const];
  const hit = () => widget(name).querySelector('button.wg-hit') as HTMLElement;
  const shows = async (state: () => void) => {
    await open();
    state();
    expect(widget(name).textContent).toContain(name);
  };
  return {
    [`widgets.${id}.loading`]: async () => {
      await open(() => 'never');
      expect(widget(name).textContent).toContain('Loading');
    },
    [`widgets.${id}.normal`]: () => shows(() => expect(hit()).toBeTruthy()),
    [`widgets.${id}.long`]: async () => {
      localStorage.setItem('activeProjectId', 'p2');
      await open(() => snapshot({ project: project('p1', longName) }));
      expect(widget(name).textContent).toContain(longName);
    },
    // without a project there is no widget: the card of the whole screen says it (`home.board.no_project`)
    // Home draws no widget without any project (`home.board.no_project`): this is the widget whose project is gone
    [`widgets.${id}.empty`]: async () => {
      const ask = vi.fn();
      const answer = snapshot({ project: null, columns: [] });
      const props = { snapshot: answer, size, state: 'ready' as const, off: false, otherProject: null, retry: vi.fn() };
      render(createElement(widgetOf(kind)!.component, { ...props, ask }));
      says('No project yet.', 'Add a project');
      expect(widget(name).querySelector('.wg-hit')).toBeNull();
      await click('Add a project');
      expect(ask).toHaveBeenCalledWith({ command: 'new-project' });
    },
    [`widgets.${id}.failed`]: async () => {
      await open(() => new Error('down'));
      expect(widget(name).textContent).toContain(failed);
      expect(widget(name).textContent).toContain('Try again');
    },
    ...(id === 'open_board_2x1'
      ? {
          [`widgets.${id}.hover`]: () => shows(() => styled('.desk .wg-hit:not(:disabled):hover')),
          [`widgets.${id}.pressed`]: () => shows(() => styled('.desk .wg-hit:not(:disabled):active')),
          [`widgets.${id}.focus`]: () => shows(() => styled('.desk .wg-hit:focus-visible')),
        }
      : {}),
  };
}

async function card(state: () => void) {
  await open();
  state();
  says('Attach files to a test case');
}

async function head(state: () => void) {
  await open();
  state();
  says('Review');
}

/** The sixty tickets of the design's `many`: each head counts its column. */
const SIXTY = () => {
  const many = (from: number, count: number, status: Status) =>
    Array.from({ length: count }, (_, i) => ticket(`KAN-${from + i}`, 'Faster search', { status }));
  return columns(
    [
      ...many(300, 18, 'todo'),
      ...many(700, 6, 'in-progress'),
      ...many(400, 9, 'review'),
      ...many(800, 5, 'testing'),
      ...many(500, 22, 'done'),
    ],
    {},
  );
};

/** The page has a player of a sample day for the design's own review: the app draws the board it plays. */
const day = async () => {
  await open();
  says('Kanban Redesign', 'Filter bar keeps its state');
};

const OPEN: Record<string, () => Promise<void>> = {
  ...widgetStates('open_board_2x1', 'Open board', "Couldn't read the project."),
  ...widgetStates('new_ticket_1x1', 'New ticket', 'No answer.'),
  'home.day.start': day,
  'home.day.playing': day,
  'home.board.loading': async () => {
    await open(() => 'never');
    says('To do', 'Loading');
  },
  'home.board.normal': async () => {
    await open();
    says('Kanban Redesign', 'last 7 days', 'Filter bar keeps its state');
  },
  'home.board.empty': async () => {
    const notes = project('p1', 'Notes');
    await open((params) =>
      snapshot({
        project: notes,
        projects: [notes, project('p2', 'Cửa hàng', { waits: 1 })],
        columns: columns([], params.days === 'all' ? { done: 4 } : {}),
      }),
    );
    says('Nothing changed in 7 days', '4 older tickets in Notes.', 'Show all', 'New ticket', '1 waits in Cửa hàng');
  },
  'home.board.no_project': async () => {
    await open(() => snapshot({ project: null, projects: [], columns: [] }));
    says('No project yet', 'Add a project to see its board.', 'Add a project');
  },
  'home.board.all': async () => {
    stored({ days: 'all' });
    const notes = project('p1', 'Notes');
    const list = columns([ticket('NOT-2', 'Reading list for the summer')]);
    await open(() => snapshot({ project: notes, projects: [notes], days: 'all', columns: list }));
    says('Notes', 'all time', 'Reading list for the summer');
  },
  'home.board.new_ticket': async () => {
    await open();
    await click('New ticket');
    says('A new ticket opens in the app');
  },
  'home.board.failed': async () => {
    await open(() => new Error('down'));
    says("Couldn't read the board.", 'Try again');
  },
  'home.board.offline': async () => {
    vi.setSystemTime(new Date(2026, 9, 14, 14, 32));
    await open();
    board = () => new Error('down');
    // the next read comes five seconds later, in the same minute
    await wait(5000);
    says('Not connected since 14:32', 'Filter bar keeps its state');
  },
  'home.board.waiting': async () => {
    await open();
    fireEvent.pointerEnter(button(/^KAN-140,/));
    board = () => snapshot({ columns: columns([FILTER, ATTACH, ticket('KAN-161', 'Export the filter')]) });
    await wait(5000);
    says('1 change waits while the pointer is on the board', 'Show now');
  },
  'home.board.third_row': async () => {
    const box = boxOf(1600, 1000);
    const props = { box, columns: SIXTY(), state: 'ready' as const, now: 0, off: false, question: 'q', still: true };
    const drawn = (rows: number) => {
      const view = render(
        createElement(Board, {
          ...props,
          rows,
          reviews: new Set<string>(),
          onOpenTicket: vi.fn(),
          onOpenColumn: vi.fn(),
        }),
      );
      const cards = view.container.querySelectorAll('.tk').length;
      expect(view.container.textContent).toContain(' of 18');
      cleanup();
      return cards;
    };
    expect(drawn(3)).toBeLessThan(drawn(2));
  },
  'home.board.many': async () => {
    await open(() => snapshot({ columns: SIXTY() }));
    says(' of 18');
    expect(document.querySelectorAll('.tk')).toHaveLength(23);
  },
  'home.board.forty': async () => {
    const list = columns(
      Array.from({ length: 35 }, (_, i) =>
        ticket(`KAN-${600 + i}`, 'Undo archive', { status: i < 14 ? 'todo' : 'review' }),
      ),
    );
    await open(() => snapshot({ columns: list }));
    says(' of 14', ' of 21');
  },
  'home.board.long': async () => {
    stored({ days: 30 });
    const long = project('p1', longName);
    await open(() => snapshot({ project: long, projects: [long], days: 30 }));
    says(longName, '30 days');
  },
  'home.board.other_waits': async () => {
    await open(() => snapshot({ projects: [KAN, project('p2', 'Cửa hàng', { waits: 1 })] }));
    says('1 waits in Cửa hàng');
  },
  'home.board.switched': async () => {
    await open((params) =>
      params.project === 'p2'
        ? snapshot({ project: SHOP, columns: columns([ticket('CUA-1', 'Trang thanh toán')]) })
        : snapshot(),
    );
    await chip();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Cửa hàng' }));
    await wait();
    says('Cửa hàng', 'Trang thanh toán');
  },
  'home.board.period': async () => {
    stored({ days: 1 });
    await open(() => snapshot({ days: 1 }));
    says('today');
  },
  'home.menu.project': async () => {
    const list = columns([
      FILTER,
      ticket('KAN-2', 'Later', { status: 'backlog' }),
      ticket('KAN-3', 'Later', { status: 'backlog' }),
    ]);
    const projects = [KAN, project('p2', 'Cửa hàng trực tuyến', { waits: 1 }), project('p3', 'Notes')];
    await open(() => snapshot({ projects, columns: list }));
    await chip();
    says('Cửa hàng trực tuyến, 1 waits', 'Notes', 'Backlog, 2 tickets', 'Show changes from: 7 days');
  },
  'home.menu.days': async () => {
    await open();
    await chip();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show changes from: 7 days' }));
    says('Today', '7 days', '14 days', '30 days');
  },
  'home.card.rest': () => card(() => expect(button(/^KAN-155,/)).toBeTruthy()),
  'home.card.hover': () => card(() => styled('.desk .tk:not(:disabled):hover')),
  'home.card.pressed': () => card(() => styled('.desk .tk:not(:disabled):active')),
  'home.card.focus': () => card(() => styled('.desk :focus-visible')),
  'home.card.opening': async () => {
    await open();
    await click(/^KAN-155,/);
    says('KAN-155 opens in the app');
  },
  'home.card.arrived': async () => {
    await open();
    board = () => snapshot({ columns: columns([FILTER, ATTACH, ticket('KAN-161', 'Export the filter as a link')]) });
    await wait(5000);
    says('Export the filter as a link');
  },
  'home.card.moved': async () => {
    await open();
    board = () => snapshot({ columns: columns([{ ...FILTER, status: 'review', why: 'review' }, ATTACH]) });
    await wait(5000);
    expect(button(/^KAN-140,/).textContent).toContain('KAN-140');
    says('Review, 1');
  },
  'home.card.grown': async () => {
    await open();
    board = () =>
      snapshot({
        columns: columns([FILTER, { ...ATTACH, status: 'in-progress', why: 'waits', note: 'Waits for your answer' }]),
      });
    await wait(5000);
    says('Waits for your answer');
  },
  'home.card.left': async () => {
    const drag = ticket('KAN-9', 'Drag ghost offset on Retina');
    await open(() => snapshot({ columns: columns([FILTER, drag]) }));
    says(drag.title);
    board = () => snapshot({ columns: columns([FILTER]) });
    await wait(5000);
    expect(screen.queryByRole('button', { name: /^KAN-9,/ })).toBeNull();
  },
  'home.head.hover': () => head(() => styled('.desk .col-head:not(:disabled):hover')),
  'home.head.pressed': () => head(() => styled('.desk .col-head:not(:disabled):active')),
  'home.head.focus': () => head(() => styled('.desk :focus-visible')),
  'home.head.count': async () => {
    await open(() => snapshot({ columns: SIXTY() }));
    says(' of 18');
  },
  'home.head.opening': async () => {
    await open();
    await click(/^Review, /);
    says('The column opens in the app');
  },
};

describe('the states the design names for Home', () => {
  it.skipIf(!design)('each have a way to open them here', () => {
    const drawn = (design ?? []).map((s) => s.id).filter((id) => PART.test(id));
    expect(drawn.length).toBeGreaterThan(40);
    expect(drawn.filter((id) => !(id in OPEN))).toEqual([]);
  });

  it.each(Object.keys(OPEN))('%s', async (id) => {
    await OPEN[id]();
  });
});
