// @vitest-environment jsdom
/** What the first test round and review found on the lock screen, each as a test that failed before its fix. */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../types/questions';
import { boxOf } from '../layout';
import { loadSettings, SETTINGS_KEY, type HomeSettings } from '../settings';
import type { HomeSnapshot, HomeTicket } from '../types';
import { LockSettings } from './LockSettings';
import { LockView } from './LockView';
import { inlineArt, renderLockImage } from './picture';
import { PICKS, type LockPrefs } from './prefs';
import { nextRun } from './Widgets';

const get = vi.hoisted(() => vi.fn());
const toCanvas = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get } }));
vi.mock('html-to-image', () => ({ toCanvas }));

const NOW = new Date(2026, 9, 14, 14, 32);

const ticket = (key: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title: `Secret title of ${key}`,
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: NOW.toISOString(),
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

const question = (over: Partial<Question> = {}): Question => ({
  id: 'q1',
  projectId: 'p1',
  ticketId: 'KAN-1',
  runId: null,
  asker: { kind: 'team', team: 'Frontend team', role: 'pm' },
  action: null,
  level: 'stops',
  reversible: true,
  text: 'Which way?',
  options: [],
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: NOW.toISOString(),
  defaultAt: null,
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
  ...over,
});

const board = (tickets: HomeTicket[], over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: NOW.toISOString(),
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: tickets.length, waits: 0 }],
  days: 7,
  columns: (['todo', 'in-progress', 'review', 'testing', 'done'] as const).map((status) => {
    const mine = tickets.filter((t) => t.status === status);
    return { status, name: status, total: mine.length, tickets: mine };
  }),
  reviews: [],
  ...over,
});

interface Shown {
  data: HomeSnapshot;
  prefs?: LockPrefs;
  size?: [number, number];
  saved?: boolean;
}

function show({ data, prefs, size = [1600, 1000], saved }: Shown) {
  return render(
    <LockView
      box={boxOf(...size)}
      data={data}
      state="ready"
      since={null}
      now={NOW.getTime()}
      prefs={{ show: 'board', titles: 'shown', ...prefs }}
      saved={saved}
    />,
  ).container;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  window.innerWidth = 1600;
  window.innerHeight = 1000;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('a period in which nothing changed', () => {
  it('still shows who waits, and does not say that the project has no tickets', () => {
    const page = show({ data: board([], { questions: [question()] }) });
    expect(page.textContent).toContain('Which way?');
    expect(page.textContent).not.toContain('no tickets');
  });

  it('says so in the words of Home', () => {
    const atWork = board([], { days: 7 });
    atWork.columns[1].tickets = [ticket('KAN-9', { status: 'in-progress', why: 'running' })];
    expect(show({ data: atWork }).textContent).toContain('Nothing changed in 7 days');
  });

  it('says that there is no project when there is none', () => {
    expect(show({ data: board([], { project: null }) }).textContent).toContain('No project yet.');
  });
});

describe('when no run is at work', () => {
  it('does not say that nothing waits while the board AI asks or something is to review', () => {
    const data = board([ticket('KAN-1')], {
      questions: [question({ asker: { kind: 'board' } })],
      reviews: [
        { key: 'KAN-1', title: 't', by: 'Dev', since: null },
        { key: 'KAN-2', title: 'u', by: 'Dev', since: null },
      ],
    });
    const words = show({ data }).textContent;
    expect(words).not.toContain('Nothing waits for you');
    expect(words).toContain('1 to answer, 2 to review');
  });

  it('says "tomorrow" for a run on the next day', () => {
    const at = new Date(2026, 9, 15, 8, 0).toISOString();
    const data = board([], { queue: [{ key: 'KAN-1', title: 't', reason: 'limit', after: null, at }] });
    expect(nextRun(data, NOW.getTime())).toMatch(/^next run tomorrow at /);
  });
});

describe('the page takes no input', () => {
  it('draws no button for a widget that fails, or for one without a project', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // a row that is no row makes the widgets that read it throw
    const broken = board([ticket('KAN-1', { why: 'running', status: 'in-progress' })], {
      overdue: [null] as unknown as HomeSnapshot['overdue'],
      usage: [null] as unknown as HomeSnapshot['usage'],
      day: { from: 'x', rows: [null] } as unknown as HomeSnapshot['day'],
    });
    for (let i = 0; i < PICKS.length; i += 3) {
      const widgets = PICKS.slice(i, i + 3).map(({ id, size }) => ({ id, size }));
      const page = show({ data: broken, prefs: { widgets }, size: [2560, 1080] });
      expect(page.querySelector('button, a[href], input, select, textarea, [tabindex]')).toBeNull();
      cleanup();
    }
  });

  it('gives no character a pointing tooltip', () => {
    const page = show({ data: board([ticket('KAN-1')], { questions: [question()] }) });
    expect(page.querySelector('[title]')).toBeNull();
  });
});

describe('a window that is upright', () => {
  it('ends the cards above the second row of widgets', () => {
    const many = Array.from({ length: 12 }, (_, i) => ticket(`KAN-${i + 1}`, { status: 'done' }));
    const running = ticket('KAN-40', { status: 'in-progress', why: 'running' });
    const widgets = ['at_work', 'checks', 'tokens', 'context'].map((id) => ({ id, size: '2x1' as const }));
    const page = show({ data: board([...many, running]), prefs: { widgets }, size: [1080, 1920] });
    const tops = [...page.querySelectorAll<HTMLElement>('.lock-tiles .place')].map((el) => parseFloat(el.style.top));
    const done = [...page.querySelectorAll<HTMLElement>('section[aria-label="done"] .tk')];
    const lowest = Math.max(
      ...done.map((el) => parseFloat(el.style.top) + (el.className.includes('tk-whole') ? 140 : 63)),
    );
    expect(new Set(tops).size).toBe(2);
    expect(lowest).toBeLessThanOrEqual(Math.min(...tops));
  });
});

describe('the saved picture', () => {
  it('writes what the style sheet says of a drawing onto the drawing', () => {
    const sheet = document.head.appendChild(document.createElement('style'));
    sheet.textContent = '.probe circle { fill: rgb(1, 2, 3); }';
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<svg class="probe"><circle r="1"></circle></svg>';
    inlineArt(host);
    expect(host.querySelector('circle')?.style.fill).toBe('rgb(1, 2, 3)');
    sheet.remove();
    host.remove();
  });

  const picture = async () => {
    let drawn = '';
    toCanvas.mockImplementation((node: HTMLElement) => {
      drawn = node.outerHTML;
      return Promise.resolve({ toBlob: (done: (b: Blob) => void) => done(new Blob(['png'])) });
    });
    const made = renderLockImage(1600, 1000);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    await made;
    return drawn;
  };

  it('calls nothing ready to read that the page does not', async () => {
    const data = board([ticket('KAN-1')], {
      questions: [question()],
      reviews: [{ key: 'KAN-1', title: 't', by: 'Dev', since: null }],
    });
    get.mockResolvedValue({ status: 200, data });
    expect(await picture()).not.toContain('ready to read');
  });

  it('is drawn without titles when the storage cannot be read', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('off');
    });
    get.mockResolvedValue({ status: 200, data: board([ticket('KAN-1')]) });
    expect(await picture()).not.toContain('Secret title');
    expect(loadSettings().lock?.titles).toBe('hidden');
  });

  it('takes an answer that is no board for no answer', async () => {
    get.mockResolvedValue({ status: 200, data: '<html>Sign in</html>' });
    expect(await picture()).toContain('read the board');
  });
});

describe('the settings of the lock screen', () => {
  const settings: HomeSettings = { version: 1, project: null, days: 7, movement: 'full' };
  const open = (change = vi.fn(() => true), over: Partial<HomeSettings> = {}) =>
    render(
      <LockSettings
        box={boxOf(1600, 1000)}
        settings={{ ...settings, ...over }}
        change={change}
        snapshot={board([ticket('KAN-1')])}
        now={NOW.getTime()}
        off={false}
        onDone={() => undefined}
      />,
    ).container;
  const press = (name: string) => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent === name);
    if (!button) throw new Error(name);
    fireEvent.click(button);
  };

  it('tries again with every change that could not be saved', () => {
    let works = false;
    const change = vi.fn(() => works);
    open(change);
    press('Hidden');
    press('Numbers');
    works = true;
    press('Try again');
    expect(change).toHaveBeenLastCalledWith({ lock: { titles: 'hidden', show: 'numbers' } });
  });

  it('says in the looks without cards what is shown of a question', () => {
    expect(open(undefined, { lock: { show: 'numbers' } }).textContent).toContain(
      'When somebody asks, the question is shown.',
    );
    cleanup();
    expect(open(undefined, { lock: { show: 'picture', titles: 'hidden' } }).textContent).toContain(
      'When somebody asks, only who waits is shown.',
    );
  });

  it('says one square in the singular', () => {
    const widgets = ['at_work', 'checks', 'tokens', 'context'].map((id) => ({ id, size: '2x1' as const }));
    const nine = [...widgets, { id: 'review', size: '1x1' as const }];
    expect(open(undefined, { lock: { widgets: nine } }).textContent).toContain('Room for 1 more square.');
  });

  it('hears that another window cleared the storage', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    open(undefined, { lock: { show: 'numbers' } });
    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(document.body.textContent).toContain('Changed on another computer just now.');
  });

  it('draws the small picture in the shape of this screen', () => {
    const view = render(
      <LockSettings
        box={boxOf(1080, 1920)}
        settings={settings}
        change={() => true}
        snapshot={board([ticket('KAN-1')])}
        now={NOW.getTime()}
        off={false}
        onDone={() => undefined}
      />,
    ).container;
    expect(view.querySelector<HTMLElement>('.lock-mini .clock-probe, .lock-mini .lock-time')?.className).toContain(
      'is-upright',
    );
  });
});

describe('what the second round found', () => {
  const running = (key: string) => ticket(key, { status: 'in-progress', why: 'running' });
  const halves = (page: HTMLElement) =>
    [...page.querySelectorAll('section[aria-label="in-progress"] .tk')].map((el) => !el.classList.contains('tk-whole'));

  it('keeps the upper running cards whole while nobody asks', () => {
    const data = board([running('KAN-1'), running('KAN-2'), running('KAN-3')]);
    expect(halves(show({ data }))).toEqual([false, false, true]);
  });

  it('draws the last of three as a half card under a question', () => {
    const data = board([running('KAN-1'), running('KAN-2'), running('KAN-3')], { questions: [question()] });
    expect(halves(show({ data }))).toEqual([false, false, true]);
  });

  it('gives a half card of a run a second line also with titles hidden', () => {
    const tickets = [running('KAN-1'), running('KAN-2'), { ...running('KAN-3'), updatedAt: null }];
    const data = board(tickets, { questions: [question()] });
    const page = show({ data, prefs: { show: 'board', titles: 'hidden' } });
    expect(
      page.querySelector('section[aria-label="in-progress"] .tk:not(.tk-whole):not(.col-head) .ts')?.textContent,
    ).toBe('Working');
  });

  it('shows what the board itself asks in a period in which nothing changed', () => {
    const data = board([], { questions: [question({ ticketId: null, asker: { kind: 'board' } })] });
    expect(show({ data }).textContent).toContain('1 to answer');
  });

  it('does not apply a choice that failed with a later one', () => {
    let works = false;
    const change = vi.fn(() => works);
    render(
      <LockSettings
        box={boxOf(1600, 1000)}
        settings={{ version: 1, project: null, days: 7, movement: 'full', lock: { titles: 'hidden' } }}
        change={change}
        snapshot={board([ticket('KAN-1')])}
        now={NOW.getTime()}
        off={false}
        onDone={() => undefined}
      />,
    );
    const press = (name: string) =>
      fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent === name) as Element);
    press('Shown');
    works = true;
    press('Numbers');
    expect(change).toHaveBeenLastCalledWith({ lock: { show: 'numbers' } });
  });
});
