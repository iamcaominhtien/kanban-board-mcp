/** What a person does with a release: sends it, keeps the answer, and the words for what failed. */
import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { opsApi, opsKeys } from '../../../api/aiProjectOps';
import { releaseApi, releaseKeys } from '../../../api/aiReleases';
import { extractError } from '../../../api/extractError';
import type { Release } from '../../../types/aiReleases';
import { NOT_EVERY_TICKET } from '../../release/planLogic';
import type { RowProblem } from './ReleaseRow';

/** The server's own words when it refused a request because of how things are; null for any other failure. */
function refusal(error: unknown): string | null {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  return [400, 403, 404, 409].includes(status) ? extractError(error) : null;
}

const couldNot = (what: string) => `Couldn't ${what}. Nothing was changed.`;
const NEEDS_CONFIRM = 'The board checks nothing here';

/** What the buttons of a release send. */
export type HeadAction = 'approve' | 'go-on' | 'pause' | 'stop';

/** What a failure says when nothing came back from the server. */
const FAILED: Record<HeadAction, string> = {
  approve: couldNot('approve'),
  'go-on': couldNot('go on'),
  pause: couldNot('pause'),
  stop: "Couldn't stop. The run is still at work.",
};

/** What went wrong in the head of the release. */
export interface HeadProblem {
  text: string;
  again?: () => void;
}

/** The actions of one release, which of them is on its way, and what failed, in the head and by ticket. */
export function useReleaseActions(key: string) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<HeadAction | null>(null);
  const [headProblem, setHeadProblem] = useState<HeadProblem | null>(null);
  const [rowProblems, setRowProblems] = useState<Record<string, RowProblem>>({});
  const [askChecks, setAskChecks] = useState(false);
  const [askTickets, setAskTickets] = useState(false);
  /** What the person said already: the next question does not forget it. */
  const said = useRef({ confirm: false, anyway: false });
  /** By ticket: why "Accept anyway" did not work, until it is pressed again. */
  const [acceptProblems, setAcceptProblems] = useState<Record<string, string>>({});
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

  /** Whether the refusal of an approval is a question to the person; it opens its window. */
  const asks = (why: string) => {
    if (why.startsWith(NEEDS_CONFIRM)) setAskChecks(true);
    else if (why.startsWith(NOT_EVERY_TICKET) && !said.current.anyway) setAskTickets(true);
    else return false;
    return true;
  };

  const head = async (what: HeadAction, send: () => Promise<Release>, again: () => void) => {
    setBusy(what);
    setHeadProblem(null);
    try {
      keep(await send());
    } catch (error) {
      const why = refusal(error);
      const asked = what === 'approve' && why !== null && asks(why);
      if (!asked) setHeadProblem(why ? { text: why } : { text: FAILED[what], again });
      look();
    }
    setBusy(null);
  };

  /** `confirm`: although nothing checks the project. `anyway`: although a ticket is not ready or not read. */
  const approve = async (confirm: boolean, anyway = false): Promise<void> => {
    setAskChecks(false);
    setAskTickets(false);
    said.current = { confirm: confirm || said.current.confirm, anyway: anyway || said.current.anyway };
    const now = said.current;
    await head(
      'approve',
      () => releaseApi.approve(key, now.confirm, now.anyway),
      () => void approve(confirm, anyway),
    );
  };
  /** A window of an approval was closed: what was said before it counts no longer. */
  const forget = () => {
    said.current = { confirm: false, anyway: false };
    setAskChecks(false);
    setAskTickets(false);
  };
  const goOn = async (): Promise<void> =>
    head(
      'go-on',
      () => releaseApi.goOn(key),
      () => void goOn(),
    );
  const pause = async (): Promise<void> =>
    head(
      'pause',
      () => releaseApi.pause(key),
      () => void pause(),
    );
  const stop = async (): Promise<void> =>
    head(
      'stop',
      () => releaseApi.stop(key),
      () => void stop(),
    );

  /** Switches on a folder per ticket, which Approve waits for, without leaving the page. */
  const turnFoldersOn = async (projectId: string): Promise<void> => {
    setHeadProblem(null);
    try {
      await opsApi.patch(projectId, { worktrees: { on: true } });
    } catch (error) {
      const why = refusal(error);
      const again = () => void turnFoldersOn(projectId);
      setHeadProblem(why ? { text: why } : { text: couldNot('turn it on'), again });
    }
    void qc.invalidateQueries({ queryKey: opsKeys.project(projectId) });
    look();
  };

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
  const accept = (ticket: string, reason: string, heldMark?: string) => {
    mine.current.set(ticket, Date.now());
    clearRow(ticket);
    setAcceptProblems(({ [ticket]: _gone, ...rest }) => rest);
    return inWindow('accept it', () => releaseApi.accept(key, ticket, reason, heldMark)).then((why) => {
      if (why) setAcceptProblems((all) => ({ ...all, [ticket]: why }));
      return why;
    });
  };

  return {
    turnFoldersOn,
    busy,
    headProblem,
    rowProblems,
    acceptProblems,
    askChecks,
    setAskChecks,
    askTickets,
    forget,
    mine: mine.current,
    approve,
    goOn,
    pause,
    stop,
    moveOut,
    tryAgain,
    close,
    add,
    accept,
  };
}

export type ReleaseActions = ReturnType<typeof useReleaseActions>;
