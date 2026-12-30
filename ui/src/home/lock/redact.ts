/**
 * The board without any title, for a lock screen with titles hidden. It is done to the answer of the board before
 * anything is drawn from it, so no card, widget, tooltip or picture can hold a title.
 */
import type { Question } from '../../types/questions';
import type { HomeSnapshot, HomeTicket } from '../types';

const ticket = (t: HomeTicket): HomeTicket => ({ ...t, title: t.key, note: null });

const question = (q: Question): Question => ({ ...q, text: '', options: [], answer: null, action: actionOf(q) });

/** What a question is about, without its sentences: the version is what "5.12 waits" needs. */
const actionOf = ({ action }: Question): Question['action'] =>
  action && { kind: action.kind, release: action.release, version: action.version };

/** Every list of the answer whose rows carry a `title`. */
const untitled = <T extends { title: string }>(rows: T[] | undefined): T[] | undefined =>
  rows?.map((row) => ({ ...row, title: '' }));

/** Returns the snapshot without any words of its tickets, questions or releases: a title is replaced by the key. */
export function withoutTitles(data: HomeSnapshot): HomeSnapshot {
  return {
    ...data,
    columns: data.columns.map((c) => ({ ...c, tickets: c.tickets.map(ticket) })),
    reviews: untitled(data.reviews) ?? [],
    overdue: untitled(data.overdue),
    readyToClose: untitled(data.readyToClose),
    waitingOn: untitled(data.waitingOn),
    queue: untitled(data.queue),
    nextUp: data.nextUp && { ...data.nextUp, title: '' },
    release: data.release && { ...data.release, name: '' },
    recent: data.recent?.map((r) => ({ ...r, text: '' })),
    questions: data.questions?.map(question),
    answering: data.answering?.map(question),
  };
}

/** Returns the snapshot without the times that run: a saved picture would show them stopped. */
export function withoutTimes(data: HomeSnapshot): HomeSnapshot {
  const still = (t: HomeSnapshot['columns'][number]['tickets'][number]) => ({ ...t, startedAt: null });
  return { ...data, columns: data.columns.map((c) => ({ ...c, tickets: c.tickets.map(still) })) };
}
