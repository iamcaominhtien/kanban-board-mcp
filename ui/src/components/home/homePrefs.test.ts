// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import shortcuts from '../shortcuts/shortcuts.json';
import { readHomePrefs, writeHomePref } from './homePrefs';

describe('home settings', () => {
  afterEach(() => localStorage.clear());

  it('is all off until changed, and keeps what is written', () => {
    expect(readHomePrefs()).toEqual({ startOnHome: false, idleMinutes: 0, showTitles: false });
    writeHomePref('startOnHome', true);
    writeHomePref('idleMinutes', 5);
    writeHomePref('showTitles', true);
    expect(readHomePrefs()).toEqual({ startOnHome: true, idleMinutes: 5, showTitles: true });
    writeHomePref('showTitles', false);
    expect(readHomePrefs().showTitles).toBe(false);
  });

  it('falls back to the default on a value it does not know', () => {
    localStorage.setItem('kb.lock.idleMinutes', '7');
    localStorage.setItem('kb.home.startOnHome', 'yes');
    expect(readHomePrefs()).toMatchObject({ idleMinutes: 0, startOnHome: false });
    localStorage.setItem('kb.lock.idleMinutes', 'soon');
    expect(readHomePrefs().idleMinutes).toBe(0);
  });

  it('lists Alt+L in the shortcuts window', () => {
    const lock = shortcuts.groups.flatMap((g) => g.items).find((i) => i.id === 'lock');
    expect(lock?.keys).toEqual(['Alt', 'L']);
  });
});
