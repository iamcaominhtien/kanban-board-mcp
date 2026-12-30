import { useCallback, useEffect, useState } from 'react';
import { questionsApi, useQuestionRows } from '../../../api/questions';
import type { AnswerBody, Question } from '../../../types/questions';

/** How long "Not sent" and "Already sent" stay on a card. */
export const NOTICE_MS = 10_000;

/** What did not reach the board; an answer keeps its body for "Try again". */
export type Failure =
  { kind: 'send'; body: AnswerBody } | { kind: 'joined'; words: string } | { kind: 'undo' } | { kind: 'later' };

export type Notice = 'undone' | 'late';

const conflict = (err: unknown) => (err as { response?: { status?: number } })?.response?.status === 409;
const detailOf = (err: unknown) => (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
const sentAlready = (err: unknown) => detailOf(err) === 'Already sent';
/** How the board's refusal begins when the held files are not those the person saw. */
const LIST_CHANGED = 'The held files changed';

/** An answer this card sent: `landed` once the row has moved on. */
interface Sent {
  body: AnswerBody;
  from: Question['state'];
  landed: boolean;
}

/** The three things a person does with a question, with what is on its way and what failed. */
export function useCardActions(question: Question) {
  const { keep, refresh } = useQuestionRows();
  const [sent, setSent] = useState<Sent | null>(null);
  const [undoing, setUndoing] = useState(false);
  /** An Undo has no answer yet, whatever the row says meanwhile. */
  const [undoSent, setUndoSent] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const { id, state } = question;

  // the row comes back a moment after the request: until then the card stays on its way
  if (sent && !sent.landed && sent.from !== state) setSent({ ...sent, landed: true });
  // taken back in another window: the next answer is not this one
  if (sent?.landed && (state === 'open' || state === 'defaulted')) setSent(null);
  if (undoing && state !== 'answering') setUndoing(false);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  /** The board's words when nothing was accepted because the held files changed, so their window comes back. */
  const send = useCallback(
    async (body: AnswerBody): Promise<string | null> => {
      setFailure(null);
      setNotice(null);
      setSent({ body, from: state, landed: false });
      try {
        keep(await questionsApi.answer(id, body));
      } catch (err) {
        setSent(null);
        const words = conflict(err) ? detailOf(err) : undefined;
        // the work is built in: the board says where to change it, and the row alone would not
        if (words?.includes('has joined already')) setFailure({ kind: 'joined', words });
        // someone else was first, or it is withdrawn: the row says which
        else if (conflict(err)) refresh();
        else setFailure({ kind: 'send', body });
        return words?.startsWith(LIST_CHANGED) ? words : null;
      }
      return null;
    },
    [id, state, keep, refresh],
  );

  const undo = useCallback(async () => {
    setFailure(null);
    setUndoing(true);
    setUndoSent(true);
    try {
      keep(await questionsApi.undo(id));
      setSent(null);
      setNotice('undone');
    } catch (err) {
      setUndoing(false);
      if (conflict(err)) {
        // another 409 says who answered: the fresh row shows that, and it is not "too late"
        if (sentAlready(err)) setNotice('late');
        refresh();
      } else setFailure({ kind: 'undo' });
    } finally {
      setUndoSent(false);
    }
  }, [id, keep, refresh]);

  /** `true` when the reminder is set. */
  const later = useCallback(async () => {
    setFailure(null);
    try {
      keep(await questionsApi.later(id));
      return true;
    } catch (err) {
      if (conflict(err)) refresh();
      else setFailure({ kind: 'later' });
      return false;
    }
  }, [id, keep, refresh]);

  const pending = sent && !sent.landed ? sent.body : null;
  /** This card sent the answer it now shows. */
  const answeredHere = !!sent?.landed;
  /** The card still has something to tell: a list must not let it go. */
  const holds = undoSent || notice === 'late';
  return { pending, answeredHere, undoing, holds, failure, notice, send, undo, later };
}

export type CardActions = ReturnType<typeof useCardActions>;
