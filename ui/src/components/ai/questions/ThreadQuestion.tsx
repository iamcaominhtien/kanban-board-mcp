import type { Question } from '../../../types/questions';
import { OutsideAvatar, OutsideBadge } from '../../outside/OutsideName';
import { AiBadge } from '../AiThread';
import { AiAvatar, hhmm, useAiBoardState } from '../aiUi';
import { TicketCards } from './TicketQuestions';
import css from './questionCard.module.css';
import { askerName } from './words';

/** A question as an entry of its own in the comments of its ticket. */
export function ThreadQuestion({ question, readAt }: { question: Question; readAt: number }) {
  const { members } = useAiBoardState();
  const member = members.get(question.asker.memberId ?? '');
  return (
    <div className={`${css.scope} ${css.entry}`} data-testid="comment-question">
      {question.asker.kind === 'outside' ? (
        <OutsideAvatar />
      ) : (
        <AiAvatar color={member?.color} size={28} title={member?.name} />
      )}
      <div className={`${css.grow} ${css.entryBody}`}>
        <div className={css.entryHead}>
          <span className={css.strong}>{question.asker.team ?? askerName(question)}</span>
          {question.asker.kind === 'outside' ? <OutsideBadge /> : question.asker.kind !== 'board' && <AiBadge />}
          <span className={css.muted}>{hhmm(question.askedAt)}</span>
        </div>
        <TicketCards rows={[question]} readAt={readAt} />
      </div>
    </div>
  );
}

/**
 * Whether a comment is the board's note of a question that now has a card of its own: the card takes its place.
 * Older notes, from before questions had rows, stay.
 */
export function isCardedNote(comment: { at: string; kind?: string; runId?: string }, questions: Question[]): boolean {
  if (comment.kind !== 'question') return false;
  const noted = Date.parse(comment.at) + 5000;
  return questions.some((q) => q.runId === comment.runId && Date.parse(q.askedAt) <= noted);
}
