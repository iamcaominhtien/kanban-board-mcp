import { describe, expect, it } from 'vitest';
import type { LogEntry } from '../../api/aiLog';
import { fieldWords, gap, sentenceOf } from './logWords';

const entry = (action: string, patch: Partial<LogEntry> = {}): LogEntry => ({
  id: 'aud_1',
  seq: 1,
  memberId: 't1',
  memberName: 'Backend team',
  onBehalfOf: 'user',
  runId: null,
  runNumber: null,
  action,
  target: 'KAN-1',
  result: 'info',
  detail: {},
  createdAt: '2026-10-13T08:14:00Z',
  redactions: 0,
  ending: 'done',
  ...patch,
});

const say = (action: string, patch: Partial<LogEntry> = {}) => {
  const { who, did } = sentenceOf(entry(action, patch), 'user');
  return `${who} ${did}`;
};

describe('the sentences of the log', () => {
  it('says who did what, and "You" for the person who reads', () => {
    expect(say('team_paused')).toBe('You paused Backend team');
    expect(say('project_paused', { onBehalfOf: 'Lan' })).toBe('Lan paused every AI of this project');
    expect(say('run_finished')).toBe('Backend team finished a run on KAN-1');
  });

  it('says raised or lowered for a priority', () => {
    const change = (old: string, next: string) => ({
      detail: { change: { field: 'priority', old, new: next } },
      result: 'done',
    });
    expect(say('board_ai_priority', change('medium', 'high'))).toBe('Board AI raised the priority of KAN-1');
    expect(say('board_ai_priority', change('high', 'low'))).toBe('Board AI lowered the priority of KAN-1');
  });

  it('tells a yes, a no and an Undo of Board AI apart', () => {
    const change = { detail: { change: { tag: 'backend' } } };
    expect(say('board_ai_tag', { ...change, result: 'done' })).toBe('Board AI added the tag “backend” to KAN-1');
    expect(say('board_ai_tag', { ...change, result: 'approved' })).toContain('after your yes');
    expect(say('board_ai_tag', { ...change, result: 'refused' })).toBe('You said no to Board AI: add a tag to KAN-1');
    expect(say('board_ai_tag', { ...change, result: 'undone' })).toContain('took back a change of Board AI');
  });

  it('shows the stored name of an action it has no sentence for', () => {
    const unknown = sentenceOf(entry('something_new'), 'user');
    expect(`${unknown.who}${gap(unknown)}${unknown.did}`).toBe('Backend team: something_new, KAN-1');
    expect(say('toString')).toContain('toString');
  });

  // each entry as its writer in the server makes it: the name, for whom, and the detail it keeps
  it.each<[string, Partial<LogEntry>, string]>([
    ['team_created', {}, 'You created Backend team'],
    ['team_updated', {}, 'You changed the settings of Backend team'],
    ['team_resumed', {}, 'You resumed Backend team'],
    ['team_removed', {}, 'You removed Backend team'],
    ['team_health', { detail: { to: 'stuck' }, onBehalfOf: 'board' }, 'The board found Backend team stuck'],
    ['project_resumed', {}, 'You let the AI of this project go on'],
    ['account_signin', { detail: { account: 'Work' } }, 'You signed in to the AI account Work'],
    [
      'ticket_edited_during_run',
      { detail: { what: 'the title' } },
      'You changed the title on KAN-1 while Backend team worked on it',
    ],
    ['ask_person', { onBehalfOf: 'board' }, 'Backend team asked the board a question on KAN-1'],
    ['ask_person', {}, 'Backend team asked you a question on KAN-1'],
    ['answer_question', { memberName: 'Lan' }, 'Lan answered a question on KAN-1'],
    ['run_queued', {}, 'Backend team started a run on KAN-1'],
    ['run_restarted', { memberName: 'System', onBehalfOf: null }, 'The board started the run on KAN-1 again'],
    ['run_restarted', { memberName: 'user', onBehalfOf: null }, 'You started the run on KAN-1 again'],
    ['run_stopped_memory', { memberName: 'System' }, 'The board stopped the run on KAN-1: out of memory'],
    ['run_failed', {}, 'Backend team failed a run on KAN-1'],
    ['run_cancelled', {}, 'Backend team had its run on KAN-1 stopped'],
    [
      'board_ai_due_date',
      { result: 'approved', onBehalfOf: 'Lan', detail: { change: {} } },
      'Board AI set the date of KAN-1 after the yes of Lan',
    ],
    ['board_ai_status', { result: 'done', detail: { change: { new: 'done' } } }, 'Board AI moved KAN-1 to Done'],
    ['board_ai_assign', { result: 'done', detail: { newName: 'Lan', change: {} } }, 'Board AI gave KAN-1 to Lan'],
    ['board_ai_answer', { result: 'approved' }, 'Board AI answered the team on KAN-1 after your yes'],
    ['board_ai_restart', { result: 'done' }, 'Board AI stopped the team that did not answer on KAN-1 and let it go on'],
    ['board_ai_start', { result: 'done', detail: { newName: 'Docs', change: {} } }, 'Board AI started Docs on KAN-1'],
    ['board_ai_duplicate', { result: 'done' }, 'Board AI closed KAN-1 as a duplicate'],
    ['board_ai_criteria', { result: 'done' }, 'Board AI wrote the criteria of KAN-1'],
    ['board_ai_comment', { result: 'done' }, 'Board AI asked for criteria in a comment on KAN-1'],
    [
      'board_ai_link',
      { result: 'done', detail: { change: { link: { ticketId: 'KAN-2' } } } },
      'Board AI linked KAN-1 to KAN-2',
    ],
  ])('%s reads as a sentence', (action, patch, sentence) => {
    expect(say(action, patch)).toBe(sentence);
  });

  it('says "Somebody" for an unnamed person when a named one reads', () => {
    expect(sentenceOf(entry('team_paused'), 'Lan').who).toBe('Somebody');
  });
});

describe('fieldWords', () => {
  it('shows what is in a value of another kind, not the word object', () => {
    expect(fieldWords(3)).toBe('3');
    expect(fieldWords(false)).toBe('false');
    expect(fieldWords({ done: 1 })).toBe('{"done":1}');
  });
});
