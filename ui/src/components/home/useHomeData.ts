/** The data Home and the lock screen read: the same queries the board uses, never filtered by its search. */
import { useEffect, useMemo, useState } from 'react';
import { useAiBoard } from '../../api/ai';
import { useMembers } from '../../api/members';
import { useTickets } from '../../api/tickets';
import { boardSummary, type BoardSummary } from './boardSummary';

/** The current time, refreshed on each minute, so clocks, due dates and the sky move on while a screen stays open. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 60_000 - (Date.now() % 60_000) + 50);
    return () => window.clearTimeout(timer);
  }, [now]);
  return now;
}

export interface HomeData {
  now: Date;
  /** `null` until the tickets of this project have arrived once. */
  summary: BoardSummary | null;
  /** The tickets could not be loaded and there is nothing to show. */
  loadFailed: boolean;
  /** The last reload failed; what is shown is older. */
  refreshFailed: boolean;
  /** The AI state is not known yet. */
  aiUnknown: boolean;
  /** The AI state could not be loaded or reloaded. */
  aiFailed: boolean;
  retryTickets: () => void;
  retryAi: () => void;
}

/** Loads a project's tickets, AI runs and members and sums them up. */
export function useHomeData(projectId: string): HomeData {
  const now = useNow();
  const tickets = useTickets(projectId);
  const ai = useAiBoard(projectId);
  const members = useMembers(projectId);
  // who reviews decides the group, so the first picture waits for the members too
  const membersKnown = !!members.data || members.isError;
  const summary = useMemo(
    () => (tickets.data && membersKnown ? boardSummary(tickets.data, ai.data?.tickets, members.data ?? [], now) : null),
    [tickets.data, ai.data, members.data, membersKnown, now],
  );
  return {
    now,
    summary,
    loadFailed: tickets.isError && !tickets.data,
    refreshFailed: tickets.isError && !!tickets.data,
    aiUnknown: !ai.data,
    aiFailed: ai.isError,
    retryTickets: () => void tickets.refetch(),
    retryAi: () => void ai.refetch(),
  };
}
