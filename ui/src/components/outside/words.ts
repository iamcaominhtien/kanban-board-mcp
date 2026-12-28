/** The words about an AI from outside (design/detail/outside.md). */
import type { OutsideAi } from '../../types/outside';

const DID: Record<string, string> = {
  comment: 'Wrote a comment',
  work_log: 'Wrote in the work log',
  picture: 'Added a picture',
  file: 'Added a file',
  subtask: 'Added a sub-task',
  subtask_done: 'Ticked a sub-task',
  criterion: 'Added a criterion',
  criterion_done: 'Checked a criterion',
  test_case: 'Wrote a test case',
  finding: 'Wrote a finding',
  created: 'Made the ticket',
  deleted: 'Deleted the ticket',
  status: 'Moved the ticket',
  updated: 'Changed the ticket',
  branch: 'Worked on a branch',
  question: 'Asked a question',
};

/** "just now" in the first minute, then "3 min ago", then "5 h ago". */
export function since(iso: string, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

/** "Wrote a comment, 1 min ago", or what an AI that wrote to no ticket is said to have done. */
export function lastLine(ai: OutsideAi, now: number): string {
  const when = since(ai.lastSeen, now);
  if (!ai.lastAction && ai.questionId) return `${DID.question}, ${when}`;
  if (!ai.lastAction) return `It has only read so far, last call ${when}`;
  return `${DID[ai.lastAction] ?? 'Changed the ticket'}, ${when}`;
}

/** A label in two parts: its number is never cut off with a long name. */
export function splitLabel(label: string): [string, string] {
  const number = / \d+$/.exec(label);
  return number ? [label.slice(0, number.index), number[0]] : [label, ''];
}
