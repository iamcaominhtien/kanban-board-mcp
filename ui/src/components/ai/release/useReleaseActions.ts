/** What a person does with a release: sends it, keeps the answer, and the words for what failed. */
import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys } from '../../../api/aiReleases';
import { extractError } from '../../../api/extractError';
import type { Release } from '../../../types/aiReleases';
import type { RowProblem } from './ReleaseRow';

/** The server's own words when it refused a request because of how things are; null for any other failure. */
function refusal(error: unknown): string | null {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  return [400, 403, 404, 409].includes(status) ? extractError(error) : null;
}

const couldNot = (what: string) => `Couldn't ${what}. Nothing was changed.`;
const NEEDS_CONFIRM = 'The board checks nothing here';

/** What went wrong in the head of the release. */
export interface HeadProblem {
  text: string;
  again?: () => void;
}

/** The actions of one release, which of them is on its way, and what failed, in the head and by ticket. */
export function useReleaseActions(key: string) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'approve' | 'go-on' | null>(null);
  const [headProblem, setHeadProblem] = useState<HeadProblem | null>(null);
  const [rowProblems, setRowProblems] = useState<Record<string, RowProblem>>({});
  const [askChecks, setAskChecks] = useState(false);
  /** The tickets this window has just done something with: what changes there is no news to the person. */
  const mine = useRef(new Map<string, number>());

  const keep = useCallback(
    (release: Release) => {
      // an older look that is still on its way must not land on top of this answer
      void qc.cancelQueries({ queryKey: releaseKeys.one(key) });
      qc.setQueryData(releaseKeys.one(key), release);
      void qc.invalidateQueries({ queryKey: releaseKeys.all });
      void qc.invalidateQueries({ queryKey: ['tickets'] });
    },
    [qc, key],
  );
  /** The server said no, or nothing: how things are now is not what this window shows. */
  const look = useCallback(() => void qc.invalidateQueries({ queryKey: releaseKeys.all }), [qc]);

  const head = async (what: 'approve' | 'go-on', send: () => Promise<Release>, words: string, again: () => void) => {
    setBusy(what);
    setHeadProblem(null);
    try {
      keep(await send());
    } catch (error) {
      const said = refusal(error);
      if (what === 'approve' && said && said.startsWith(NEEDS_CONFIRM)) setAskChecks(true);
      else setHeadProblem(said ? { text: said } : { text: couldNot(words), again });
      look();
    }
    setBusy(null);
  };

  const approve = async (confirm: boolean): Promise<void> => {
    setAskChecks(false);
    await head(
      'approve',
      () => releaseApi.approve(key, confirm),
      'approve',
      () => void approve(confirm),
    );
  };
  const goOn = async (): Promise<void> =>
    head(
      'go-on',
      () => releaseApi.goOn(key),
      'go on',
      () => void goOn(),
    );

  const clearRow = (ticket: string) => setRowProblems(({ [ticket]: _gone, ...rest }) => rest);

  const onTheWay = useRef(new Set<string>());
  const row = async (ticket: string, words: string, send: () => Promise<Release>, again: () => void) => {
    // a second press while the first is on its way would only be refused
    if (onTheWay.current.has(ticket)) return;
    onTheWay.current.add(ticket);
    mine.current.set(ticket, Date.now());
    clearRow(ticket);
    try {
      keep(await send());
    } catch (error) {
      const said = refusal(error);
      const problem = said ? { text: said } : { text: couldNot(words), again };
      setRowProblems((all) => ({ ...all, [ticket]: problem }));
      look();
    }
    onTheWay.current.delete(ticket);
  };
  const moveOut = async (ticket: string): Promise<void> =>
    row(
      ticket,
      'move it out',
      () => releaseApi.moveOut(key, ticket),
      () => void moveOut(ticket),
    );
  const tryAgain = async (ticket: string): Promise<void> =>
    row(
      ticket,
      'try it once more',
      () => releaseApi.add(key, ticket),
      () => void tryAgain(ticket),
    );

  /** For a window: why it failed, null when it worked. */
  const inWindow = async (words: string, send: () => Promise<Release>): Promise<string | null> => {
    try {
      keep(await send());
      return null;
    } catch (error) {
      look();
      return refusal(error) ?? couldNot(words);
    }
  };
  const close = () => {
    setHeadProblem(null);
    return inWindow('close it', () => releaseApi.close(key));
  };
  const add = (ticket: string) => {
    mine.current.set(ticket, Date.now());
    clearRow(ticket);
    return inWindow('add it', () => releaseApi.add(key, ticket));
  };
  const accept = (ticket: string, reason: string) => {
    mine.current.set(ticket, Date.now());
    clearRow(ticket);
    return inWindow('accept it', () => releaseApi.accept(key, ticket, reason));
  };

  return {
    busy,
    headProblem,
    rowProblems,
    askChecks,
    setAskChecks,
    mine: mine.current,
    approve,
    goOn,
    moveOut,
    tryAgain,
    close,
    add,
    accept,
  };
}

export type ReleaseActions = ReturnType<typeof useReleaseActions>;
