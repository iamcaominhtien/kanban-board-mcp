/** Yes, No and Undo on what Board AI changed and suggests: what is being asked, what went wrong, what is open. */
import { useCallback, useState } from 'react';
import { isAxiosError } from 'axios';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import type { BoardAction, BoardActionKind } from '../../types/assist';
import { move } from './motion';
import { clockText } from './roundText';
import { startsTeam, stopsWork } from './suggestionText';

export type Doing = 'yes' | 'no' | 'undo';

/** A question asked once more before a team starts or stops. `sending`: it was answered and the board works on it. */
export interface Asking {
  item: BoardAction;
  what: 'start' | 'stop';
  always: boolean;
  sending?: boolean;
}

/**
 * Why a click changed nothing. `still` keeps a suggestion on the screen that somebody else answered meanwhile, and
 * `first` says who and when; `retry` names the answer to offer again when the board never got it.
 */
export interface Problem {
  text: string;
  still?: BoardAction;
  first?: { who: string; said: 'yes' | 'no'; at: string };
  retry?: Doing;
  /** The change stays: an Undo of it is not offered again. */
  kept?: boolean;
  /** Who wrote over the field, when that is why the change stays. */
  changedBy?: string;
}

/** What the 409 of a second Yes or No says. */
export interface Taken {
  state?: BoardAction['state'];
  decided_by?: string | null;
  decided_at?: string | null;
  reason?: 'changed' | 'answered' | 'already' | 'ticked';
  by?: string | null;
}

const detailOf = (error: unknown): unknown => (isAxiosError(error) ? error.response?.data?.detail : undefined);

/** A Yes or No that came second: the words of the row, and for the open suggestion who was first. */
function takenProblem(item: BoardAction, taken: Taken): Problem {
  if (taken.state === 'gone') {
    return { text: `${item.ticketId} changed meanwhile, so this no longer fits. Nothing was changed.`, still: item };
  }
  if (taken.state !== 'done' && taken.state !== 'refused') {
    return { text: 'Somebody is answering this now. Your click changed nothing.', still: item };
  }
  const at = taken.decided_at ? clockText(new Date(taken.decided_at)) : '';
  const who = taken.decided_by === 'user' || !taken.decided_by ? 'Somebody' : taken.decided_by;
  const said = taken.state === 'done' ? 'yes' : 'no';
  const when = at ? `, at ${at}` : '';
  return {
    text: `${who} already said ${said} to ${item.ticketId}${when}. Your click changed nothing.`,
    still: item,
    first: { who, said, at },
  };
}

const whoWrote = (taken: Taken) => (!taken.by || taken.by === 'user' ? 'somebody' : taken.by);

/** The words for an Undo that is not possible. */
export function keptText(taken: Taken): string {
  const by = whoWrote(taken);
  switch (taken.reason) {
    case 'answered':
      return 'Somebody answered this comment, so it stays.';
    case 'ticked':
      return 'Somebody ticked one of them. Nothing was changed.';
    case 'already':
      return 'This was undone already. Nothing was changed.';
    default:
      return `Changed by ${by} since. Nothing was changed.`;
  }
}

/** The words for an answer the board never got, or could not carry out. */
function failedText(item: BoardAction, doing: Doing): string {
  if (doing === 'no') return "Couldn't keep your No. Nothing was changed.";
  if (doing === 'undo') {
    return startsTeam(item) && item.runActive
      ? "Couldn't stop the team. It works on."
      : "Couldn't undo this. Nothing was changed.";
  }
  return startsTeam(item)
    ? "Couldn't start the team. Nothing was changed."
    : `Couldn't change ${item.ticketId}. Nothing was changed.`;
}

function problemOf(item: BoardAction, doing: Doing, error: unknown): Problem {
  const detail = detailOf(error);
  if (detail && typeof detail === 'object') {
    const taken = detail as Taken;
    if (taken.reason) {
      const changedBy = taken.reason === 'changed' ? whoWrote(taken) : undefined;
      return { text: keptText(taken), kept: true, changedBy };
    }
    if (taken.state) return takenProblem(item, taken);
  }
  const status = isAxiosError(error) ? (error.response?.status ?? 0) : 0;
  if (status >= 400 && status < 500) {
    const why = extractError(error).replace(/\.$/, '');
    return { text: `The board says no: ${why}. Nothing was changed.` };
  }
  return { text: failedText(item, doing), retry: doing };
}

/** What the last answer did, for the open suggestion. */
export interface Answered {
  id: string;
  doing: Doing;
  always: boolean;
}

/** The answers of one panel; `refetch` reads the list again after each. */
export function useSuggestionAnswers(refetch: () => Promise<unknown>) {
  const [busy, setBusy] = useState<Record<string, Doing>>({});
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const returned = useCallback(() => setReturnTo(null), []);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [learned, setLearned] = useState<{ id: string; kind: BoardActionKind } | null>(null);

  const forget = useCallback((id: string) => {
    setProblems((before) => Object.fromEntries(Object.entries(before).filter(([key]) => key !== id)));
  }, []);
  const quiet = useCallback(() => setAnswered(null), []);

  const send = useCallback(
    async (item: BoardAction, doing: Doing, always = false, confirmed = false) => {
      const { id } = item;
      setBusy((before) => ({ ...before, [id]: doing }));
      forget(id);
      try {
        // a Yes that stops a team is confirmed by itself: the row and the open suggestion both say so beforehand
        if (doing === 'yes') await assistApi.boardYes(id, always, confirmed || stopsWork(item));
        else if (doing === 'no') await assistApi.boardNo(id);
        else {
          const { learned: kind } = await assistApi.boardUndo(id, confirmed);
          if (kind) setLearned({ id, kind });
        }
        await refetch();
        setAnswered({ id, doing, always });
      } catch (error) {
        setProblems((before) => ({ ...before, [id]: problemOf(item, doing, error) }));
        await refetch();
      } finally {
        setBusy((before) => Object.fromEntries(Object.entries(before).filter(([key]) => key !== id)));
      }
    },
    [refetch, forget],
  );

  return {
    busy,
    problems,
    openId,
    asking,
    answered,
    learned,
    open: (id: string) =>
      move(() => {
        setAnswered(null);
        setOpenId(id);
      }),
    close: () =>
      move(() => {
        setReturnTo(openId);
        setOpenId(null);
      }),
    /** The suggestion that was just closed, whose "Why?" takes the focus back. */
    returnTo,
    returned,
    /** Yes; a Yes that starts a team is asked once more first. */
    yes: (item: BoardAction, always = false) => {
      if (startsTeam(item)) setAsking({ item, what: 'start', always });
      else void send(item, 'yes', always);
    },
    no: (item: BoardAction) => void send(item, 'no'),
    /** Undo; one that stops a team at work is asked first. */
    undo: (item: BoardAction) => {
      if (startsTeam(item) && item.runActive) setAsking({ item, what: 'stop', always: false });
      else void send(item, 'undo');
    },
    /** Takes away the line of one row, which stands for a short while only. */
    forget,
    /** Takes away the line about the last answer. */
    quiet,
    cancelAsk: () => move(() => setAsking((now) => (now?.sending ? now : null))),
    /** The question stays up, saying that it starts or stops, until the board answered. */
    confirmAsk: () => {
      if (!asking || asking.sending) return;
      setAsking({ ...asking, sending: true });
      const doing = asking.what === 'start' ? 'yes' : 'undo';
      void send(asking.item, doing, asking.always, true).finally(() => move(() => setAsking(null)));
    },
  };
}

export type SuggestionAnswers = ReturnType<typeof useSuggestionAnswers>;
