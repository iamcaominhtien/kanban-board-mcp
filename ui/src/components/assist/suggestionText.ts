/** The words of each kind of change Board AI makes or suggests (design/detail/suggestion.md). */
import type { BoardAction, BoardActionKind } from '../../types/assist';
import { clockText, dayText } from './roundText';

/** The ten kinds, in the order the settings list them, with the words of their row. */
export const KINDS: [BoardActionKind, string][] = [
  ['tag', 'Add a tag'],
  ['link', 'Link two tickets'],
  ['comment', 'Comment on what is missing'],
  ['priority', 'Change a priority'],
  ['due_date', 'Set or move a date'],
  ['assign', 'Give it to a person or team'],
  ['status', 'Move to To do, In progress or Backlog'],
  ['criteria', 'Write missing criteria'],
  ['duplicate', 'Close one of two equal tickets'],
  ['start', 'Start a team'],
];

const ONLY_ASKS: ReadonlySet<BoardActionKind> = new Set([
  'due_date',
  'assign',
  'status',
  'criteria',
  'duplicate',
  'start',
  'answer',
  'restart',
]);

/** What a check-in asks of the owner: there is nothing to take back, and the words about next time differ. */
export const ofCheckIn = (item: BoardAction) => item.kind === 'answer' || item.kind === 'restart';

/** The row of the settings for stopping a team that does not answer. */
export const RESTART_ROW = 'Stop a team that does not answer, and let it go on';

/** Whether the kind is one Board AI may ask about but never does by itself. */
export const alwaysAsks = (kind: BoardActionKind) => ONLY_ASKS.has(kind);

/** Whether "Always do this" may follow a Yes: never for a kind that only asks, nor for a priority the AI proposed. */
export const mayAlways = (item: BoardAction) =>
  !alwaysAsks(item.kind) && !(item.kind === 'priority' && item.by === 'ai');

const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const PRIORITY_NAMES: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};
export const STATUS_NAMES: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  'in-progress': 'In progress',
  wont_do: 'Won’t do',
};
const STATUS_ORDER = ['backlog', 'todo', 'in-progress'];

/** The word for a stored value of a field; the value itself when it has none, "None" for nothing. */
export const word = (names: Record<string, string>, value: string | null | undefined) =>
  (value && (names[value] ?? value)) || 'None';

/** A stored date ("2026-10-16") as a date of this computer. */
function dateOf(stored: string): Date {
  const [y, m, d] = stored.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** A stored date as "16 Oct"; "None" for none. */
export const shortDate = (stored: string | null | undefined) =>
  stored ? dateOf(stored).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'None';

/** A stored date as "16 October". */
export const longDate = (stored: string) =>
  dateOf(stored).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/** "Friday" for a day of the coming week, else "16 October". */
function soonDate(stored: string, now: Date): string {
  const at = dateOf(stored);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((at.getTime() - today) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return days > 1 && days < 7 ? at.toLocaleDateString('en-GB', { weekday: 'long' }) : longDate(stored);
}

/** "Frontend team" for a team called "Frontend" or "Frontend team". */
export const teamName = (name: string) => (/team$/i.test(name) ? name : `${name} team`);

const askedTeam = (item: BoardAction) => teamName(item.change.team ?? '');

/** Whether the member a change gives the ticket to is an AI team. */
const toTeam = (item: BoardAction) => item.kind === 'start' || item.toMember?.kind === 'ai';

const memberName = (item: BoardAction) => item.toMember?.name ?? 'somebody';

/** Who has the ticket, as "the Backend team" or "Ha My". */
export const whoGets = (item: BoardAction) => (toTeam(item) ? `the ${teamName(memberName(item))}` : memberName(item));

const raises = (item: BoardAction) =>
  PRIORITIES.indexOf(item.change.new ?? '') > PRIORITIES.indexOf(item.change.old ?? '');

const goesForward = (item: BoardAction) =>
  STATUS_ORDER.indexOf(item.change.new ?? '') > STATUS_ORDER.indexOf(item.change.old ?? '');

const count = (item: BoardAction) => {
  const n = item.change.criteria?.length ?? 0;
  return { n, text: `${n} ${n === 1 ? 'criterion' : 'criteria'}` };
};

const linked = (item: BoardAction) => item.change.link?.ticketId ?? '';

/** How the words of a comment are told: it asks for criteria alone, for several things, or says something else. */
function commentAsks(item: BoardAction): 'criteria' | 'missing' | 'other' {
  const words = item.change.comment ?? '';
  if (words.startsWith('This ticket has no criteria.')) return 'criteria';
  return words.startsWith('This ticket is missing ') ? 'missing' : 'other';
}

const COMMENT_TEXT = {
  criteria: {
    ask: (key: string) => `Ask for criteria on ${key}?`,
    after: (key: string) => `${key} has a comment that asks for criteria`,
    done: 'Asked for criteria in a comment',
  },
  missing: {
    ask: (key: string) => `Ask for what is missing on ${key}?`,
    after: (key: string) => `${key} has a comment that asks for what is missing`,
    done: 'Asked for what is missing in a comment',
  },
  other: {
    ask: (key: string) => `Comment on ${key}?`,
    after: (key: string) => `${key} has the comment`,
    done: 'Wrote a comment',
  },
};

/** The question a suggestion asks. */
export function question(item: BoardAction, now: Date = new Date()): string {
  const key = item.ticketId;
  switch (item.kind) {
    case 'tag':
      return `Add the tag “${item.change.tag}” to ${key}?`;
    case 'link':
      return `Link ${key} to ${linked(item)}?`;
    case 'comment':
      return COMMENT_TEXT[commentAsks(item)].ask(key);
    case 'priority':
      return `Give ${key} a ${raises(item) ? 'higher' : 'lower'} priority?`;
    case 'due_date':
      return `${item.change.old ? 'Move' : 'Set'} ${key} to ${soonDate(item.change.new ?? '', now)}?`;
    case 'assign':
      return `Give ${key} to ${whoGets(item)}?`;
    case 'status': {
      const to = word(STATUS_NAMES, item.change.new);
      return goesForward(item) ? `Move ${key} to ${to}?` : `Move ${key} back to ${to}?`;
    }
    case 'criteria':
      return `Add ${count(item).text} to ${key}?`;
    case 'duplicate':
      return `Close ${key} as a duplicate?`;
    case 'start':
      return `Start ${whoGets(item)} on ${key}?`;
    case 'answer':
      return `The ${askedTeam(item)} cannot go on with ${key}`;
    case 'restart':
      return `Stop the ${askedTeam(item)} and let it go on with ${key}?`;
  }
}

/** One field, before and after. */
export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

/** What a suggestion would change, field by field; empty for a comment, whose words are shown whole. */
export function changes(item: BoardAction): FieldChange[] {
  const { change } = item;
  const list = (values: string[]) => values.join(', ') || 'None';
  switch (item.kind) {
    case 'tag':
      return [{ field: 'Tags', from: list(item.had), to: list([...item.had, change.tag ?? '']) }];
    case 'link':
      return [{ field: 'Links', from: list(item.had), to: list([...item.had, linked(item)]) }];
    case 'comment':
    case 'answer':
    case 'restart':
      return [];
    case 'priority':
      return [{ field: 'Priority', from: word(PRIORITY_NAMES, change.old), to: word(PRIORITY_NAMES, change.new) }];
    case 'due_date':
      return [{ field: 'Due', from: shortDate(change.old), to: shortDate(change.new) }];
    case 'assign':
    case 'start':
      return [
        { field: toTeam(item) ? 'Team' : 'Person', from: item.fromMember?.name ?? 'Nobody', to: memberName(item) },
      ];
    case 'status':
      return [{ field: 'Status', from: word(STATUS_NAMES, change.old), to: word(STATUS_NAMES, change.new) }];
    case 'criteria':
      return [{ field: 'Criteria', from: 'None', to: String(count(item).n) }];
    case 'duplicate':
      return [
        { field: 'Status', from: word(STATUS_NAMES, change.oldStatus), to: 'Won’t do' },
        { field: 'Link', from: 'None', to: `Duplicate of ${change.duplicateOf}` },
      ];
  }
}

/** The button that says yes in the open suggestion. */
export function yesText(item: BoardAction): string {
  switch (item.kind) {
    case 'tag':
      return 'Yes, add it';
    case 'link':
      return 'Yes, link them';
    case 'comment':
      return 'Yes, write it';
    case 'priority':
      return `Yes, make it ${word(PRIORITY_NAMES, item.change.new).toLowerCase()}`;
    case 'due_date':
      return 'Yes, move it';
    case 'assign':
      return `Yes, give it to ${toTeam(item) ? 'the team' : memberName(item)}`;
    case 'status':
      return goesForward(item) ? 'Yes, move it' : 'Yes, move it back';
    case 'criteria':
      return `Yes, add all ${count(item).n}`;
    case 'duplicate':
      return `Yes, close ${item.ticketId}`;
    case 'start':
      return 'Yes, start the team';
    case 'answer':
      return 'Answer on the ticket';
    case 'restart':
      return 'Yes, stop it and go on';
  }
}

/** What the card says after the Yes. */
export function afterYes(item: BoardAction): string {
  const key = item.ticketId;
  switch (item.kind) {
    case 'tag':
      return `${key} has the tag “${item.change.tag}” now`;
    case 'link':
      return `${key} is linked to ${linked(item)} now`;
    case 'comment':
      return COMMENT_TEXT[commentAsks(item)].after(key);
    case 'priority':
      return `${key} is ${word(PRIORITY_NAMES, item.change.new)} now`;
    case 'due_date':
      return `${key} is due on ${longDate(item.change.new ?? '')} now`;
    case 'assign': {
      if (!toTeam(item)) return `${key} is with ${memberName(item)} now`;
      const has = `The ${teamName(memberName(item))} has ${key}`;
      // the start may have been refused, or the run is over
      return item.runActive ? `${has} and works on it` : `${has} now`;
    }
    case 'status': {
      const to = word(STATUS_NAMES, item.change.new);
      return goesForward(item) ? `${key} is ${to} now` : `${key} is in ${to} again`;
    }
    case 'criteria':
      return `${key} has ${count(item).text} now`;
    case 'duplicate':
      return `${key} is closed, and ${item.change.duplicateOf} goes on`;
    case 'start':
      return item.runActive
        ? `The ${teamName(memberName(item))} works on ${key}`
        : `The ${teamName(memberName(item))} was started on ${key}`;
    case 'answer':
      return `You answered the ${askedTeam(item)}`;
    case 'restart':
      return `The ${askedTeam(item)} goes on`;
  }
}

/** The row of "Done for you". */
export function doneText(item: BoardAction): string {
  switch (item.kind) {
    case 'tag':
      return `Added the tag “${item.change.tag}”`;
    case 'link':
      return `Linked to ${linked(item)}`;
    case 'comment':
      return COMMENT_TEXT[commentAsks(item)].done;
    case 'priority':
      return `${raises(item) ? 'Raised' : 'Lowered'} the priority to ${word(PRIORITY_NAMES, item.change.new)}`;
    case 'due_date':
      return `Moved to ${longDate(item.change.new ?? '')}`;
    case 'assign':
      return `Given to ${whoGets(item)}`;
    case 'status':
      return `Moved ${goesForward(item) ? '' : 'back '}to ${word(STATUS_NAMES, item.change.new)}`;
    case 'criteria':
      return `Added ${count(item).text}`;
    case 'duplicate':
      return `Closed as a duplicate of ${item.change.duplicateOf}`;
    case 'start':
      return `Started the ${teamName(memberName(item))}`;
    case 'answer':
      return `Answered the ${askedTeam(item)}`;
    case 'restart':
      return `Stopped the ${askedTeam(item)}, and it went on`;
  }
}

/**
 * Who did something, for the person looking. `user` is what the board calls whoever gave no name, which the rest of
 * the app reads as its owner; `within` is for the middle of a sentence.
 */
export function personName(by: string, actor: string, within = false): string {
  if (by === actor) return 'You';
  if (by !== 'user') return by;
  return within ? 'the owner' : 'The owner';
}

/**
 * Why Board AI asks. What a check-in says of its times is written again here: the stored sentence has them by the
 * server's clock, and the ticket beside it tells them by this computer's.
 */
export function reasonText(item: BoardAction): string {
  const { askedAt, answeredAt } = item.change;
  if (!ofCheckIn(item) || !askedAt) return item.reason;
  const asked = `I asked at ${clockText(new Date(askedAt))}`;
  if (item.kind === 'restart') return `${asked}, and there was no answer for 15 minutes.`;
  return answeredAt ? `${asked}. It answered at ${clockText(new Date(answeredAt))}:` : item.reason;
}

/** Under a row of "Done for you": the reason, or who said yes and when. `actor`: the person looking. */
export function doneWhy(item: BoardAction, actor: string, now: Date = new Date()): string {
  if (!item.decidedBy || !item.decidedAt) return reasonText(item);
  const at = new Date(item.decidedAt);
  const day = dayText(at, now);
  const who = personName(item.decidedBy, actor);
  const on = day === 'today' ? '' : `${day} `;
  return `${who} said yes ${on}at ${clockText(at)}.`;
}

/** What stands after a No. */
export function afterNo(item: BoardAction): string {
  const key = item.ticketId;
  switch (item.kind) {
    case 'tag':
      return `${key} stays without the tag`;
    case 'link':
      return 'The two stay without a link';
    case 'comment':
      return 'No comment was written';
    case 'priority':
      return `${key} stays ${word(PRIORITY_NAMES, item.change.old)}`;
    case 'due_date':
      return item.change.old ? `${key} stays on ${longDate(item.change.old)}` : `${key} stays without a date`;
    case 'assign':
      return `${key} stays with ${item.fromMember?.name ?? 'nobody'}`;
    case 'status':
      return `${key} stays ${word(STATUS_NAMES, item.change.old)}`;
    case 'criteria':
      return `${key} stays as it is`;
    case 'duplicate':
      return `${key} stays open`;
    case 'start':
      return `The ${teamName(memberName(item))} stays free`;
    case 'answer':
      return `The ${askedTeam(item)} waits`;
    case 'restart':
      return `${key} is left alone`;
  }
}

const STOPPED = 'nobody has the ticket. The team stopped, and its work is kept in its branch';

/** What an Undo put back, naming the ticket `name` where a field of it is meant. */
function putBack(item: BoardAction, name: string): string {
  switch (item.kind) {
    case 'tag':
      return `the tag “${item.change.tag}” is gone`;
    case 'link':
      return `the link to ${linked(item)} is gone`;
    case 'comment':
      return 'the comment is gone';
    case 'priority':
      return `${name} is ${word(PRIORITY_NAMES, item.change.old)} again`;
    case 'due_date':
      return item.change.old ? `${name} is due on ${longDate(item.change.old)} again` : `${name} has no date`;
    case 'assign':
      return item.fromMember ? `${item.fromMember.name} has ${name}` : `nobody has ${name}`;
    case 'status':
      return `${name} is in ${word(STATUS_NAMES, item.change.old)} again`;
    case 'criteria': {
      const { n } = count(item);
      return n === 1 ? 'the criterion is gone' : `the ${n} criteria are gone`;
    }
    case 'duplicate':
      return `${name} is in ${word(STATUS_NAMES, item.change.oldStatus)} again`;
    case 'start':
      return `nobody has ${name}`;
    case 'answer':
    case 'restart':
      // neither can be taken back
      return 'nothing was changed';
  }
}

/** The title of the open suggestion after an Undo. */
export function afterUndo(item: BoardAction): string {
  return `Put back: ${putBack(item, item.ticketId)}`;
}

/** Under that title: that the team stopped, and that it is not asked again. */
export function undoneWords(item: BoardAction): string {
  const again = `I do not ask this about ${item.ticketId} again for 30 days.`;
  return ranTeam(item) ? `The team stopped, and its work is kept in its branch. ${again}` : again;
}

/** What Board AI no longer does by itself after an Undo, for the kinds it does by itself. */
const AGAIN: Partial<Record<BoardActionKind, string>> = {
  tag: 'add it',
  link: 'link them',
  comment: 'comment on this',
  priority: 'change it',
};

/** Under an undone row of "Done for you". `learned` replaces what it says about next time. */
export function undoneRow(item: BoardAction, actor: string, learned?: string): string {
  const named = item.kind === 'priority' ? 'the priority' : 'it';
  const fact = ranTeam(item) ? STOPPED : putBack(item, named);
  const by = item.change.undoneBy;
  if (by && by !== actor && item.undoneAt) {
    return `Put back by ${personName(by, actor, true)} at ${clockText(new Date(item.undoneAt))}: ${fact}.`;
  }
  if (learned) return `Put back: ${fact}. ${learned}`;
  if (startsTeam(item)) return `Put back: ${fact}.`;
  const what = item.decidedBy ? 'ask this' : (AGAIN[item.kind] ?? 'ask this');
  return `Put back: ${fact}. I do not ${what} again for 30 days.`;
}

const FROM_NOW_ON: Partial<Record<BoardActionKind, string>> = {
  tag: 'I add a tag by myself when it fits and the project already uses it',
  link: 'I link two tickets by myself when one names the other',
  comment: 'I ask for what is missing by myself, once in 7 days for a ticket',
  priority: 'I change a priority by myself when my count shows it is wrong',
};

/** "From now on I …", after "Always do this". */
export const fromNowOn = (kind: BoardActionKind) =>
  `From now on ${FROM_NOW_ON[kind] ?? 'I do this by myself'}. Each one stands under “Done for you”.`;

const WHEN: Partial<Record<BoardActionKind, string>> = {
  tag: 'when a tag that the project already uses fits, I add it',
  link: 'when a ticket names another one, I link them',
  comment: 'when a ticket at work misses something, I ask for it in a comment, once in 7 days,',
  priority: 'when the board’s own count shows that a priority is wrong, I change it',
};

/** What "Yes, and always do this" means, as the open suggestion says it. */
export const alwaysMeans = (kind: BoardActionKind) =>
  `${WHEN[kind] ?? 'I do this by myself'} and show it under “Done for you”. Turn it off in Settings.`;

/** Whether a Yes takes the ticket from a team that is at work on it. */
export const stopsWork = (item: BoardAction) => item.runActive && item.kind === 'assign';

/** What a Yes does, in the open suggestion. */
export function yesMeans(item: BoardAction): string {
  const does = yesDoes(item);
  return stopsWork(item) ? `${does} The team now at work on it stops, and its work is kept in its branch.` : does;
}

function yesDoes(item: BoardAction): string {
  const key = item.ticketId;
  if (startsTeam(item)) return 'I ask once more, because the team starts to work at once.';
  switch (item.kind) {
    case 'answer':
      return 'the ticket opens at the answer of the team. What you write there goes to the team, as every comment to a team does.';
    case 'restart':
      return 'the team reads where it was and goes on.';
    case 'tag':
      return 'it changes at once and you can undo it.';
    case 'link':
      return 'both tickets show the link at once and you can undo it.';
    case 'comment':
      // the comment is the person's, as the activity of the ticket says (the design names Board AI as its writer)
      return 'the comment is written by you, as suggested by Board AI. You can undo it until somebody answers.';
    case 'due_date':
      return 'the date changes at once and you can undo it.';
    case 'assign':
      return `${memberName(item)} gets it and a notification. You can undo it.`;
    case 'status': {
      const keeps = item.holder ? ` ${item.holder} keeps it.` : '';
      return `it moves at once and you can undo it.${keeps}`;
    }
    case 'criteria':
      return 'they go to the end of the ticket. You can change or delete each one there.';
    case 'duplicate':
      return `${key} closes and links to ${item.change.duplicateOf}. Its text stays. You can undo both together.`;
    default:
      return 'it changes at once and you can undo it. The activity of the ticket says you did it, suggested by Board AI.';
  }
}

/** How a ticket that moved on is told, by the status that made a suggestion about it stop fitting. */
const MOVED_ON: Record<string, string> = {
  done: 'it is done',
  testing: 'it is in Testing',
  review: 'it is in Review',
  wont_do: 'it is closed',
};

/** What stands under "This no longer fits": what became of the ticket, where that is what happened. */
export function goneWords(item: BoardAction): string {
  const what = item.ticketStatus === null ? 'it is deleted' : MOVED_ON[item.ticketStatus ?? ''];
  const became = what ? ': ' + what : '';
  return `${item.ticketId} changed meanwhile${became}. Nothing was changed.`;
}

/** The value of the field now, as words; null when the kind has no such field or it holds nothing. */
function nowWords(item: BoardAction): string | null {
  if (!item.now) return null;
  if (item.kind === 'priority') return word(PRIORITY_NAMES, item.now);
  if (item.kind === 'due_date') return longDate(item.now);
  return item.kind === 'status' ? word(STATUS_NAMES, item.now) : null;
}

const STANDS: Partial<Record<BoardActionKind, [string, string]>> = {
  priority: ['is', 'made it'],
  due_date: ['is due on', 'moved it to'],
  status: ['is', 'moved it to'],
};

/** "KAN-162 is Low now", for a change somebody else has since written over; null when that cannot be said. */
export function standsNow(item: BoardAction): string | null {
  const now = nowWords(item);
  const verb = STANDS[item.kind]?.[0];
  return now && verb ? `${item.ticketId} ${verb} ${now} now` : null;
}

/** Why an Undo after a Yes changed nothing: what `by` made of the field since. */
export function changedSince(item: BoardAction, by: string): string {
  const now = item.decidedBy ? nowWords(item) : null;
  const verb = STANDS[item.kind]?.[1];
  if (now && verb) return `${by} ${verb} ${now} since. Nothing was changed.`;
  return `Changed by ${by} since. Nothing was changed.`;
}

/** What a No leaves, before the words about next time; empty where those say it all. */
function noLeaves(item: BoardAction): string {
  switch (item.kind) {
    case 'due_date':
      return 'the date stays. ';
    case 'assign':
      return item.fromMember ? `${item.fromMember.name} keeps it. ` : 'nobody gets it. ';
    case 'status':
      return `it stays ${word(STATUS_NAMES, item.change.old)}. `;
    case 'duplicate':
      return 'both stay as they are. ';
    case 'criteria':
      return 'the ticket stays as it is. ';
    case 'comment':
      return 'nothing is written. ';
    case 'start':
      return 'the team stays free. ';
    case 'answer':
      return 'the team waits. ';
    case 'restart':
      return 'it is left alone. ';
    default:
      return '';
  }
}

/** That a refused suggestion does not come back for a while. */
export function notAgain(item: BoardAction): string {
  if (item.kind === 'answer') return 'I do not show this again; the question stays on the ticket.';
  if (item.kind === 'restart') return 'I do not ask this run again for 2 hours.';
  const about = item.kind === 'link' || item.kind === 'duplicate' ? 'them' : item.ticketId;
  return `I do not ask this about ${about} again for 30 days.`;
}

/** What a No does, in the open suggestion. */
export const noMeans = (item: BoardAction) => `${noLeaves(item)}${notAgain(item)}`;

/** Whether the Yes starts a team, which is asked once more. */
export const startsTeam = (item: BoardAction) => item.kind === 'start' || (item.kind === 'assign' && toTeam(item));

/** Whether making the change did start a run. */
const ranTeam = (item: BoardAction) => startsTeam(item) && !!item.change.runId;

/** Where what a check-in suggests comes from, under the open suggestion. */
export const comesFrom = (item: BoardAction) =>
  item.kind === 'answer'
    ? 'The team’s own answer. Board AI did not change it.'
    : 'The board saw no step, no command and no answer.';

/** "Last step 13:52, 2 of 4 criteria ticked", as far as the board knew it. */
export function lastSeen(item: BoardAction): string {
  const { lastStepAt, done, total, of } = item.change;
  const step = lastStepAt ? `Last step ${clockText(new Date(lastStepAt))}` : 'No step yet';
  return total ? `${step}, ${done ?? 0} of ${total} ${of} ticked` : step;
}
