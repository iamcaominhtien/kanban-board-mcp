// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addressOf, askApp, takeAsked } from './actions';
import { BACKUP_KEY, DEFAULTS, loadSettings, SETTINGS_KEY, useHomeSettings } from './settings';

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete window.electronAPI;
  vi.restoreAllMocks();
});

const stored = (value: unknown) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));

describe('what Home remembers', () => {
  it('reads what it wrote', () => {
    stored({ version: 1, project: 'p2', days: 'all', movement: 'calm' });
    expect(loadSettings()).toEqual({ version: 1, project: 'p2', days: 'all', movement: 'calm' });
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
  });

  it('opens a file written before widgets could be arranged, unchanged', () => {
    const today = '{"version":1,"project":"p1","days":7,"movement":"full"}';
    localStorage.setItem(SETTINGS_KEY, today);
    expect(loadSettings()).toEqual(JSON.parse(today));
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(today);
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
  });

  it('keeps arranged places beside the rest, and reads a file that names only some things', () => {
    const own = { 'board-shelf': { '16:10': [{ id: 'review', size: '1x1', col: 0, row: 0 }] } };
    stored({ ...DEFAULTS, layout: 'board-shelf', own });
    expect(loadSettings()).toEqual({ ...DEFAULTS, layout: 'board-shelf', own });
    stored({ version: 1, layout: 'board-shelf', own });
    expect(loadSettings()).toEqual({ ...DEFAULTS, layout: 'board-shelf', own });
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
  });

  it('drops only the places it cannot read, keeps the rest, and sets the old text aside', () => {
    const good = { id: 'review', size: '1x1', col: 0, row: 0 };
    const rest = { version: 1, project: 'p2', days: 30, movement: 'calm', layout: 'board-shelf' };
    const own = { 'board-shelf': { '16:10': [good, { ...good, id: 'x', col: 'left' }], '16:9': 'none' } };
    const text = JSON.stringify({ ...rest, own });
    localStorage.setItem(SETTINGS_KEY, text);
    const kept = { ...rest, own: { 'board-shelf': { '16:10': [good] } } };
    expect(loadSettings()).toEqual(kept);
    expect(localStorage.getItem(BACKUP_KEY)).toBe(text);
    expect(loadSettings()).toEqual(kept);
  });

  it('shows what it could read, and writes over nothing, while there is no room for a backup', () => {
    const rest = { version: 1, project: 'p2', days: 30, movement: 'calm', layout: 'board-shelf' };
    const bad = { id: 'x', size: '9x9', col: 0, row: 0 };
    const text = JSON.stringify({ ...rest, own: { 'board-shelf': { '16:10': [bad] } } });
    localStorage.setItem(SETTINGS_KEY, text);
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.startsWith(BACKUP_KEY)) throw new Error('full');
      real.call(this, key, value);
    });
    expect(loadSettings()).toEqual({ ...rest, own: { 'board-shelf': { '16:10': [] } } });
    const { result } = renderHook(() => useHomeSettings());
    let stored = true;
    act(() => {
      stored = result.current[1]({ days: 1 });
    });
    expect(stored).toBe(false);
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(text);
  });

  it.each(['full', 'calm', 'still'] as const)('keeps the movement "%s"', (movement) => {
    stored({ version: 1, project: null, days: 7, movement });
    expect(loadSettings().movement).toBe(movement);
  });

  // whether titles were hidden cannot be read either
  const unread = { ...DEFAULTS, lock: { titles: 'hidden' } };
  it.each([
    ['a newer version', JSON.stringify({ version: 2, project: 'p1', days: 7, movement: 'full' })],
    ['a broken text', '{"version":1,'],
    ['a wrong period', JSON.stringify({ version: 1, project: null, days: 3, movement: 'full' })],
    ['not an object', '7'],
  ])('uses the defaults for %s, keeps the old text and hides titles on the lock screen', (_name, text) => {
    localStorage.setItem(SETTINGS_KEY, text);
    expect(loadSettings()).toEqual(unread);
    expect(localStorage.getItem(BACKUP_KEY)).toBe(text);
    // the next read finds nothing to set aside, so the kept text stays
    expect(loadSettings()).toEqual(unread);
    expect(localStorage.getItem(BACKUP_KEY)).toBe(text);
  });

  it('never writes over a text it set aside before', () => {
    for (const text of ['first', 'second', 'first', 'third']) {
      localStorage.setItem(SETTINGS_KEY, text);
      loadSettings();
    }
    expect(
      [BACKUP_KEY, `${BACKUP_KEY}.2`, `${BACKUP_KEY}.3`, `${BACKUP_KEY}.4`].map((k) => localStorage.getItem(k)),
    ).toEqual(['first', 'second', 'third', null]);
  });

  it('keeps a change and follows one made in another window', () => {
    const { result } = renderHook(() => useHomeSettings());
    act(() => result.current[1]({ project: 'p2', days: 30 }));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) as string)).toMatchObject({ project: 'p2', days: 30 });
    act(() => {
      stored({ version: 1, project: 'p3', days: 1, movement: 'full' });
      window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY }));
    });
    expect(result.current[0]).toMatchObject({ project: 'p3', days: 1 });
  });
});

describe('asking the app', () => {
  const ticket = { command: 'open-ticket', project: 'p 1', ticket: 'KAN-140' } as const;

  it('has an address for each thing', () => {
    expect(addressOf(ticket)).toBe('?proj=p+1&ticket=KAN-140&from=home');
    expect(addressOf({ command: 'open-board', project: 'p1' })).toBe('?proj=p1');
    expect(addressOf({ command: 'open-column', project: 'p1', status: 'in-progress' })).toBe(
      '?proj=p1&column=in-progress',
    );
    expect(addressOf({ command: 'new-ticket', project: 'p1' })).toBe('?proj=p1&new=ticket');
    expect(addressOf({ command: 'new-project' })).toBe('?new=project');
  });

  it('reads back what the app does not read by itself and takes it out of the address', () => {
    const url = new URL('http://localhost/?proj=p1&column=review');
    expect(takeAsked(url)).toEqual({ command: 'open-column', project: 'p1', status: 'review' });
    expect(url.search).toBe('?proj=p1');
    expect(takeAsked(new URL('http://localhost/?proj=p1&new=ticket'))).toEqual({
      command: 'new-ticket',
      project: 'p1',
    });
    expect(takeAsked(new URL('http://localhost/?new=project'))).toEqual({ command: 'new-project' });
    expect(takeAsked(new URL('http://localhost/?proj=p1&ticket=KAN-1'))).toBeNull();
    // a card of Home: the app is asked, so it can say when the ticket is not there any more
    const card = new URL('http://localhost/?proj=p1&ticket=KAN-1&from=home');
    expect(takeAsked(card)).toEqual({ command: 'open-ticket', project: 'p1', ticket: 'KAN-1' });
    expect(card.search).toBe('?proj=p1&ticket=KAN-1');
  });

  it('asks the desktop app, or opens a new tab in a browser', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    askApp(ticket);
    expect(open).toHaveBeenCalledWith(expect.stringContaining('?proj=p+1&ticket=KAN-140'), '_blank', 'noopener');
    const homeAction = vi.fn();
    window.electronAPI = { homeAction } as unknown as Window['electronAPI'];
    askApp(ticket);
    expect(homeAction).toHaveBeenCalledWith(ticket);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
