/** Yes, No and Undo on what Board AI changed and suggests: what is being asked, what went wrong, what is open. */
import { useCallback, useState } from 'react';
import { isAxiosError } from 'axios';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import type { BoardAction, BoardActionKind } from '../../types/assist';
import { clockText } from './roundText';
import { afterNo, startsTeam } from './suggestionText';

export type Doing = 'yes' | 'no' | 'undo';

/** A question asked once more before a team starts or stops. */
export interface Asking {
  item: BoardAction;
  what: 'start' | 'stop';
  always: boolean;
}

/** Why a click changed nothing. `still` keeps a suggestion on the screen that somebody else answered meanwhile. */
export interface Problem {
  text: string;
  still?: BoardAction;
}

/** What the 409 of a second Yes or No says. */
interface Taken {
  state?: BoardAction['state'];
  decided_by?: string | null;
  decided_at?: string | null;
  reason?: 'changed' | 'answered' | 'already' | 'ticked';
  by?: string | null;
}

const detailOf = (error: unknown): unknown => (isAxiosError(error) ? error.response?.data?.detail : undefined);

/** The words for a Yes or No that came second. */
function takenText(item: BoardAction, taken: Taken): string {
  const since = taken.decided_at ? ` since ${clockText(new Date(taken.decided_at))}` : '';
  const who = taken.decided_by === 'user' || !taken.decided_by ? 'Somebody' : taken.decided_by;
  switch (taken.state) {
    case 'done':
      return `${who} already said yes${since}. Your click changed nothing.`;
    case 'refused':
      return `${afterNo(item)}: ${who} already said no${since}. Your click changed nothing.`;
    case 'gone':
      return `This no longer fits: ${item.ticketId} changed meanwhile. Nothing was changed.`;
    default:
      return `${who} is answering this now. Your click changed nothing.`;
  }
}

/** The words for an Undo that is not possible. */
function keptText(taken: Taken): string {
  const by = !taken.by || taken.by === 'user' ? 'somebody' : taken.by;
  switch (taken.reason) {
    case 'answered':
      return `The comment was answered by ${by}. Nothing was changed.`;
    case 'ticked':
      return `A criterion was ticked by ${by}. Nothing was changed.`;
    case 'already':
      return 'This was undone already. Nothing was changed.';
    default:
      return `Changed by ${by} since. Nothing was changed.`;
  }
}

function problemOf(item: BoardAction, doing: Doing, error: unknown): Problem {
  const detail = detailOf(error);
  if (detail && typeof detail === 'object') {
    const taken = detail as Taken;
    if (taken.reason) return { text: keptText(taken) };
    if (taken.state) return { text: takenText(item, taken), still: item };
  }
  const why = extractError(error);
  if (doing === 'undo') return { text: `Couldn't undo this. Nothing was changed. ${why}` };
  if (doing === 'no') return { text: `Couldn't keep your No. Nothing was changed. ${why}` };
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === 409) return { text: `The board says no: ${why}` };
  return { text: `Couldn't change ${item.ticketId}. Nothing was changed. ${why}` };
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
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [learned, setLearned] = useState<{ id: string; kind: BoardActionKind } | null>(null);

  const send = useCallback(
    async (item: BoardAction, doing: Doing, always = false) => {
      const { id } = item;
      setBusy((before) => ({ ...before, [id]: doing }));
      setProblems((before) => Object.fromEntries(Object.entries(before).filter(([key]) => key !== id)));
      try {
        if (doing === 'yes') await assistApi.boardYes(id, always);
        else if (doing === 'no') await assistApi.boardNo(id);
        else {
          const { learned: kind } = await assistApi.boardUndo(id);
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
    [refetch],
  );

  return {
    busy,
    problems,
    openId,
    asking,
    answered,
    learned,
    open: (id: string) => {
      setAnswered(null);
      setOpenId(id);
    },
    close: () => setOpenId(null),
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
    cancelAsk: () => setAsking(null),
    confirmAsk: () => {
      if (!asking) return;
      setAsking(null);
      void send(asking.item, asking.what === 'start' ? 'yes' : 'undo', asking.always);
    },
  };
}

export type SuggestionAnswers = ReturnType<typeof useSuggestionAnswers>;
