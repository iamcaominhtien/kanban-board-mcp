// @vitest-environment jsdom
/** The one sound of a call: once a minute, never with the sound off or in quiet hours (`#517`). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playNotificationSound } from '../../utils/notificationSound';
import { claimQuestionSound } from '../../utils/questionSound';
import { inQuietHours, ring } from './ring';

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));
vi.mock('../../utils/notificationSound', () => ({ playNotificationSound: vi.fn(() => Promise.resolve()) }));

const settings = (over: object = {}) => ({
  data: { sound: true, soundName: 'drop', quiet: { on: false, start: '22:00', end: '08:00' }, ...over },
});
const at = (time: string) => new Date(`2026-10-14T${time}:00`);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at('23:30'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
  delete window.electronAPI;
});

describe('inQuietHours', () => {
  it.each([
    ['22:00', '08:00', '23:30', true],
    ['22:00', '08:00', '07:59', true],
    ['22:00', '08:00', '08:00', false],
    ['22:00', '08:00', '12:00', false],
    ['09:00', '17:00', '09:00', true],
    ['09:00', '17:00', '17:00', false],
    ['09:00', '09:00', '09:00', false],
  ])('from %s to %s, at %s: %s', (start, end, time, quiet) => {
    expect(inQuietHours({ on: true, start, end }, at(time))).toBe(quiet);
  });

  it('is never quiet when they are off', () => {
    expect(inQuietHours({ on: false, start: '00:00', end: '23:59' }, at('12:00'))).toBe(false);
    expect(inQuietHours(undefined)).toBe(false);
  });
});

describe('ring', () => {
  it('plays the chosen sound', async () => {
    http.get.mockResolvedValue(settings());
    await ring();
    expect(playNotificationSound).toHaveBeenCalledWith('drop');
  });

  it.each([{ sound: false }, { quiet: { on: true, start: '22:00', end: '08:00' } }])(
    'stays silent with %o',
    async (over) => {
      http.get.mockResolvedValue(settings(over));
      await ring();
      expect(playNotificationSound).not.toHaveBeenCalled();
    },
  );

  it('leaves the minute to the toasts when it cannot tell whether sound is off', async () => {
    http.get.mockRejectedValue(new Error('offline'));
    await ring();
    expect(claimQuestionSound()).toBe(true);
  });

  it('does not ask the desktop app when a toast has sounded within the minute', async () => {
    const homeCallSound = vi.fn(() => Promise.resolve(true));
    window.electronAPI = { homeCallSound } as unknown as Window['electronAPI'];
    claimQuestionSound();
    await ring();
    expect(homeCallSound).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    await ring();
    expect(homeCallSound).toHaveBeenCalledTimes(1);
    // and a toast that comes now stays silent
    expect(claimQuestionSound()).toBe(false);
  });
});
