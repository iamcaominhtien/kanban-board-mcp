/** The one soft sound of a call: the app's sound, silent with the app's sound off, once a minute (`#517`). */
import { client } from '../../api/client';
import type { NotificationSettings } from '../../api/notificationSettings';
import { playNotificationSound } from '../../utils/notificationSound';
import { claimQuestionSound } from '../../utils/questionSound';

const two = (n: number): string => String(n).padStart(2, '0');

/** Whether the quiet hours of the settings hold now, read as the board reads them (`in_quiet_hours`). */
export function inQuietHours(quiet: NotificationSettings['quiet'] | undefined, now: Date = new Date()): boolean {
  if (!quiet?.on) return false;
  const { start = '22:00', end = '08:00' } = quiet;
  if (start === end) return false;
  const time = `${two(now.getHours())}:${two(now.getMinutes())}`;
  return start < end ? start <= time && time < end : time >= start || time < end;
}

/** Plays the question sound for a call: the desktop app when it can, else this page, when the sound is on. */
export async function ring(): Promise<void> {
  // the desktop app knows the setting and the quiet hours, and keeps the minute with its own notices; the minute of
  // this browser's toasts is taken first
  const desktop = window.electronAPI?.homeCallSound;
  if (desktop) {
    if (!claimQuestionSound()) return;
    if (await desktop()) return;
  }
  let settings: NotificationSettings | undefined;
  try {
    settings = (await client.get<NotificationSettings>('/notifications/settings')).data;
  } catch {
    return; // whether sound is off is not known: stay silent
  }
  if (settings?.sound === false || inQuietHours(settings?.quiet)) return;
  // one a minute with those toasts, spent only now that a sound is certain
  if (!desktop && !claimQuestionSound()) return;
  await playNotificationSound(settings?.soundName ?? 'chime');
}
