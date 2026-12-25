/** "5 minutes ago", "yesterday", "19 Dec": when something was deleted. */
export function deletedWhen(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (!(minutes >= 1)) return 'just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 4) return `${days} days ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** The name shown for who did something: "You" for yourself. */
export function byWhom(actor: string, me: string): string {
  if (actor === me) return 'You';
  return actor === 'agent' ? 'AI' : actor;
}

const two = (n: number) => String(n).padStart(2, '0');
const clock = (d: Date, seconds = false) =>
  `${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`;

/** The day of a moment as a person says it: "today", "yesterday", "19 Dec" (with the year when it is another one). */
function dayOf(d: Date, now: Date): string {
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  const year = d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const };
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...year });
}

/**
 * "today 10:18", "yesterday 16:30", "19 Dec, 09:10": when a version was saved.
 * @param iso - The moment.
 * @param now - The moment it is read at.
 * @param seconds - With the seconds, to tell apart two moments of one minute.
 */
export function savedWhen(iso: string, now = Date.now(), seconds = false): string {
  const d = new Date(iso);
  const day = dayOf(d, new Date(now));
  return `${day}${day === 'today' || day === 'yesterday' ? ' ' : ', '}${clock(d, seconds)}`;
}

/**
 * The time a run of saves covers, starting a line: "Today 10:02 to 10:18", "Yesterday 16:30".
 * @param from - The first save.
 * @param at - The last save.
 * @param now - The moment it is read at.
 * @param seconds - With the seconds.
 */
export function savedSpan(from: string, at: string, now = Date.now(), seconds = false): string {
  const a = new Date(from);
  const b = new Date(at);
  const start = capital(savedWhen(from, now, seconds));
  if (a.toDateString() !== b.toDateString()) return `${start} to ${savedWhen(at, now, seconds)}`;
  return clock(a, seconds) === clock(b, seconds) ? start : `${start} to ${clock(b, seconds)}`;
}

/** The text with its first letter in capitals. */
export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
