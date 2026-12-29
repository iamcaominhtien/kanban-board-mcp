/** How a widget writes a number, a time and an age (`design/detail/desk.js`). */

/** "999", "1.2k", "12k", "693M": a widget has no room for more digits. */
export function short(value: number): string {
  if (value >= 999_500) return `${trim(value / 1_000_000, value >= 99_999_500 ? 0 : 1)}M`;
  if (value > 999) return `${trim(value / 1000, value >= 99_950 ? 0 : 1)}k`;
  return String(value);
}

const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.0$/, '');

/** "16:40" or "4:40 PM": the hours and the zone of this computer. */
export const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** "Thu 16:40" when `iso` is another day than `now`. */
export function when(iso: string, now: number): string {
  const at = new Date(iso);
  if (at.toDateString() === new Date(now).toDateString()) return clock(iso);
  return `${at.toLocaleDateString('en-GB', { weekday: 'short' })} ${clock(iso)}`;
}

/** "5 min", "3 h", "2 d": how long ago. */
export function age(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`;
}

/** The weekday of a date written `2026-10-14`, whatever the zone. */
export const weekday = (day: string): string =>
  new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

/**
 * "since Monday", or "since 3 Oct" once a weekday alone would name another week.
 * @param day - A date written `2026-10-12`.
 */
export function sinceDay(day: string, now: number): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00`);
  if (now - date.getTime() < 7 * 86_400_000) return `since ${weekday(day)}`;
  return `since ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}
