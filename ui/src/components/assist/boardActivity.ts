/**
 * The line of the Activity of a ticket for a change Board AI made, suggested or had taken back, written as a sentence
 * (design/detail: suggestion.activity.lines).
 */
import type { ActivityEntry } from '../../types';
import { PRIORITY_NAMES, STATUS_NAMES, longDate, shortDate, teamName, word } from './suggestionText';

const BOARD_AI = 'Board AI';

/** What a field holds after the change (`is`) and held before it (`was`), in words. */
function words(field: string, value: unknown, memberName: (id: string) => string): string {
  const text = typeof value === 'string' ? value : '';
  if (field === 'priority') return word(PRIORITY_NAMES, text);
  if (field === 'status') return word(STATUS_NAMES, text);
  if (field === 'due_date') return text ? longDate(text) : '';
  return text ? memberName(text) : 'nobody';
}

const added = (from: unknown, to: unknown): string[] => {
  const before = Array.isArray(from) ? from : [];
  return (Array.isArray(to) ? to : []).filter((tag) => !before.includes(tag)).map(String);
};

function tagFact(entry: ActivityEntry): string | null {
  const [tag] = added(entry.from, entry.to);
  if (entry.putBack) {
    const [gone] = added(entry.to, entry.from);
    return gone ? `the tag “${gone}” is gone` : null;
  }
  return tag ? `added the tag “${tag}”` : null;
}

/** What an Undo took away that has no old value to name: a comment, a link, a criterion. */
function goneFact({ field, from, to }: ActivityEntry): string | null {
  if (to != null) return null;
  if (field === 'comment') return 'the comment is gone';
  if (field === 'link') return 'the link is gone';
  return field === 'acceptance_criterion' ? `the criterion “${String(from)}” is gone` : null;
}

/** What a change of the due date says; `is` and `was` are empty where there is no date. */
function dueFact(is: string, was: string, putBack: boolean): string {
  const now = is ? `due on ${is}` : 'no date';
  if (putBack) return `${now} again, not ${was}`;
  const before = was ? `it was ${was}` : 'it had no date';
  return `${now}, ${before}`;
}

/** What the change says of its field, or null for a field that keeps its usual line. */
function fact(entry: ActivityEntry, memberName: (id: string) => string): string | null {
  const { field, putBack } = entry;
  if (field === 'tags') return tagFact(entry);
  if (!['priority', 'status', 'due_date', 'assignee'].includes(field)) return putBack ? goneFact(entry) : null;
  const is = words(field, entry.to, memberName);
  const was = words(field, entry.from, memberName);
  switch (field) {
    case 'priority':
      return putBack ? `the priority is ${is} again, not ${was}` : `the priority is ${is}, it was ${was}`;
    case 'due_date':
      return dueFact(is, was, !!putBack);
    case 'status':
      return putBack ? `the status is ${is} again, not ${was}` : `the status is ${is}, it was ${was}`;
    default:
      return putBack ? `it is with ${is} again, not ${was}` : `it is with ${is}, it was with ${was}`;
  }
}

/** What a person did to one field, as "moved the date to 15 Oct". */
function deed({ field, to }: ActivityEntry, memberName: (id: string) => string): string {
  const is = words(field, to, memberName);
  switch (field) {
    case 'due_date':
      return is ? `moved the date to ${shortDate(String(to))}` : 'removed the date';
    case 'priority':
      return `made the priority ${is}`;
    case 'status':
      return `moved it to ${is}`;
    case 'assignee':
      return `gave it to ${is}`;
    default:
      return `changed the ${field.split('_').join(' ')}`;
  }
}

/** Who did what to a ticket just now, as the open suggestion says it. */
export function changeSentence(entry: ActivityEntry, memberName: (id: string) => string): string {
  const who = !entry.actor || entry.actor === 'user' ? 'Somebody' : entry.actor;
  return `${who} ${deed(entry, memberName)}`;
}

/** The line of a check-in: who asked, or what the team (`from`) did about it (`to`). */
function checkinSentence({ from, to }: ActivityEntry, who: string): string {
  const team = `the ${teamName(String(from))}`;
  const theTeam = `The ${teamName(String(from))}`;
  switch (to) {
    case 'asked':
      return `${who} asked ${team} how it goes`;
    case 'answered':
      return `${theTeam} answered ${BOARD_AI}`;
    case 'answered_person':
      return `${theTeam} answered you`;
    case 'no_answer':
      return `${theTeam} did not answer for 15 minutes`;
    case 'restarted':
      return `${who} said yes: ${team} goes on`;
    default:
      return `${theTeam} wrote how it goes`;
  }
}

/**
 * The sentence for `entry`, or null when the line of its field stays as it is. `who` names whoever acted.
 */
export function boardSentence(entry: ActivityEntry, who: string, memberName: (id: string) => string): string | null {
  if (entry.field === 'checkin') return checkinSentence(entry, who);
  const byItself = entry.actor === BOARD_AI;
  const suggested = entry.suggestedBy === BOARD_AI;
  if (!entry.putBack && !(entry.reason && (byItself || suggested))) return null;
  const said = fact(entry, memberName);
  if (!said) return null;
  if (entry.putBack) return `${who} put it back: ${said}`;
  if (!byItself) return `${who}, suggested by ${BOARD_AI}: ${said}`;
  return `${BOARD_AI} ${said.replace(/^the priority is/, 'made the priority')}`;
}
