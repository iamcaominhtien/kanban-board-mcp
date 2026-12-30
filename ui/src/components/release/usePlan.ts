/** What a person does on the plan page: sends it, keeps the answer of the server, and says when it failed. */
import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { opsApi, opsKeys } from '../../api/aiProjectOps';
import { releaseApi, releaseKeys } from '../../api/aiReleases';
import { extractError } from '../../api/extractError';
import type { Release } from '../../types/aiReleases';
import { APPROVE_FAILED, NOT_EVERY_TICKET } from './planLogic';

const NEEDS_CONFIRM = 'The board checks nothing here';

/** The server's own words when it refused because of how things are; null for any other failure. */
function refusal(error: unknown): string | null {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  return [400, 403, 404, 409].includes(status) ? extractError(error) : null;
}

/** A request that did not do what was asked. `again` is offered when nothing came back. */
export interface PlanProblem {
  text: string;
  again?: () => void;
}

/** The window "Approve" opens first. */
export type Asking = 'tickets' | 'checks' | null;

/** The requests of the plan page of one release. */
export function usePlanActions(key: string, onApproved: () => void) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const onTheWay = useRef(new Set<string>());
  const [problem, setProblem] = useState<PlanProblem | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  /** The person said "Approve anyway" to the tickets: the question about the checks does not forget it. */
  const anyway = useRef(false);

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

  /** Runs one request; a second press while it is on its way does nothing. Answers whether it was done. */
  const once = async (name: string, call: () => Promise<Release>, failed: (error: unknown) => void) => {
    if (onTheWay.current.has(name)) return false;
    onTheWay.current.add(name);
    setBusy(new Set(onTheWay.current));
    setProblem(null);
    let done = true;
    try {
      keep(await call());
    } catch (error) {
      done = false;
      // how things are now is not what this window shows
      void qc.invalidateQueries({ queryKey: releaseKeys.all });
      failed(error);
    }
    onTheWay.current.delete(name);
    setBusy(new Set(onTheWay.current));
    return done;
  };

  /** `retry` is false where the page keeps a button of its own for the same request. */
  const send = (name: string, words: string, call: () => Promise<Release>, retry = true): Promise<boolean> =>
    once(name, call, (error) => {
      const said = refusal(error);
      const again = retry ? () => void send(name, words, call) : undefined;
      setProblem(said ? { text: said } : { text: `Couldn't ${words}. Nothing was changed.`, again });
    });

  const approve = async (confirm: boolean, taken = anyway.current): Promise<void> => {
    anyway.current = taken;
    setAsking(null);
    const failed = (error: unknown) => {
      const said = refusal(error);
      if (said?.startsWith(NEEDS_CONFIRM)) setAsking('checks');
      else if (said?.startsWith(NOT_EVERY_TICKET) && !taken) setAsking('tickets');
      else setProblem(said ? { text: said } : { text: APPROVE_FAILED, again: () => void approve(confirm, taken) });
    };
    if (await once('approve', () => releaseApi.approve(key, confirm, taken), failed)) onApproved();
  };

  return {
    busy,
    problem,
    asking,
    setAsking,
    approve,
    /** Switches on a folder per ticket, which Approve waits for, without leaving the page. */
    turnFoldersOn: (projectId: string) =>
      send('folders', 'turn it on', async () => {
        await opsApi.patch(projectId, { worktrees: { on: true } });
        void qc.invalidateQueries({ queryKey: opsKeys.project(projectId) });
        return releaseApi.get(key);
      }),
    plan: () => send('plan', 'plan it again', () => releaseApi.plan(key)),
    stop: () => send('stop', 'stop it', () => releaseApi.stopPlan(key)),
    /** Answers whether the reader is on it now: it may be held, and then nothing is being read. */
    check: async () => {
      let started = false;
      const done = await send('check', 'read again', async () => {
        const release = await releaseApi.check(key);
        started = release.planning.state === 'checking';
        return release;
      });
      return done && started;
    },
    // the form keeps the words and its own button: a link would send them a second time, form or no form
    add: (title: string) => send('add', 'add the ticket', () => releaseApi.addByTitle(key, title), false),
    accept: (ticket: string) => send(`accept-${ticket}`, 'accept it', () => releaseApi.acceptAnyway(key, ticket)),
  };
}

export type PlanActions = ReturnType<typeof usePlanActions>;
