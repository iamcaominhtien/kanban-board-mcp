import { describe, expect, it } from 'vitest';
import { cardLabel, cardOf, fill, since, stepLine, type CardView } from './cards';
import { boxOf, fits, floorOf, rowsAsked, shelfRows, shownColumns, slot, type Place } from './layout';
import { defaultPlaces } from './places';
import { defaultPlaces } from './places';
import type { HomeColumn, HomeTicket } from './types';

const column = (status: HomeColumn['status']): HomeColumn => ({ status, name: status, total: 0, tickets: [] });
const SIX = (['backlog', 'todo', 'in-progress', 'review', 'testing', 'done'] as const).map(column);

const ticket = (over: Partial<HomeTicket> = {}): HomeTicket => ({
  key: 'KAN-1',
  title: 'Short title',
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: null,
  tasksDone: 0,
  tasksTotal: 0,
  person: { name: 'Ha My', initials: 'HM' },
  worker: null,
  note: null,
  runId: null,
  startedAt: null,
  lastStepAt: null,
  ...over,
});

describe('the design box', () => {
  it('is the design size of the nearest ratio at that size', () => {
    expect(boxOf(1600, 1000)).toMatchObject({ ratio: '16x10', cols: 10, width: 1600, height: 1000, zoom: 1 });
    expect(boxOf(1920, 1080)).toMatchObject({ ratio: '16x9', cols: 12, zoom: 1 });
    expect(boxOf(2560, 1080)).toMatchObject({ ratio: '21x9', cols: 16, zoom: 1 });
    expect(boxOf(1080, 1920)).toMatchObject({ ratio: '9x16', cols: 6, zoom: 1 });
    expect(boxOf(1600, 1000).left).toBe(37);
    expect(boxOf(1600, 1000).head).toBe(158);
  });

  it('scales the whole grid between 0.8 and 1.6 and holds fewer squares when narrower', () => {
    expect(boxOf(1440, 900).zoom).toBeCloseTo(0.9);
    expect(boxOf(3840, 2400).zoom).toBe(1.6);
    const small = boxOf(1024, 640);
    expect(small.zoom).toBe(0.8);
    expect(small.cols).toBe(7);
  });

  it('grows with the text zoom of the app, whose window holds fewer CSS pixels then', () => {
    const zoomed = boxOf(1067, 667, 1.5);
    expect(zoomed.zoom).toBeCloseTo(1, 2);
    expect(zoomed.cols).toBeLessThan(10);
  });

  it('keeps Backlog from 12 squares and drops the columns a narrow window would cut', () => {
    expect(shownColumns(boxOf(1600, 1000), SIX).map((c) => c.status)).toEqual([
      'todo',
      'in-progress',
      'review',
      'testing',
      'done',
    ]);
    expect(shownColumns(boxOf(1920, 1080), SIX)).toHaveLength(6);
    expect(shownColumns(boxOf(1024, 640), SIX).map((c) => c.status)).toEqual(['todo', 'in-progress', 'review']);
  });

  it('draws only the places that fit, and a widget in a third row moves the floor of the columns up', () => {
    const box = boxOf(1600, 1000);
    const places = defaultPlaces(box.ratio, box.cols);
    expect(places).toHaveLength(11);
    expect(places.every((p) => fits(box, p))).toBe(true);
    expect(slot(box, places.find((p) => p.id === 'open_board') as Place)).toEqual([37 + 8 * 154, 774]);
    const third: Place[] = [...places, { id: 'at_work', size: '2x1', col: 0, row: 2 }];
    expect(rowsAsked(box, places)).toBe(2);
    expect(rowsAsked(box, third)).toBe(3);
    const floor = (list: Place[]) => floorOf(box, 0, shelfRows(box, rowsAsked(box, list)));
    expect(floor(places) - floor(third)).toBe(154);
    expect(fits(boxOf(1024, 640), places.find((p) => p.id === 'new_ticket') as Place)).toBe(false);
  });
});

describe('a card', () => {
  const none = new Set<string>();

  it('takes its colour from why it is there', () => {
    const run = { kind: 'team', name: 'Backend team', color: null, role: 'lead', state: 'work' } as const;
    expect(cardOf(ticket({ why: 'waits' }), none).tone).toBe('waits');
    expect(cardOf(ticket({ why: 'running', worker: run }), none)).toMatchObject({ tone: 'running', who: 'BE' });
    expect(cardOf(ticket({ why: 'running', worker: { ...run, kind: 'outside' } }), none)).toMatchObject({
      tone: 'own',
      who: 'CC',
    });
    expect(cardOf(ticket({ why: 'quiet', worker: run }), none)).toMatchObject({ tone: 'idle', grows: true });
    expect(cardOf(ticket({ why: 'failed' }), none).tone).toBe('failed');
    expect(cardOf(ticket({ status: 'done' }), none).tone).toBe('done');
    expect(cardOf(ticket({ status: 'in-progress' }), none).tone).toBe('idle');
    expect(cardOf(ticket(), none).tone).toBe('');
  });

  it('says its key under a short title, also with Vietnamese letters, and who is asked to review', () => {
    expect(cardOf(ticket(), none).sub).toBe('KAN-1');
    expect(cardOf(ticket({ title: 'Sổ tay công thức nấu ăn của mẹ' }), none).sub).toBe('');
    expect(cardOf(ticket({ why: 'review' }), new Set(['KAN-1'])).sub).toBe('KAN-1, asks for your review');
  });

  it('is read without a dangling space when there is nothing more to say', () => {
    expect(cardLabel(cardOf(ticket({ person: null }), none), false)).toBe('KAN-1, Short title.');
    expect(cardLabel(cardOf(ticket(), none), false)).toBe('KAN-1, Short title. Ha My');
  });

  it('counts the time since a step began in minutes, hours and days', () => {
    const now = Date.parse('2026-10-14T14:32:00Z');
    expect(since('2026-10-14T14:30:00Z', now)).toBe('2 min');
    expect(since('2026-10-14T09:00:00Z', now)).toBe('5 h');
    expect(since('2026-10-11T09:00:00Z', now)).toBe('3 d');
    const card = cardOf(ticket({ tasksDone: 3, tasksTotal: 5, startedAt: '2026-10-14T14:30:00Z' }), none);
    expect(stepLine(card, now)).toBe('3 of 5, 2 min');
  });

  it('grows from the top while all the half cards still fit, and Done shows three at most', () => {
    const card = (grows: boolean): CardView => ({ ...cardOf(ticket(), none), grows });
    const list = [card(true), card(true), card(false)];
    expect(fill(list, 4 * 77, 'in-progress').map(([, whole]) => whole)).toEqual([true, false, false]);
    expect(fill(list, 5 * 77, 'in-progress').map(([, whole]) => whole)).toEqual([true, true, false]);
    expect(fill(list, 2 * 77, 'todo')).toHaveLength(2);
    expect(fill([card(false), card(false), card(false), card(false)], 1000, 'done')).toHaveLength(3);
    expect(fill(list, -5, 'todo')).toEqual([]);
  });
});

describe('a window too narrow for the whole shelf', () => {
  it('keeps the widgets that open the app on screen, side by side rows as before', () => {
    const box = boxOf(1024, 640);
    expect(box.cols).toBe(7);
    const places = defaultPlaces(box.ratio, box.cols).filter((p) => fits(box, p));
    const of = (id: string) => places.find((p) => p.id === id);
    expect(of('new_ticket')).toMatchObject({ col: 6, row: 1 });
    expect(of('open_board')).toMatchObject({ col: 5, row: 0 });
    // a wide window leaves them where the design puts them
    expect(defaultPlaces('16x10', 10).find((p) => p.id === 'open_board')).toMatchObject({ col: 8, row: 0 });
  });
});

describe('a window with fewer squares than the layout', () => {
  it('draws no widget over another', () => {
    for (const ratio of ['16x10', '16x9', '21x9', '9x16'] as const) {
      for (let cols = 6; cols <= 16; cols += 1) {
        const taken = defaultPlaces(ratio, cols).flatMap(({ col, row, size }) => {
          const [wide, tall] = size.split('x').map(Number);
          return Array.from({ length: wide * tall }, (_, i) => `${col + (i % wide)}/${row + Math.floor(i / wide)}`);
        });
        expect(new Set(taken).size, `${ratio} with ${cols}`).toBe(taken.length);
      }
    }
  });
});
