/** The words the page adds to an answer of Board AI: the cut of a long list and the line saying where it comes from. */
import type { AnswerSource } from '../../types/boardAnswer';
import { clockText } from './roundText';

/** How many items of a long list an answer shows before "Show all". */
export const LIST_SHOWN = 5;

const ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)]) /;
const FENCE = /^ {0,3}(?:```|~~~)/;
/** Letters Vietnamese has and the languages of western Europe do not. */
const VIETNAMESE = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

/** Whether the line at `at` still belongs to the list: an item, a line under one, or a gap before the next item. */
function inList(lines: string[], at: number): boolean {
  const line = lines[at];
  if (ITEM.test(line) || line.startsWith('  ')) return true;
  if (line.trim() !== '') return false;
  const next = lines.slice(at + 1).find((l) => l.trim() !== '');
  return next !== undefined && ITEM.test(next);
}

/** Where the items of the list that starts at `from` begin, and where the list ends. */
function listAt(lines: string[], from: number): { items: number[]; end: number } {
  const items: number[] = [];
  let end = from;
  while (end < lines.length && inList(lines, end)) {
    if (ITEM.test(lines[end])) items.push(end);
    end += 1;
  }
  return { items, end };
}

/**
 * The answer with the first list of more than five items cut to five, and how many it has; null when no list is that
 * long. What follows the list stays.
 */
export function clipList(text: string): { text: string; total: number } | null {
  const lines = text.split('\n');
  let fenced = false;
  let at = 0;
  while (at < lines.length) {
    if (FENCE.test(lines[at])) fenced = !fenced;
    if (fenced || !ITEM.test(lines[at])) {
      at += 1;
      continue;
    }
    const { items, end } = listAt(lines, at);
    if (items.length > LIST_SHOWN) {
      const kept = [...lines.slice(0, items[LIST_SHOWN]), ...lines.slice(end)];
      return { text: kept.join('\n'), total: items.length };
    }
    at = end;
  }
  return null;
}

/** "08:00", "yesterday 18:00", "12 October 18:00"; a day alone when it starts at midnight. */
function moment(at: Date, now: Date, vietnamese: boolean): string {
  const clock = clockText(at);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days === 0) return clock;
  if (days === 1) return vietnamese ? `${clock} hôm qua` : `yesterday ${clock}`;
  const date = vietnamese
    ? `ngày ${at.getDate()}/${at.getMonth() + 1}`
    : `${at.getDate()} ${at.toLocaleDateString('en-GB', { month: 'long' })}`;
  if (clock === '00:00') return date;
  return vietnamese ? `${clock} ${date}` : `${date} ${clock}`;
}

/** The read the line under an answer speaks of. */
export function lineRead(sources: AnswerSource[]): AnswerSource | undefined {
  if (sources.some((s) => s.counted)) return undefined;
  const reads = sources.filter((s) => (s.from === 'today' || s.from === 'log') && s.since);
  return reads[reads.length - 1];
}

/** The filters that show in the log what a read of it gave. */
export function logFilters({ since, until, ticket }: AnswerSource) {
  return { since: since ?? undefined, until: until ?? undefined, ticket: ticket ?? undefined };
}

const MARK = '[[offer:';

/** The text of an answer still being written, without the marked line that becomes its button. */
export function withoutMarker(written: string): string {
  const text = written.trimEnd();
  const at = text.lastIndexOf('\n') + 1;
  const last = text.slice(at).trim().replace(/^`/, '');
  const marking = last.startsWith(MARK) || (last.length > 1 && MARK.startsWith(last));
  return marking ? text.slice(0, at).trimEnd() : written;
}

/**
 * The line under an answer that read the page of today or the log: "From the look at 08:00." or "From the log,
 * yesterday 18:00 to now.", in Vietnamese when the question is. Null for an answer that read neither, or that gives
 * numbers instead of entries.
 */
export function sourceLine(sources: AnswerSource[], question: string, now: Date = new Date()): string | null {
  const read = lineRead(sources);
  if (!read?.since) return null;
  const vi = VIETNAMESE.test(question);
  const from = moment(new Date(read.since), now, vi);
  if (read.from === 'today') return vi ? `Theo lượt xem lúc ${from}.` : `From the look at ${from}.`;
  const end = read.until ? new Date(read.until) : null;
  let to = end ? moment(end, now, vi) : null;
  // after a start on another day, a bare clock does not say which day it ends
  if (end && to === clockText(end) && from !== clockText(new Date(read.since))) {
    to = vi ? `${to} hôm nay` : `today ${to}`;
  }
  if (vi) return `Từ nhật ký, ${from} đến ${to ?? 'giờ'}.`;
  return `From the log, ${from} to ${to ?? 'now'}.`;
}
