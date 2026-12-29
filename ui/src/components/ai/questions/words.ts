/** The words of a question card (design/detail/question.md): each line said from what the server holds. */
import type { Question, QuestionAnswer } from '../../../types/questions';
import { hhmm } from '../aiUi';

/** The name of the board's own user, as the server gives it in `answeredBy`. */
export const OWNER = 'Admin';
export const RIGHT = 'You can read this project, not answer for it.';
export const LOST = 'Not connected. Try again when the board answers.';
export const ON_ITS_WAY = 'Your answer is on its way';
export const WENT_ON_ALREADY = 'It went on with this already';

/** "PM, Frontend team", "The board", or the name of an AI from outside. */
export function askerName(q: Question): string {
  const { kind, role, team, label } = q.asker;
  if (kind === 'board') return 'The board';
  if (kind === 'outside') return label || 'An AI from outside';
  const name = team || 'The team';
  if (!role || role === 'lead') return name;
  return `${role.length <= 2 ? role.toUpperCase() : role[0].toUpperCase() + role.slice(1)}, ${name}`;
}

/** "KAN-211 · asked at 14:18 · holds up 4 tickets". */
export function whenLine(q: Question, justNow = false): string {
  const about = q.action?.kind === 'release_blocked' && q.action.version ? `Release ${q.action.version}` : q.ticketId;
  const parts = [about, justNow ? 'asked just now' : `asked at ${hhmm(q.askedAt)}`];
  if (q.blocks > 0) parts.push(`holds up ${q.blocks} ticket${q.blocks === 1 ? '' : 's'}`);
  return parts.filter(Boolean).join(' · ');
}

/** The answer in words: the option, the own words, or both for a reason. */
export function answerWords(answer: QuestionAnswer | null): string {
  if (!answer) return '';
  if (answer.label) return answer.label;
  return answer.text ?? answer.key ?? '';
}

/** "You answered, 14:26" / "Answered by Ha Nguyen, 14:26". */
export function answeredLine(q: Question, me: string): string {
  const at = q.answeredAt ? `, ${hhmm(q.answeredAt)}` : '';
  const by = q.answeredBy ?? 'the board';
  return by === me ? `You answered${at}` : `Answered by ${by}${at}`;
}

/**
 * Whether the work already goes on with the suggestion: a team's question that can wait. The board cannot know that
 * of an AI from outside, which only hears an answer when it checks.
 */
export function wentOn(q: Question): boolean {
  return q.level === 'can_wait' && q.asker.kind !== 'outside';
}

/** It went on by itself and can still be changed. */
export function canChange(q: Question): boolean {
  return q.state === 'defaulted' && q.level === 'stops' && !q.action?.closed;
}

/** The answer is the suggestion the team already goes on with: there is nothing new to tell it. */
export function saysNothingNew(q: Question): boolean {
  if (!q.changed && !wentOn(q)) return false;
  return !q.answer?.text && q.options.some((o) => o.suggested && o.key === q.answer?.key);
}

/** The line under "Sent": what happens next, when there is something to say. */
export function sentLine(q: Question): string {
  if (q.asker.kind === 'outside' || saysNothingNew(q)) return '';
  if (q.asker.kind === 'board') {
    if (q.action?.result) return q.action.result;
    const reasoned = q.options.some((o) => o.needsReason && o.key === q.answer?.key);
    if (!reasoned) return '';
    const release = q.action?.version ? `release ${q.action.version}` : 'the release';
    return `The board tries to put it into ${release}.`;
  }
  if (q.level === 'can_wait' || q.changed) return 'The team gets it as a message.';
  if (q.waitsForOther) return 'The team goes on when its other question has an answer too.';
  if (q.waitsForCheck) return 'The team goes on when the checks in its folder have ended.';
  return 'The team goes on.';
}

/** The window of an option that needs a reason: "Accept KAN-211 anyway?" */
export function reasonTitle(label: string, ticketId: string | null): string {
  if (!ticketId) return `${label}?`;
  const [verb, ...rest] = label.split(' ');
  return `${[verb, ticketId, ...rest].join(' ')}?`;
}

/** What a run's header says while it waits: `count` is the number of its open questions that stop it. */
export const waitsFor = (count: number) => (count === 1 ? 'Waits for your answer' : `Waits for ${count} answers`);
