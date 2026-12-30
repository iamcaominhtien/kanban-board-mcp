/**
 * What the head of the page "Board AI" says in each of its states: the date line, the title in its lines, the sentence
 * below and the character (design/detail/desk.html).
 */
import type { Desk, HealthPanel } from '../../types/assist';
import { greeting, inOwnTime } from './BoardDesk';
import type { Figure } from './deskParts';
import { clockText, dayText, lastFull, nextText } from './roundText';

/** One line of the title; its tone says whether it reports work done or work that waits for a person. */
export interface TitleLine {
  text: string;
  tone?: 'done' | 'need';
}

export interface Head {
  date: string;
  lines: TitleLine[];
  sub?: string;
  figure: Figure;
}

const NEEDS_YOU = /^\d+ things? needs? your yes/;

/** "Kanban Redesign, Wednesday 14 October, 08:12". */
function dateText(project: string, at: Date): string {
  const weekday = at.toLocaleDateString('en-GB', { weekday: 'long' });
  const month = at.toLocaleDateString('en-GB', { month: 'long' });
  return `${project}, ${weekday} ${at.getDate()} ${month}, ${clockText(at)}`;
}

function titleLines(desk: Desk, now: Date): TitleLine[] {
  return desk.day.text.map((raw, i) => {
    const line = inOwnTime(raw, desk.day);
    if (i === 0) return { text: desk.day.greet ? `${greeting(now)} ${line}` : line };
    return { text: line, tone: NEEDS_YOU.test(line) ? 'need' : 'done' };
  });
}

function subText(desk: Desk, lines: TitleLine[], first: boolean): string | undefined {
  if (desk.mode === 'off')
    return 'It looks at nothing by itself. “Check the board now” counts once, and changes nothing.';
  if (lines[0]?.text.startsWith('All quiet.')) return 'Nothing is stuck or late, and nothing waits for you.';
  if (first) return 'Press “Check the board now” when you do not want to wait.';
  return undefined;
}

/** What follows the date: what happens next, or what is happening. */
function after(panel: HealthPanel, desk: Desk, lines: TitleLine[], running: boolean, news: number, now: Date): string {
  if (running) return 'Looking at the board. You can go on.';
  if (news > 0) {
    return `Checked just now. ${news} new ${news === 1 ? 'thing needs' : 'things need'} your yes, at the end of the list.`;
  }
  if (desk.mode === 'off' || (!lastFull(panel.rounds) && lines[1]?.text.startsWith('The first full round'))) return '';
  // the title says when the next look comes
  if (lines[0]?.text.startsWith('All quiet.')) {
    if (!panel.nextFull) return '';
    const full = new Date(panel.nextFull);
    return `Next round ${dayText(full, now)} at ${clockText(full)}.`;
  }
  return nextText(panel, now);
}

function figureOf(desk: Desk, running: boolean, waiting: number, lines: TitleLine[]): Figure {
  if (desk.mode === 'off' && desk.chosen) return 'rest';
  if (running) return 'work';
  if (waiting > 0) return 'ask';
  return lines[0]?.text.startsWith('All quiet.') ? 'rest' : 'done';
}

/** The head of the page once the desk and the list have been read. */
export function headOf({
  project,
  panel,
  desk,
  running,
  news,
  waiting,
  first,
}: {
  project: string;
  panel: HealthPanel;
  desk: Desk;
  running: boolean;
  /** The suggestions a round just brought. */
  news: number;
  /** How many suggestions wait. */
  waiting: number;
  /** No round yet, and no look found anything. */
  first: boolean;
}): Head {
  const now = new Date();
  const lines = titleLines(desk, now);
  const off = desk.mode === 'off' && !!desk.chosen;
  const date = dateText(project, desk.day.at ? new Date(desk.day.at) : now);
  const next = off && !running ? '' : after(panel, desk, lines, running, news, now);
  return {
    date: next ? `${date}. ${next}` : date,
    lines,
    sub: subText(desk, lines, first),
    figure: figureOf(desk, running, waiting, lines),
  };
}

/** The head while the desk is read, and when it could not be. */
export function headBefore(project: string): Head {
  return { date: project, lines: [{ text: greeting(new Date()) }], figure: 'rest' };
}
