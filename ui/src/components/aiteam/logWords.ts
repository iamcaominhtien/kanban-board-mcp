/**
 * The log in plain words: one sentence for each action the server may write (`kb_ai::audit::ACTIONS`; a server test
 * reads this file and finds each name). An action without a sentence shows its stored name.
 */
import type { Ending, LogEntry } from '../../api/aiLog';
import { personName } from '../assist/suggestionText';

export interface Words {
  /** Who it is about, as the line says it. */
  who: string;
  /** What follows the name. */
  did: string;
  face: 'board' | 'team' | 'person';
}

export const ENDING_WORDS: Record<Ending, string> = {
  done: 'Done',
  refused: 'Refused by the board',
  failed: 'Failed',
  undone: 'Undone',
  at_work: 'At work',
};

const BOARD = 'The board';

/** The words of a stored value of a field ("in-progress" → "In progress"). */
export function fieldWords(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None';
  if (Array.isArray(value)) return value.map(fieldWords).join(', ');
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value !== 'string') return JSON.stringify(value);
  const known: Record<string, string> = {
    todo: 'To do',
    'in-progress': 'In progress',
    wont_do: 'Won’t do',
    review: 'In review',
  };
  return known[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The change a row of Board AI kept. */
export function changeOf(entry: LogEntry): Record<string, unknown> {
  const change = entry.detail.change;
  return change && typeof change === 'object' ? (change as Record<string, unknown>) : {};
}

/** What Board AI did, and wanted to do, once the values of the change are emptied: before the key. */
const EMPTIED_VERBS: Record<string, [string, string]> = {
  board_ai_tag: ['added a tag to', 'add a tag to'],
  board_ai_link: ['linked', 'link'],
  board_ai_comment: ['wrote a comment on', 'write a comment on'],
  board_ai_priority: ['changed the priority of', 'change the priority of'],
  board_ai_due_date: ['set the date of', 'set the date of'],
  board_ai_assign: ['changed who has', 'change who has'],
  board_ai_status: ['moved', 'move'],
  board_ai_duplicate: ['closed as a duplicate', 'close as a duplicate'],
  board_ai_criteria: ['wrote the criteria of', 'write the criteria of'],
  board_ai_answer: ['answered the team on', 'answer the team on'],
  board_ai_restart: ['restarted the team on', 'restart the team on'],
  board_ai_start: ['started a team on', 'start a team on'],
};

/** What Board AI did, or wanted to do, to a ticket. */
function boardVerbs(entry: LogEntry, key: string): { past: string; wish: string } {
  if (entry.emptiedAt) {
    const [past, wish] = EMPTIED_VERBS[entry.action] ?? ['changed', 'change'];
    return { past: `${past} ${key}`, wish: `${wish} ${key}` };
  }
  const change = changeOf(entry);
  const link = change.link as { ticketId?: string } | undefined;
  const oldWord = text(change.old);
  const newWord = fieldWords(change.new);
  const newName = text(entry.detail.newName) || newWord;
  switch (entry.action) {
    case 'board_ai_tag':
      return { past: `added the tag “${text(change.tag)}” to ${key}`, wish: `add a tag to ${key}` };
    case 'board_ai_link':
      return { past: `linked ${key} to ${link?.ticketId ?? 'another ticket'}`, wish: `link ${key}` };
    case 'board_ai_comment':
      return { past: `asked for criteria in a comment on ${key}`, wish: `write a comment on ${key}` };
    case 'board_ai_priority': {
      const order = ['low', 'medium', 'high', 'critical'];
      const lower = order.indexOf(text(change.new)) < order.indexOf(oldWord);
      return {
        past: `${lower ? 'lowered' : 'raised'} the priority of ${key}`,
        wish: `${lower ? 'lower' : 'raise'} the priority of ${key}`,
      };
    }
    case 'board_ai_due_date':
      return { past: `set the date of ${key}`, wish: `set the date of ${key}` };
    case 'board_ai_assign':
      return { past: `gave ${key} to ${newName}`, wish: `give ${key} to ${newName}` };
    case 'board_ai_status':
      return { past: `moved ${key} to ${newWord}`, wish: `move ${key} to ${newWord}` };
    case 'board_ai_duplicate':
      return { past: `closed ${key} as a duplicate`, wish: `close ${key} as a duplicate` };
    case 'board_ai_criteria':
      return { past: `wrote the criteria of ${key}`, wish: `write the criteria of ${key}` };
    case 'board_ai_answer':
      return { past: `answered the team on ${key}`, wish: `answer the team on ${key}` };
    case 'board_ai_restart':
      return {
        past: `stopped the team that did not answer on ${key} and let it go on`,
        wish: `restart the team that does not answer on ${key}`,
      };
    default:
      return { past: `started ${newName} on ${key}`, wish: `start ${newName} on ${key}` };
  }
}

/** "You" for the person who reads; the board itself and an unnamed person in words. */
function person(name: string | null, you: string): string {
  if (!name) return 'Somebody';
  if (name === 'board' || name === 'System') return BOARD;
  return personName(name, you);
}

function boardWords(entry: LogEntry, you: string): Words {
  const key = entry.target ?? 'a ticket';
  const { past, wish } = boardVerbs(entry, key);
  const by = person(entry.onBehalfOf, you);
  if (entry.result === 'refused') return { who: by, did: `said no to Board AI: ${wish}`, face: 'person' };
  if (entry.result === 'undone') return { who: by, did: `took back a change of Board AI: ${wish}`, face: 'person' };
  if (entry.result !== 'approved') return { who: 'Board AI', did: past, face: 'board' };
  const whose = by === 'You' ? 'your yes' : `the yes of ${by}`;
  return { who: 'Board AI', did: `${past} after ${whose}`, face: 'board' };
}

interface Ctx {
  entry: LogEntry;
  you: string;
  /** The team, or its name at that time. */
  team: string;
  /** The person who did it. */
  by: string;
  /** " on KAN-1", or nothing. */
  on: string;
}

/** The person in the middle of a sentence. */
function asked(c: Ctx): string {
  if (c.by === 'You') return 'you';
  return c.by === BOARD ? 'the board' : c.by;
}

const team = (c: Ctx, did: string): Words => ({ who: c.team, did, face: 'team' });
const by = (c: Ctx, did: string): Words => ({ who: c.by, did, face: 'person' });
const board = (did: string): Words => ({ who: BOARD, did, face: 'board' });

/** The parts of a ticket a tool writes, as the sentence names them. */
const ITEMS: Record<string, string> = {
  comment: 'the comments',
  work_log: 'the work log',
  criterion: 'the criteria',
  sub_task: 'the sub-tasks',
  test_case: 'the test cases',
  attachment: 'the attachments',
  finding: 'the findings',
  goal: 'the goal',
};

/** The names a tool gives a field where a person says another word. */
const FIELD_NAMES: Record<string, string> = {
  description: 'text',
  markdown: 'text',
  body: 'comment',
  acceptance_criteria: 'criteria',
  publish: 'public link',
};

/** "a", "a and b", "a, b and c". */
function listed(words: string[]): string {
  const last = words[words.length - 1];
  return words.length < 2 ? (last ?? '') : `${words.slice(0, -1).join(', ')} and ${last}`;
}

/** What a writing call of a tool did to a ticket or a page: which parts, never what was written. */
function changed(entry: LogEntry, key: string): string {
  const item = text(entry.detail.item);
  const action = text(entry.detail.action);
  if (action === 'comment' || action === 'reply' || (item === 'comment' && action === 'add')) {
    return `commented on ${key}`;
  }
  if (ITEMS[item]) return `changed ${ITEMS[item]} of ${key}`;
  const fields = Array.isArray(entry.detail.fields) ? entry.detail.fields.filter((f) => typeof f === 'string') : [];
  const names = [...new Set(fields.map((f) => FIELD_NAMES[f] ?? f.split('_').join(' ')))];
  if (!names.length) return `changed ${key}`;
  // the first two, then how many more (design/detail/log.md)
  const [first, second, ...rest] = names;
  if (rest.length) return `changed the ${first}, the ${second} and ${rest.length} more of ${key}`;
  return `changed the ${listed(names)} of ${key}`;
}

const pageName = (entry: LogEntry) => (entry.pageTitle ? `the page “${entry.pageTitle}”` : 'a Docs page');
const ticketKey = (entry: LogEntry) => entry.target ?? 'a ticket';

/** The nightly job: how many texts it set out to empty, and after how many days. Written before the first one. */
function emptied(entry: LogEntry): Words {
  const { count, days } = entry.detail;
  const what = count === 1 ? '1 entry' : `${String(count)} entries`;
  return board(`started to empty the text of ${what} older than ${String(days)} days`);
}

const SENTENCES: Record<string, (c: Ctx) => Words> = {
  log_emptied: (c) => emptied(c.entry),
  ticket_created: (c) => team(c, `created ${ticketKey(c.entry)}`),
  ticket_changed: (c) => team(c, changed(c.entry, ticketKey(c.entry))),
  ticket_deleted: (c) => team(c, `deleted ${ticketKey(c.entry)}`),
  page_created: (c) => team(c, `created ${pageName(c.entry)}`),
  page_changed: (c) => team(c, changed(c.entry, pageName(c.entry))),
  page_deleted: (c) => team(c, `deleted ${pageName(c.entry)}`),
  guard_refused: (c) => team(c, `was not allowed to use ${text(c.entry.detail.tool) || 'a tool'}${c.on}`),
  team_created: (c) => by(c, `created ${c.team}`),
  team_updated: (c) => by(c, `changed the settings of ${c.team}`),
  team_paused: (c) => by(c, `paused ${c.team}`),
  team_resumed: (c) => by(c, `resumed ${c.team}`),
  team_removed: (c) => by(c, `removed ${c.team}`),
  team_health: (c) => board(`found ${c.team} ${fieldWords(c.entry.detail.to).toLowerCase()}`),
  project_paused: (c) => by(c, 'paused every AI of this project'),
  project_resumed: (c) => by(c, 'let the AI of this project go on'),
  account_signin: (c) => by(c, `signed in to the AI account ${text(c.entry.detail.account)}`),
  ticket_edited_during_run: (c) => by(c, `changed ${text(c.entry.detail.what)}${c.on} while ${c.team} worked on it`),
  ask_person: (c) => team(c, `asked ${asked(c)} a question${c.on}`),
  answer_question: (c) => ({
    who: person(c.entry.memberName, c.you),
    did: `answered a question${c.on}`,
    face: 'person',
  }),
  run_queued: (c) => team(c, `started a run${c.on}`),
  // the writer of these two keeps who did it as the name; the team is not in the entry
  run_restarted: (c) => ({
    who: person(c.entry.memberName, c.you),
    did: `started the run${c.on} again`,
    face: c.entry.memberName === 'System' ? 'board' : 'person',
  }),
  run_stopped_memory: (c) => board(`stopped the run${c.on}: out of memory`),
  run_finished: (c) => team(c, `finished a run${c.on}`),
  run_failed: (c) => team(c, `failed a run${c.on}`),
  run_cancelled: (c) => team(c, `had its run${c.on} stopped`),
  board_ai_tag: (c) => boardWords(c.entry, c.you),
  board_ai_link: (c) => boardWords(c.entry, c.you),
  board_ai_comment: (c) => boardWords(c.entry, c.you),
  board_ai_priority: (c) => boardWords(c.entry, c.you),
  board_ai_due_date: (c) => boardWords(c.entry, c.you),
  board_ai_assign: (c) => boardWords(c.entry, c.you),
  board_ai_status: (c) => boardWords(c.entry, c.you),
  board_ai_duplicate: (c) => boardWords(c.entry, c.you),
  board_ai_criteria: (c) => boardWords(c.entry, c.you),
  board_ai_start: (c) => boardWords(c.entry, c.you),
  board_ai_answer: (c) => boardWords(c.entry, c.you),
  board_ai_restart: (c) => boardWords(c.entry, c.you),
};

/** The sentences that name a value the entry no longer has, once its text is emptied. */
const EMPTIED_SENTENCES: Record<string, (c: Ctx) => Words> = {
  team_health: (c) => board(`found a change in the health of ${c.team}`),
  account_signin: (c) => by(c, 'signed in to an AI account'),
  ticket_edited_during_run: (c) => by(c, `made a change${c.on} while ${c.team} worked on it`),
  log_emptied: () => board('emptied the text of older entries'),
};

function sentenceFor({ action, emptiedAt }: LogEntry) {
  if (emptiedAt && Object.prototype.hasOwnProperty.call(EMPTIED_SENTENCES, action)) return EMPTIED_SENTENCES[action];
  return Object.prototype.hasOwnProperty.call(SENTENCES, action) ? SENTENCES[action] : null;
}

/** The sentence of one entry, for the person `you`. */
export function sentenceOf(entry: LogEntry, you: string): Words {
  const name = entry.memberName || 'A team';
  const c: Ctx = {
    entry,
    you,
    team: name,
    by: person(entry.onBehalfOf, you),
    on: entry.target ? ` on ${entry.target}` : '',
  };
  const make = sentenceFor(entry);
  if (make) return make(c);
  const about = entry.target ? `, ${entry.target}` : '';
  return { who: name, did: `: ${entry.action}${about}`, face: 'team' };
}

/** What stands between the name and what follows it: nothing before a colon. */
export function gap({ did }: Words): string {
  return did.startsWith(':') ? '' : ' ';
}

/** Which groups the "What" filter offers. */
export const WHAT: [string, string][] = [
  ['', 'Everything'],
  ['tickets', 'Tickets and Docs'],
  ['runs', 'Runs'],
  ['teams', 'Teams'],
  ['board_ai', 'Board AI'],
];
