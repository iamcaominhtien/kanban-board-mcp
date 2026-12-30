/** Small parts of the log: the face of who did it, and the person's clock. */
import { AiAvatar } from '../ai/aiUi';
import type { Words } from './logWords';

const two = (n: number) => String(n).padStart(2, '0');

/** `08:14` in the person's clock. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** `30 December`, with the year when it is not this one. */
export function dayMonth(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const month = d.toLocaleDateString('en-GB', { month: 'long' });
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${month}${year}`;
}

/** "Today", "Yesterday" or "Friday 9 October". */
export function dayName(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' });
  return `${weekday} ${dayMonth(iso, now)}`;
}

/** Grey bars where lines will come. */
export function Skeleton() {
  return (
    <div className="lg-skel" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

/** Whose entry it is: the team, Board AI or a person. */
export function LogFace({ face, who }: { face: Words['face']; who: string }) {
  if (face === 'team') return <AiAvatar size={40} />;
  return (
    <span className={face === 'board' ? 'lg-face lg-face-board' : 'lg-face'} aria-hidden="true">
      {face === 'board' ? 'B' : who.slice(0, 2).toUpperCase()}
    </span>
  );
}
