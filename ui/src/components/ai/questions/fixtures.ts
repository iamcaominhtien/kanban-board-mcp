/** Questions as the API gives them, for the tests of the cards. */
import type { Question, QuestionOption } from '../../../types/questions';

/** A choice of a question. */
export const option = (key: string, label: string, over: Partial<QuestionOption> = {}): QuestionOption => ({
  key,
  label,
  cost: '',
  suggested: false,
  needsReason: false,
  ...over,
});

/** The suggested choice of the sample question. */
export const LEAVE = option('leave', 'Leave it for 5.13', {
  cost: 'The other 10 can go out in 5.12.',
  suggested: true,
});
/** The other choice of the sample question. */
export const RETRY = option('retry', 'Try once more', { cost: 'About 2 more hours of work.' });

/** An open question that stops the work. */
export const question = (over: Partial<Question> = {}): Question => ({
  id: 'q1',
  projectId: 'p1',
  ticketId: 'KAN-211',
  runId: 'r1',
  asker: { kind: 'team', team: 'Frontend team', role: 'PM', memberId: 't1' },
  action: null,
  level: 'stops',
  reversible: true,
  text: 'Leave the note about hidden tickets for 5.13, or try once more?',
  options: [LEAVE, RETRY],
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: '2026-11-05T14:18:00Z',
  defaultAt: '2026-11-05T14:28:00Z',
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
  ...over,
});

/** The row the server answers with right after a click: ten seconds to take it back. */
export function answering(over: Partial<Question> = {}): Question {
  const row = question(over);
  const state = row.state === 'open' ? 'answering' : row.state;
  return {
    ...row,
    state,
    answer: row.answer ?? { key: 'retry', label: 'Try once more' },
    answeredBy: row.answeredBy ?? 'Admin',
    answeredAt: row.answeredAt ?? new Date().toISOString(),
    undoUntil: state === 'answering' ? (row.undoUntil ?? new Date(Date.now() + 10_000).toISOString()) : null,
    undoLeftMs: state === 'answering' ? (row.undoLeftMs ?? 10_000) : null,
  };
}
