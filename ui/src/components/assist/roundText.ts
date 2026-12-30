import type { BoardRound, HealthPanel } from '../../types/assist';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "08:00", in the time of this computer. */
export function clockText(at: Date): string {
  return at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

/** The day of `at` seen from `now`: "today", "tomorrow", "yesterday", "on Friday", or "on 12 October" further away. */
export function dayText(at: Date, now: Date = new Date()): string {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(at) - midnight(now)) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (Math.abs(days) < 7) return `on ${WEEKDAYS[at.getDay()]}`;
  return `on ${at.getDate()} ${at.toLocaleDateString('en-GB', { month: 'long' })}`;
}

/** "08:00", or with its day when that is not today ("Friday 08:00"): a weekly limit opens days away. */
export function untilText(at: Date, now: Date = new Date()): string {
  const day = dayText(at, now);
  return day === 'today' ? clockText(at) : `${day.replace(/^on /, '')} ${clockText(at)}`;
}

/** The newest full round that has ended. */
export function lastFull(rounds: BoardRound[]): BoardRound | null {
  return rounds.find((r) => r.kind === 'full' && r.endedAt) ?? null;
}

/** Whether a full round is being made now. */
export function isRunning(rounds: BoardRound[]): boolean {
  return rounds.some((r) => r.kind === 'full' && !r.endedAt);
}

/** "Updated 08:00 today", or "Not checked yet". */
export function updatedText(rounds: BoardRound[], now: Date = new Date()): string {
  const ended = rounds.find((r) => r.endedAt)?.endedAt;
  if (!ended) return 'Not checked yet';
  const at = new Date(ended);
  return `Updated ${clockText(at)} ${dayText(at, now)}`;
}

/** The next full round in this computer's time, when the server's clock, which `time` is in, reads differently. */
function otherClock(time: string, nextFull: string | null): string | null {
  if (!nextFull) return null;
  const here = clockText(new Date(nextFull));
  return here === time.padStart(5, '0') ? null : here;
}

/** "08:00 on the server is 12:00 for you.", or null when both clocks read the same. */
export function serverTimeText(time: string, nextFull: string | null): string | null {
  const here = otherClock(time, nextFull);
  return here && `${time.padStart(5, '0')} on the server is ${here} for you.`;
}

/** " (08:00 on the server)" after a time of this computer that the settings name differently. */
function onServer(panel: HealthPanel): string {
  const { time } = panel.schedule;
  return otherClock(time, panel.nextFull) ? ` (${time.padStart(5, '0')} on the server)` : '';
}

/** "Next look at 09:00, next round tomorrow at 08:00.", with only what will happen. */
export function nextText(panel: HealthPanel, now: Date): string {
  const look = panel.nextLook ? new Date(panel.nextLook) : null;
  const full = panel.nextFull ? new Date(panel.nextFull) : null;
  const round = full ? `next round ${dayText(full, now)} at ${clockText(full)}${onServer(panel)}` : '';
  if (look) {
    const when = dayText(look, now) === 'today' ? '' : ` ${dayText(look, now)}`;
    return [`Next look${when} at ${clockText(look)}`, round].filter(Boolean).join(', ') + '.';
  }
  if (!round) return '';
  const off = panel.schedule.everyMinutes === 0 ? 'Looks are off. ' : '';
  return `${off}${round.charAt(0).toUpperCase()}${round.slice(1)}.`;
}

const HOW: Record<BoardRound['ai'], string> = {
  used: 'with AI',
  off: 'without AI',
  nothing_new: 'without AI: nothing was new',
  not_ready: 'without AI',
  limit: 'without AI',
};

/** How a round went. A round leaves the AI out without saying why both when AI help is off and in a paused project. */
function howText(panel: HealthPanel, ai: BoardRound['ai']): string {
  if (ai === 'off' && !panel.schedule.ai) return `${HOW.off}: AI help is off`;
  if (ai === 'off' && panel.paused) return `${HOW.off}: the project is paused`;
  return HOW[ai];
}

/** The line that says when the board looked and when it looks next. */
export function whenText(panel: HealthPanel, now: Date = new Date()): string {
  const last = lastFull(panel.rounds);
  const next = nextText(panel, now);
  if (!last?.endedAt) {
    if (!panel.nextFull) return ['No round yet.', next].filter(Boolean).join(' ');
    const full = new Date(panel.nextFull);
    return `No round yet. The first is ${dayText(full, now)} at ${clockText(full)}${onServer(panel)}.`;
  }
  // a failed round is told by its own note, so the line only looks ahead
  if (last.error) return next;
  const at = new Date(last.endedAt);
  return [`Last round ${dayText(at, now)} at ${clockText(at)}, ${howText(panel, last.ai)}.`, next]
    .filter(Boolean)
    .join(' ');
}

const EFFORT_MODEL: Record<string, string> = { haiku: 'Small', sonnet: 'Medium', opus: 'Large' };

/** "Small, low effort". */
export function modelText(model: string, effort: string): string {
  return `${EFFORT_MODEL[model] ?? model}, ${effort} effort`;
}

/** "Every hour", "Every 15 minutes", "Off". */
export function everyText(minutes: number): string {
  if (minutes === 0) return 'Off';
  if (minutes === 60) return 'Every hour';
  if (minutes % 60 === 0) return `Every ${minutes / 60} hours`;
  return `Every ${minutes} minutes`;
}

const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "Weekdays at 08:00"; `days` are 0 for Monday to 6 for Sunday. */
export function fullRoundText(days: number[], time: string, weekend: boolean): string {
  const workdays = days.filter((d) => d < 5);
  const at = `at ${time}`;
  if (workdays.length === 5) return `Weekdays ${at}`;
  if (workdays.length === 0) return weekend ? `Weekends ${at}` : 'No day';
  return `${[...workdays]
    .sort((a, b) => a - b)
    .map((d) => SHORT_DAYS[d])
    .join(', ')} ${at}`;
}

/** The number on the sidebar item: the findings not seen yet, unless the person switched the number off. */
export function sidebarUnseen(state: { unseenInsights: number; health: { badgeToast: boolean } } | undefined): number {
  return state?.health.badgeToast ? state.unseenInsights : 0;
}
