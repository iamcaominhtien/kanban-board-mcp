import { describe, expect, it } from 'vitest';
import type { LogEntry } from '../../api/aiLog';
import { sentenceOf } from './logWords';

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
    expect(say('something_new')).toBe('Backend team : something_new, KAN-1');
    expect(say('toString')).toContain('toString');
  });
});
