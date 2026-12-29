// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeApp from '../HomeApp';
import { boxOf, fits, slot, type Place, type WidgetSize } from '../layout';
import { defaultPlaces } from '../places';
import { SETTINGS_KEY } from '../settings';
import type { HomeSnapshot } from '../types';
import { galleryHeight } from './Gallery';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get } }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

const ticket = (key: string) => ({
  key,
  title: `Title of ${key}`,
  status: 'in-progress' as const,
  priority: 'medium' as const,
  parent: null,
  why: 'changed' as const,
  updatedAt: null,
  tasksDone: 0,
  tasksTotal: 0,
  person: null,
  worker: null,
  note: null,
  runId: null,
  startedAt: null,
  lastStepAt: null,
});

const snapshot = (): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: 2, waits: 0 }],
  days: 7,
  columns: (['todo', 'in-progress', 'review', 'testing', 'done'] as const).map((status) => {
    const tickets = status === 'in-progress' ? [ticket('KAN-1'), ticket('KAN-2')] : [];
    return { status, name: status, total: tickets.length, tickets };
  }),
  reviews: [],
});

beforeEach(() => {
  vi.useFakeTimers();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  window.history.replaceState(null, '', '/');
  get.mockImplementation(() => Promise.resolve({ status: 200, data: snapshot(), headers: { etag: 'W/"1"' } }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

const BOX = boxOf(1600, 1000);
const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

let root: HTMLElement;
async function open() {
  root = render(<HomeApp />).container;
  await wait();
}

const find = (selector: string) => root.querySelector<HTMLElement>(selector);
const get$ = (selector: string) => {
  const found = find(selector);
  if (!found) throw new Error(`nothing is drawn for ${selector}`);
  return found;
};
const press = async (selector: string) => {
  fireEvent.click(get$(selector));
  await wait();
};
const button = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await wait();
};
const key = async (name: string, over: Record<string, boolean> = {}, on?: Element) => {
  fireEvent.keyDown(on ?? document.activeElement ?? document.body, { key: name, ...over });
  await wait();
};
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.focus;
const said = (words: string) => screen.queryByText(words);

/** The square a widget stands on, as it is drawn. */
const squareOf = (id: string): [number, number] => {
  const el = get$(`.place[data-key="${id}"]`);
  const size = el.querySelector('.wg')!.className.match(/wg-(\dx\d)/)![1] as WidgetSize;
  const col = Math.round((Number(el.dataset.x) - BOX.left) / 154);
  const bottom = slot(BOX, { id, size, col, row: 0 })[1];
  return [col, Math.round((bottom - Number(el.dataset.y)) / 154)];
};

const storedPlaces = (ratio = '16:10'): Place[] | undefined =>
  JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null')?.own?.['board-shelf']?.[ratio];
const storedAt = (id: string) => {
  const found = storedPlaces()?.find((p) => p.id === id);
  return found ? [found.col, found.row, found.size] : null;
};

/** Writes a layout as if Home had stored it before. */
const keep = (places: Place[]) =>
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      version: 1,
      project: 'p1',
      days: 7,
      movement: 'still',
      layout: 'board-shelf',
      own: { 'board-shelf': { '16:10': places } },
    }),
  );
const at = (id: string, size: WidgetSize, col: number, row: number): Place => ({ id, size, col, row });

const gallery = async () => {
  await open();
  await press('[data-focus="widgets"]');
};
const arrange = async () => {
  await gallery();
  await button('Arrange');
};

describe('the gallery', () => {
  it('opens with the focus in its field, and Done or Escape give it back to "Widgets"', async () => {
    await gallery();
    expect(screen.getByRole('dialog', { name: 'Widgets' })).toBeTruthy();
    expect(focused()).toBe('find');
    await button('Done');
    expect(find('.gallery')).toBeNull();
    expect(focused()).toBe('widgets');
    await press('[data-focus="widgets"]');
    await key('Escape');
    expect(find('.gallery')).toBeNull();
    expect(focused()).toBe('widgets');
  });

  it('adds a widget on the first free place, gives a row, stores it, and takes it off again', async () => {
    await gallery();
    await press('.cat:nth-of-type(3)');
    await press('[data-focus="add:at_work"]');
    expect(said('At work is on Home. The board gave it a row.')).toBeTruthy();
    expect(storedAt('at_work')).toEqual([0, 2, '2x1']);
    expect(find('.place[data-key="at_work"]')).toBeTruthy();
    await press('[data-focus="add:at_work"]');
    expect(said('At work is off Home. Its data stays on the board.')).toBeTruthy();
    expect(find('.place[data-key="at_work"]')).toBeNull();
    expect(storedAt('at_work')).toBeNull();
  });

  it('says that there is no room, and adds nothing', async () => {
    const full = [0, 1, 2].flatMap((row) =>
      [0, 2, 4, 6, 8].map((col) => ({ ...at('ticket', '2x1', col, row), ticket: `KAN-${row}${col}` })),
    );
    keep(full);
    await gallery();
    await press('.cat:nth-of-type(3)');
    await press('[data-focus="add:at_work"]');
    expect(said('No room. Take one off or choose a smaller size.')).toBeTruthy();
    expect(storedPlaces()).toHaveLength(15);
  });

  it('offers a widget "For you now" only while its sentence is true', async () => {
    await gallery();
    expect(find('[data-focus="add:review"]')).toBeNull();
    cleanup();
    get.mockImplementation(() =>
      Promise.resolve({ status: 200, data: { ...snapshot(), reviews: [{ key: 'KAN-1', title: 'x' }] }, headers: {} }),
    );
    await gallery();
    expect(find('[data-focus="add:review"]')).toBeTruthy();
    expect(said('1 review is asked of you.')).toBeTruthy();
  });

  it('changes the size of a widget that is on Home at once', async () => {
    await gallery();
    await press('.cat:nth-of-type(4)');
    await button('Claude usage, 1 × 1');
    expect(storedAt('claude_usage')).toEqual([4, 0, '1x1']);
    expect(screen.getByRole('button', { name: 'Claude usage, 1 × 1' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('rings the widget that is added again, for one second', async () => {
    await gallery();
    await press('.cat:nth-of-type(4)');
    await button('Drag Tokens this week, 2 × 1, to its place');
    expect(said('Tokens this week is already on Home.')).toBeTruthy();
    expect(find('.place.is-seen')?.dataset.key).toBe('tokens');
    await wait(1000);
    expect(find('.place.is-seen')).toBeNull();
    expect(storedPlaces()).toBeUndefined();
  });

  it('asks which ticket; Escape adds nothing, a choice adds it', async () => {
    await gallery();
    await press('.cat:nth-of-type(3)');
    await press('[data-focus="add:ticket"]');
    expect(said('Which ticket?')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('KAN-1 Title of KAN-1');
    await key('Escape');
    expect(said('Which ticket?')).toBeNull();
    expect(focused()).toBe('add:ticket');
    expect(find('.gallery')).toBeTruthy();
    await press('[data-focus="add:ticket"]');
    await button('KAN-2 Title of KAN-2');
    expect(said('KAN-2 is on Home. The board gave it a row.')).toBeTruthy();
    expect(storedPlaces()?.find((p) => p.id === 'ticket')?.ticket).toBe('KAN-2');
    expect(find('.place[data-key="ticket:KAN-2"]')?.textContent).toContain('KAN-2');
  });

  it('says so when the chosen ticket is not on the board, and keeps its place', async () => {
    keep([{ ...at('ticket', '2x1', 0, 0), ticket: 'KAN-99' }]);
    await open();
    expect(get$('.place[data-key="ticket:KAN-99"]').textContent).toBe('TicketKAN-99 is not on the board here.');
  });

  it('asks which column, and the widget shows that one', async () => {
    keep([at('review', '1x1', 9, 0)]);
    await gallery();
    await press('.cat:nth-of-type(5)');
    await press('[data-focus="add:one_column"]');
    expect(document.activeElement?.textContent).toBe('To do');
    await button('Testing');
    expect(said('Testing is on Home.')).toBeTruthy();
    expect(storedPlaces()?.find((p) => p.id === 'one_column')?.column).toBe('testing');
    expect(get$('.place[data-key="one_column:testing"]').textContent).toBe('testingNo ticket is in this column.');
  });

  it('finds a widget by its name or its line, and says when none matches', async () => {
    await gallery();
    const field = screen.getByRole('textbox', { name: 'Find a widget' });
    fireEvent.change(field, { target: { value: 'cypress' } });
    expect(said('Found 1')).toBeTruthy();
    expect(find('[data-focus="add:tokens"]')).toBeTruthy();
    fireEvent.change(field, { target: { value: 'calendar' } });
    expect(said('No widget matches “calendar”')).toBeTruthy();
    await button('Show all again');
    expect((field as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'cypress' } });
    await press('.cat:nth-of-type(2)');
    expect((field as HTMLInputElement).value).toBe('');
  });

  it('keeps a change on screen when it cannot be stored, and stores it on "Try again"', async () => {
    await gallery();
    await press('.cat:nth-of-type(3)');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await press('[data-focus="add:at_work"]');
    expect(said("Couldn't save Home. Your change is still here.")).toBeTruthy();
    expect(find('.place[data-key="at_work"]')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Try again');
    set.mockRestore();
    await button('Try again');
    expect(said('At work is on Home. The board gave it a row.')).toBeTruthy();
    expect(storedAt('at_work')).toEqual([0, 2, '2x1']);
  });

  it('says when the layout cannot be read, and reads it again', async () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('no storage');
    });
    await gallery();
    expect(said("Couldn't read your layout.")).toBeTruthy();
    read.mockRestore();
    await button('Try again');
    expect(said("Couldn't read your layout.")).toBeNull();
    expect(find('.gal-item')).toBeTruthy();
  });

  it('is not offered on the preview shelf of the address', async () => {
    window.history.replaceState(null, '', '/?widgets=next_up:2x1');
    await open();
    expect(find('[data-focus="widgets"]')).toBeNull();
    fireEvent.contextMenu(get$('.place .wg'));
    await wait();
    expect(find('.arrange-bar')).toBeNull();
  });
});

describe('arranging', () => {
  it('hides the header, dims the board and gives the focus to the first take-off button', async () => {
    await arrange();
    expect(find('.dtop')).toBeNull();
    expect(find('[data-focus="widgets"]')).toBeNull();
    expect(find('.dimmed')?.hasAttribute('inert')).toBe(true);
    expect(find('.shelf-arranged')?.hasAttribute('inert')).toBe(true);
    expect(focused()).toBe('rm:your_turn');
    const about = document.getElementById(document.activeElement!.getAttribute('aria-describedby')!)!.textContent;
    expect(about).toBe('Your turn, 2 × 2, column 1, row 1. Arrows move, Shift and arrows size, Delete takes off');
  });

  it('moves, sizes and takes off with the keys, and takes each step back', async () => {
    keep([at('review', '1x1', 0, 0), at('claude_usage', '1x1', 4, 0), at('overdue', '1x1', 9, 0)]);
    await arrange();
    await key('ArrowRight');
    expect(said('Moved Review to column 2, row 1.')).toBeTruthy();
    expect(storedAt('review')).toEqual([1, 0, '1x1']);
    await key('ArrowDown');
    expect(storedAt('review')).toEqual([1, 0, '1x1']);
    get$('[data-focus="rm:claude_usage"]').focus();
    await key('ArrowRight', { shiftKey: true });
    expect(said('Claude usage is now 2 × 1.')).toBeTruthy();
    expect(storedAt('claude_usage')).toEqual([4, 0, '2x1']);
    await key('Delete');
    expect(said('Claude usage is off Home. Its data stays on the board.')).toBeTruthy();
    expect(focused()).toBe('rm:overdue');
    await key('Delete');
    expect(focused()).toBe('add-widgets');
    await key('z', { ctrlKey: true });
    await key('z', { metaKey: true });
    expect(said('Undone.')).toBeTruthy();
    expect(storedAt('claude_usage')).toEqual([4, 0, '2x1']);
    await key('z', { ctrlKey: true });
    await key('z', { ctrlKey: true });
    expect(storedAt('review')).toEqual([0, 0, '1x1']);
    expect(storedAt('claude_usage')).toEqual([4, 0, '1x1']);
  });

  it('takes back 20 steps and no more', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    for (let i = 0; i < 9; i++) await key('ArrowRight');
    for (let i = 0; i < 9; i++) await key('ArrowLeft');
    for (let i = 0; i < 4; i++) await key('ArrowRight');
    for (let i = 0; i < 25; i++) await key('z', { ctrlKey: true });
    // 22 steps: the two oldest stay
    expect(storedAt('review')).toEqual([2, 0, '1x1']);
  });

  it('puts back what stood when arranging began, and that can be taken back', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    await key('ArrowRight');
    await key('ArrowRight');
    await button('Put back');
    expect(said('Put back as it was before arranging.')).toBeTruthy();
    expect(storedAt('review')).toEqual([0, 0, '1x1']);
    await button('Undo');
    expect(storedAt('review')).toEqual([2, 0, '1x1']);
  });

  it('steps through the sizes of a widget with its size button', async () => {
    keep([at('claude_usage', '2x1', 0, 0)]);
    await arrange();
    await button('Claude usage, 2 × 1. Change to 1 × 1');
    expect(storedAt('claude_usage')).toEqual([0, 0, '1x1']);
    await button('Claude usage, 1 × 1. Change to 2 × 1');
    expect(storedAt('claude_usage')).toEqual([0, 0, '2x1']);
  });

  it('lets a line go after five seconds, and Escape is Done', async () => {
    await arrange();
    await key('ArrowRight');
    expect(find('.arrange-note')).toBeTruthy();
    await wait(5000);
    expect(find('.arrange-note')).toBeNull();
    await key('Escape');
    expect(find('.arrange-bar')).toBeNull();
    expect(focused()).toBe('widgets');
  });

  it('starts with a right click or a long press on a widget, not with a click', async () => {
    await open();
    const widget = () => get$('.place[data-key="tokens"] .wg');
    fireEvent(widget(), new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }));
    await wait(300);
    fireEvent(window, new MouseEvent('pointerup'));
    await wait(600);
    expect(find('.arrange-bar')).toBeNull();
    fireEvent(widget(), new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }));
    await wait(550);
    expect(find('.arrange-bar')).toBeTruthy();
    await key('Escape');
    fireEvent.contextMenu(widget());
    await wait();
    expect(find('.arrange-bar')).toBeTruthy();
  });

  it('draws what another window stored, says so, and has nothing to take back', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    await key('ArrowRight');
    keep([at('review', '1x1', 6, 0)]);
    fireEvent(window, new StorageEvent('storage', { key: SETTINGS_KEY }));
    await wait();
    expect(said('Home was changed in another window. That change wins.')).toBeTruthy();
    expect(squareOf('review')).toEqual([6, 0]);
    await key('z', { ctrlKey: true });
    expect(storedAt('review')).toEqual([6, 0, '1x1']);
  });
});

/** The pointer goes down on `on`, moves by `move` and, with `drop`, is let go. */
async function carry(on: Element, from: [number, number], move: [number, number], drop = true) {
  const [clientX, clientY] = from;
  fireEvent(on, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX, clientY }));
  const to = { clientX: clientX + move[0], clientY: clientY + move[1] };
  fireEvent(window, new MouseEvent('pointermove', to));
  await wait();
  if (drop) fireEvent(window, new MouseEvent('pointerup'));
  await wait();
}

/** How far the pointer goes for `cols` to the right and `rows` up. */
const by = (cols: number, rows: number): [number, number] => [cols * 154, -rows * 154];

describe('carrying a widget', () => {
  const grab = (id: string, move: [number, number], drop = true) => {
    const [x, y] = slot(
      BOX,
      storedPlaces()!.find((p) => p.id === id)!,
    );
    return carry(get$(`[data-grab="${id}"]`), [x + 10, y + 10], move, drop);
  };

  beforeEach(() => keep([at('review', '1x1', 0, 0), at('overdue', '1x1', 3, 0)]));

  it('moves it to the square under the hand, with a mark while it is carried', async () => {
    await arrange();
    await grab('review', by(5, 0), false);
    expect(find('.drop')).toBeTruthy();
    expect(find('.place.is-carried')?.dataset.key).toBe('review');
    fireEvent(window, new MouseEvent('pointerup'));
    await wait();
    expect(said('Review moved.')).toBeTruthy();
    expect(storedAt('review')).toEqual([5, 0, '1x1']);
  });

  it('selects no text while a widget is carried, so the next drag is not the text of the page', async () => {
    await arrange();
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    fireEvent(get$('[data-grab="review"]'), down);
    expect(down.defaultPrevented).toBe(true);
    fireEvent(window, new MouseEvent('pointerup'));
  });

  it('lets two change places', async () => {
    await arrange();
    await grab('review', by(3, 0));
    expect(said('Review and Overdue changed places.')).toBeTruthy();
    expect(storedAt('review')).toEqual([3, 0, '1x1']);
    expect(storedAt('overdue')).toEqual([0, 0, '1x1']);
  });

  it('does nothing under 6 px, with Escape, or when it is let go above the shelf', async () => {
    await arrange();
    await grab('review', [4, 4]);
    expect(find('.drop')).toBeNull();
    await grab('review', by(5, 0), false);
    await key('Escape');
    expect(find('.drop')).toBeNull();
    expect(find('.arrange-bar')).toBeTruthy();
    fireEvent(window, new MouseEvent('pointerup'));
    await grab('review', [0, -700]);
    expect(storedAt('review')).toEqual([0, 0, '1x1']);
  });

  it('brings a widget out of the gallery, and ends in arranging', async () => {
    await gallery();
    await press('.cat:nth-of-type(3)');
    const [x, y] = slot(BOX, at('at_work', '2x1', 6, 0));
    const picture = get$('[data-focus="add:at_work"]').closest('.gal-item')!.querySelector('.gal-prev')!;
    // the picture is carried by its middle
    await carry(picture, [700, 300], [x + 140 - 700, y + 70 - 300]);
    expect(find('.arrange-bar')).toBeTruthy();
    expect(find('.gallery')).toBeNull();
    expect(storedAt('at_work')).toEqual([6, 0, '2x1']);
  });
});

/** A window of seven squares, where the whole 16:10 shelf of ten has no room. */
const narrow = () => {
  window.innerWidth = 1000;
  window.innerHeight = 640;
};

/** The picture of a widget in the gallery. */
const picture = (id: string) => get$(`[data-focus="add:${id}"]`).closest('.gal-item')!.querySelector('.gal-prev')!;

/** Drags a picture out of the gallery onto a square and lets go. */
const bring = async (category: number, id: string, col: number, row: number) => {
  await press(`.cat:nth-of-type(${category})`);
  const [x, y] = slot(BOX, at(id, '2x1', col, row));
  await carry(picture(id), [700, 300], [x + 140 - 700, y + 70 - 300]);
};

/** A pointer event of one finger. */
const finger = (type: string, pointerId: number, x = 0, y = 0) => {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
};

describe('a window too narrow for the whole shelf', () => {
  it('stores the whole list, so that only what was changed differs', async () => {
    narrow();
    await arrange();
    await button('Take off Your turn');
    const whole = defaultPlaces('16x10', 10);
    expect(storedPlaces()).toEqual(whole.filter((p) => p.id !== 'your_turn'));
    await button('Undo');
    expect(storedPlaces()).toEqual(whole);
  });

  it('focuses a widget that is drawn', async () => {
    narrow();
    keep([at('review', '1x1', 9, 0), at('overdue', '1x1', 0, 0)]);
    await arrange();
    expect(focused()).toBe('rm:overdue');
  });

  it('keeps the arrange bar inside the window', async () => {
    window.innerWidth = 560;
    window.innerHeight = 900;
    await arrange();
    const { left, width } = get$('.arrange-bar').style;
    const box = boxOf(560, 900);
    expect(parseFloat(left)).toBeGreaterThanOrEqual(0);
    expect(parseFloat(left) + parseFloat(width)).toBeLessThanOrEqual(box.width);
  });
});

describe('where the focus goes when what held it is gone', () => {
  const stands = () => keep([at('review', '1x1', 0, 0)]);

  it('goes to "Add widgets" after "Try again" while arranging', async () => {
    stands();
    await arrange();
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await key('ArrowRight');
    expect(document.activeElement?.textContent).toBe('Try again');
    set.mockRestore();
    await button('Try again');
    expect(focused()).toBe('add-widgets');
  });

  it('goes to "Add widgets" when a question about a dropped widget is left', async () => {
    stands();
    await gallery();
    await bring(3, 'ticket', 4, 0);
    expect(said('Which ticket?')).toBeTruthy();
    await key('Escape');
    expect(focused()).toBe('add-widgets');
  });

  it('goes to "Add widgets" when the chosen widget finds no room', async () => {
    keep(
      [0, 1, 2].flatMap((row) =>
        [0, 2, 4, 6, 8].map((col) => ({ ...at('ticket', '2x1', col, row), ticket: `KAN-${row}${col}` })),
      ),
    );
    await gallery();
    await bring(3, 'ticket', 4, 0);
    await button('KAN-1 Title of KAN-1');
    expect(said('No room. Take one off or choose a smaller size.')).toBeTruthy();
    expect(focused()).toBe('add-widgets');
  });

  it('goes to "Add widgets" when the focused widget is undone', async () => {
    stands();
    await gallery();
    await bring(3, 'at_work', 4, 0);
    get$('[data-focus="rm:at_work"]').focus();
    await key('z', { ctrlKey: true });
    expect(find('.place[data-key="at_work"]')).toBeNull();
    expect(focused()).toBe('add-widgets');
  });

  it('goes to "Add widgets" when another window takes the focused widget off', async () => {
    stands();
    await arrange();
    expect(focused()).toBe('rm:review');
    keep([at('overdue', '1x1', 0, 0)]);
    fireEvent(window, new StorageEvent('storage', { key: SETTINGS_KEY }));
    await wait();
    expect(focused()).toBe('add-widgets');
  });
});

describe('after the first review', () => {
  it('takes off one Ticket widget at a time, the last one added, and names it', async () => {
    keep([
      { ...at('ticket', '2x1', 0, 0), ticket: 'KAN-1' },
      { ...at('ticket', '2x1', 2, 0), ticket: 'KAN-2' },
    ]);
    await gallery();
    await press('.cat:nth-of-type(3)');
    await press('[data-focus="add:ticket"]');
    expect(said('KAN-2 is off Home. Its data stays on the board.')).toBeTruthy();
    expect(storedPlaces()?.map((p) => p.ticket)).toEqual(['KAN-1']);
  });

  it.each([
    [1024, 640],
    [1280, 720],
    [1366, 768],
    [1600, 1000],
    [1920, 1080],
  ])('ends the gallery above every widget at %i × %i', (width, height) => {
    const box = boxOf(width, height);
    const places = defaultPlaces(box.ratio, box.cols).filter((p) => fits(box, p));
    const bottom = 24 + galleryHeight(box, places);
    places.forEach((p) => expect(bottom).toBeLessThanOrEqual(slot(box, p)[1]));
  });

  it('does not swallow the next Enter after a drag that was given up', async () => {
    await gallery();
    await press('.cat:nth-of-type(3)');
    await carry(picture('at_work'), [700, 300], [0, -100], false);
    await key('Escape');
    fireEvent(window, new MouseEvent('pointerup'));
    await wait();
    await button('Add widgets');
    await press('.cat:nth-of-type(3)');
    fireEvent.click(picture('at_work'));
    await wait();
    expect(storedAt('at_work')).toBeTruthy();
  });

  it('swallows the click that ends a long press, and only that one', async () => {
    await open();
    const widget = () => get$('.place[data-key="tokens"] .wg');
    const click = () => fireEvent.click(widget());
    fireEvent(widget(), new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }));
    await wait(550);
    fireEvent(window, new MouseEvent('pointerup'));
    expect(click()).toBe(false);
    await key('Escape');
    fireEvent(widget(), new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }));
    await wait(550);
    fireEvent(window, new MouseEvent('pointerup'));
    await wait();
    await key('Escape');
    expect(click()).toBe(true);
  });

  it('puts back what stood when arranging first began, also after a look into the gallery', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    await key('ArrowRight');
    await button('Add widgets');
    await button('Arrange');
    await button('Put back');
    expect(storedAt('review')).toEqual([0, 0, '1x1']);
  });

  it('leaves Escape to a widget that used it', async () => {
    await gallery();
    const used = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    used.preventDefault();
    fireEvent(document.body, used);
    await wait();
    expect(find('.gallery')).toBeTruthy();
  });

  it('keeps following the first finger when a second one touches', async () => {
    keep([at('review', '1x1', 0, 0), at('overdue', '1x1', 9, 0)]);
    await arrange();
    const [x, y] = slot(BOX, at('review', '1x1', 0, 0));
    fireEvent(get$('[data-grab="review"]'), finger('pointerdown', 1, x + 10, y + 10));
    fireEvent(window, finger('pointermove', 1, x + 10 + 5 * 154, y + 10));
    fireEvent(get$('[data-grab="overdue"]'), finger('pointerdown', 2, 10, 10));
    fireEvent(window, finger('pointermove', 2, 900, 900));
    fireEvent(window, finger('pointerup', 2, 900, 900));
    await wait();
    expect(find('.place.is-carried')?.dataset.key).toBe('review');
    fireEvent(window, finger('pointerup', 1, x + 10 + 5 * 154, y + 10));
    await wait();
    expect(storedAt('review')).toEqual([5, 0, '1x1']);
  });

  it('says that there is nothing to undo, also after "Put back" changed nothing', async () => {
    await arrange();
    await button('Undo');
    expect(said('Nothing to undo.')).toBeTruthy();
    await button('Put back');
    expect(said('Put back as it was before arranging.')).toBeTruthy();
    await button('Undo');
    expect(said('Nothing to undo.')).toBeTruthy();
    expect(storedPlaces()).toBeUndefined();
  });
});

describe('after the first test round', () => {
  const full = () =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

  it.each(['the gallery', 'arranging'])(
    'keeps the warning after "Done" in %s until the layout is stored',
    async (from) => {
      keep([at('review', '1x1', 0, 0)]);
      await (from === 'arranging' ? arrange() : gallery());
      const set = full();
      if (from === 'arranging') await key('ArrowRight');
      else {
        await press('.cat:nth-of-type(3)');
        await press('[data-focus="add:at_work"]');
      }
      await button('Done');
      expect(said("Couldn't save Home.")).toBeTruthy();
      set.mockRestore();
      await button('Try again');
      expect(said("Couldn't save Home.")).toBeNull();
      expect(focused()).toBe('widgets');
      const added = from === 'arranging' ? storedAt('review') : storedAt('at_work');
      expect(added).toEqual(from === 'arranging' ? [1, 0, '1x1'] : [1, 0, '2x1']);
    },
  );

  it('says it again when the gallery is opened before the layout is stored', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    full();
    await key('ArrowRight');
    await button('Done');
    await press('[data-focus="widgets"]');
    expect(find('.gallery [role="alert"]')?.textContent).toContain("Couldn't save Home.");
  });

  it('gives "Try again" the focus when the layout cannot be read, and the find field after it', async () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('no storage');
    });
    await gallery();
    expect(document.activeElement?.textContent).toBe('Try again');
    read.mockRestore();
    await button('Try again');
    expect(focused()).toBe('find');
  });

  it('leaves the focus where the person left it, on nothing, when nothing was taken away', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    (document.activeElement as HTMLElement).blur();
    const [x, y] = slot(BOX, at('review', '1x1', 0, 0));
    await carry(get$('[data-grab="review"]'), [x + 10, y + 10], [5 * 154, 0]);
    expect(document.activeElement).toBe(document.body);
  });

  it('gives the focus back to the widget when "Delete" of the last one is undone', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    await key('Delete');
    expect(focused()).toBe('add-widgets');
    await key('z', { ctrlKey: true });
    expect(focused()).toBe('rm:review');
  });

  it('fades a widget in when its size changes', async () => {
    const animate = vi.fn();
    Element.prototype.animate = animate;
    keep([at('review', '1x1', 0, 0)]);
    localStorage.setItem(SETTINGS_KEY, localStorage.getItem(SETTINGS_KEY)!.replace('"still"', '"full"'));
    await arrange();
    animate.mockClear();
    await key('ArrowRight', { shiftKey: true });
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], expect.objectContaining({ duration: 180 }));
    delete (Element.prototype as Partial<Element>).animate;
  });
});

describe('what the design draws', () => {
  it('leaves the squares under the drop mark to it, and keeps the carried widget’s button on the widget', async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    const [x, y] = slot(BOX, at('review', '1x1', 0, 0));
    await carry(get$('[data-grab="review"]'), [x + 10, y + 10], [5 * 154, 0], false);
    const mark = get$('.drop').style;
    const free = [...root.querySelectorAll<HTMLElement>('.free')].map((f) => `${f.style.left} ${f.style.top}`);
    expect(free).not.toContain(`${mark.left} ${mark.top}`);
    expect(get$('[data-focus="rm:review"]').style.left).toBe(
      `${parseFloat(get$('.place.is-carried').style.left) - 20}px`,
    );
    fireEvent(window, new MouseEvent('pointerup'));
  });

  it('opens a search without a match on "Show all again"', async () => {
    const found = render(<HomeApp scene={{ mode: 'gallery', start: { query: 'calendar', showAllFocused: true } }} />);
    await wait();
    expect(document.activeElement?.textContent).toBe('Show all again');
    found.unmount();
  });
});

describe('a layout that could not be stored', () => {
  const full = () =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
  const elsewhere = () => fireEvent(window, new StorageEvent('storage', { key: SETTINGS_KEY }));

  /** Arranging with a change that did not reach the storage. */
  const moved = async () => {
    keep([at('review', '1x1', 0, 0)]);
    await arrange();
    const set = full();
    await key('ArrowRight');
    set.mockRestore();
  };

  it('stays when another window changes only something else', async () => {
    await moved();
    localStorage.setItem(SETTINGS_KEY, localStorage.getItem(SETTINGS_KEY)!.replace('"days":7', '"days":30'));
    elsewhere();
    await wait();
    expect(squareOf('review')).toEqual([1, 0]);
    await button('Done');
    expect(said("Couldn't save Home.")).toBeTruthy();
  });

  it('gives way when another window changes the layout itself', async () => {
    await moved();
    keep([at('review', '1x1', 6, 0)]);
    elsewhere();
    await wait();
    expect(squareOf('review')).toEqual([6, 0]);
    await button('Done');
    expect(said("Couldn't save Home.")).toBeNull();
  });

  it('is stored with the next change, also one of another screen ratio', async () => {
    await moved();
    window.innerWidth = 1920;
    window.innerHeight = 1080;
    fireEvent(window, new Event('resize'));
    await wait(500);
    await press('[data-focus="rm:review"]');
    expect(storedPlaces('16:9')).toBeTruthy();
    expect(storedPlaces()?.[0]).toEqual(at('review', '1x1', 1, 0));
    await button('Done');
    expect(said("Couldn't save Home.")).toBeNull();
  });

  const resize = async (wide: number, tall: number) => {
    window.innerWidth = wide;
    window.innerHeight = tall;
    fireEvent(window, new Event('resize'));
    await wait(500);
  };

  it('is stored by Try again from another screen ratio, which stores none of its own', async () => {
    await moved();
    await resize(1920, 1080);
    await button('Done');
    await button('Try again');
    expect(storedPlaces()?.[0]).toEqual(at('review', '1x1', 1, 0));
    expect(storedPlaces('16:9')).toBeUndefined();
  });

  it('gives way to a change of its ratio stored while another ratio is shown', async () => {
    await moved();
    await resize(1920, 1080);
    keep([at('review', '1x1', 6, 0)]);
    elsewhere();
    await resize(1600, 1000);
    expect(squareOf('review')).toEqual([6, 0]);
  });
});
