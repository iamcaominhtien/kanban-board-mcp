/** The sentences of the check of the log and of how long its texts are kept (design/detail/log.md). */
import type { Broken, Keep, LogCare, Preview } from '../../api/aiLog';
import { personName } from '../assist/suggestionText';
import { clockTime, dayMonth, dayName } from './logParts';

/** `4,310` */
export const count = (n: number) => n.toLocaleString('en-US');

const entries = (n: number) => (n === 1 ? '1 entry' : `${count(n)} entries`);

const JUST_NOW_MS = 90_000;

/** `today at 08:00`, `yesterday at 08:00` or `on 14 October at 08:00`. */
function dayAndTime(iso: string, now: Date): string {
  const d = new Date(iso);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow at ${clockTime(iso)}`;
  const name = dayName(iso, now);
  const day = name === 'Today' || name === 'Yesterday' ? name.toLowerCase() : `on ${dayMonth(iso, now)}`;
  return `${day} at ${clockTime(iso)}`;
}

export interface CheckWords {
  mark: 'done' | 'work' | 'off';
  title: string;
  body: string;
  /** When the next check is, after one that found all in order. */
  next?: string;
}

/** What the check says while nothing is wrong. `empty` is a log with no entry yet. */
export function checkWords(care: LogCare, empty: boolean, now = new Date()): CheckWords {
  if (care.state === 'running') {
    const title = care.entries ? `Checking ${entries(care.entries)}` : 'Checking the log';
    return { mark: 'work', title, body: 'You can go on. Nothing is changed by a check.' };
  }
  if (!care.checkedAt) {
    if (empty) {
      const body = `The first check runs at ${clockTime(care.nextAt)}, when there is something to check.`;
      return { mark: 'off', title: 'Nothing to check yet', body };
    }
    return { mark: 'off', title: 'Never checked', body: `The first check runs ${dayAndTime(care.nextAt, now)}.` };
  }
  const justNow = now.getTime() - new Date(care.checkedAt).getTime() < JUST_NOW_MS;
  const title = justNow
    ? `Checked just now, ${clockTime(care.checkedAt)}`
    : `Checked ${dayAndTime(care.checkedAt, now)}`;
  const old = care.unchecked ? ` ${entries(care.unchecked)} from before the update are not checked.` : '';
  const body = `${entries(care.entries ?? 0)} in all projects, all in order.${old}`;
  return { mark: 'done', title, body, next: `The next check is ${dayAndTime(care.nextAt, now)}.` };
}

const written = (at: string | null) => (at ? ` of ${dayMonth(at)}, ${clockTime(at)}` : '');

function missingWords(b: Broken): string {
  const gone = `Entry ${count(b.seq)} is not there any more.`;
  if (!b.at || !b.until) return gone;
  return `${gone} It was written between ${clockTime(b.at)} and ${clockTime(b.until)} on ${dayMonth(b.at)}.`;
}

/** `Yesterday`, `Earlier today`, `On 2 October` or `Before`. */
function sinceWord(since: string | null, now: Date): string {
  if (!since) return 'Before';
  const name = dayName(since, now);
  if (name === 'Today') return 'Earlier today';
  return name === 'Yesterday' ? name : `On ${dayMonth(since, now)}`;
}

/** The title and the sentence of a wrong place; `short` is both in one, as the settings say it. */
export function brokenWords(b: Broken, now = new Date()): { title: string; body: string; short: string } {
  const [title, words] = {
    changed: ['One entry was changed', `Entry ${count(b.seq)}${written(b.at)} was changed after it was written.`],
    missing: ['One entry is missing', missingWords(b)],
    swapped: [
      'Two entries changed places',
      `Entry ${count(b.seq)} and entry ${count(b.seq + 1)}${written(b.at)} do not stand where they were written.`,
    ],
    end: [
      'The last entries are missing',
      `${sinceWord(b.since, now)} the log ended with entry ${count(b.endedWith ?? b.seq)}. Now it ends with entry ${count(b.seq - 1)}.`,
    ],
  }[b.fault];
  const elsewhere = b.open ? '' : ' It is in a project that you cannot open.';
  const said = `${words}${elsewhere}`;
  return { title, body: `${said} Board AI does not repair it.`, short: `${title}. ${said}` };
}

/** What the open entry, or the gap, says about the fault. A lost end has nothing to show. */
export function shownFacts(b: Broken): [string, string][] {
  if (b.fault === 'end') return [];
  const [wrong, todo] = {
    changed: [
      'It is not the one that was written. Somebody changed the database.',
      'Compare it with a backup. The entries before it are in order.',
    ],
    missing: [
      'It was written, and it is not there any more. Somebody changed the database.',
      'Look for it in a backup. The entries before it are in order.',
    ],
    swapped: [
      `It stands after entry ${count(b.seq + 1)}, and it was written before it. Somebody changed the database.`,
      'Compare both with a backup. The entries before them are in order.',
    ],
  }[b.fault];
  return [
    ['Entry', count(b.seq)],
    ['What is wrong', wrong],
    ['What to do', todo],
  ];
}

/** What happens to the old texts of a project whose days are confirmed. */
function whatComes(keep: Keep, now: Date): string {
  const n = keep.wouldEmpty;
  if (n > 0) {
    const older = n === 1 ? '1 entry is older. Its text' : `${count(n)} entries are older. Their text`;
    return `${older} is emptied tonight at 03:00. Until then “Keep everything” keeps it.`;
  }
  return keep.firstAt ? `The first texts are emptied on ${dayMonth(keep.firstAt, now)}.` : '';
}

/** The title and the sentence of a choice that was made. */
export function keptWords(keep: Keep, you: string, now = new Date()): { title: string; body: string } {
  const who = personName(keep.confirmedBy ?? you, you);
  const at = keep.confirmedAt;
  if (keep.days === 0) {
    const on = at ? ` on ${dayMonth(at, now)}` : '';
    const chose = `${who} chose this${on}.`;
    return {
      title: 'Every text is kept',
      body: `${chose} Nothing is emptied any more. What is emptied already does not come back.`,
    };
  }
  let when = '';
  if (at) {
    const today = who !== 'You' && dayName(at, now) === 'Today';
    when = today ? ` at ${clockTime(at)}` : ` on ${dayMonth(at, now)}`;
  }
  const said = [`${who} said yes${when}.`, whatComes(keep, now), 'Refusals keep theirs for 365 days.'];
  return { title: `Texts are kept for ${keep.days} days`, body: said.filter(Boolean).join(' ') };
}

/** What a yes does today, said before it. The bold part is the number of texts that go tonight. */
export function askWords(days: number, preview: Preview, now = new Date()): { bold: string; rest: string } {
  const n = preview.wouldEmpty;
  if (n > 0) {
    const bold = n === 1 ? `1 entry is older than ${days} days.` : `${count(n)} entries are older than ${days} days.`;
    return { bold, rest: `${n === 1 ? 'Its' : 'Their'} text is emptied tonight and cannot come back.` };
  }
  const first = preview.firstAt ? ` The first is emptied on ${dayMonth(preview.firstAt, now)}.` : '';
  return {
    bold: '',
    rest: `No text is older than ${days} days now, so nothing is emptied today.${first} This cannot be undone.`,
  };
}
