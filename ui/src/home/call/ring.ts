/** The one soft sound of a call: the app's sound, silent with the app's sound off, once a minute (`#517`). */
import { client } from '../../api/client';
import type { NotificationSettings } from '../../api/notificationSettings';
import { playNotificationSound } from '../../utils/notificationSound';
import { claimQuestionSound } from '../../utils/questionSound';

/** Plays the question sound for a call: the desktop app when it can, else this page, when the sound is on. */
export async function ring(): Promise<void> {
  // the desktop app knows the setting and keeps the minute together with its own notices
  if (await window.electronAPI?.homeCallSound?.()) return;
  let settings: NotificationSettings | undefined;
  try {
    settings = (await client.get<NotificationSettings>('/notifications/settings')).data;
  } catch {
    return; // whether sound is off is not known: stay silent
  }
  if (settings?.sound === false || !claimQuestionSound()) return;
  await playNotificationSound(settings?.soundName ?? 'chime');
}
