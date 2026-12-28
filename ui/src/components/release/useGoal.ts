/** What a person does on the goal page: sends it, keeps the answer of the server, and says when it failed. */
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys, type LineEdit, type PointPick, type SeenPoint } from '../../api/aiReleases';
import { extractError } from '../../api/extractError';
import { personWords } from '../ai/code/checksLogic';
import type { Release } from '../../types/aiReleases';
import { FIELDS, type FieldKey, type FieldValue } from './goalLogic';

export type Saved =
  | { ok: true }
  /** `said`: the server's sentence when it refused; null when nothing came back. `conflict`: somebody was first. */
  | { ok: false; said: string | null; conflict: boolean };

/** The server's own words when it refused because of how things are. */
function refusal(error: unknown): { said: string | null; conflict: boolean } {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  const sentence = [400, 403, 404, 409].includes(status) ? extractError(error) : null;
  // "Changed by user" is the board's own name for the owner
  const said = sentence?.replace(/^Changed by (\S+)$/, (_, name: string) => `Changed by ${personWords(name)}`) ?? null;
  return { said, conflict: status === 409 && (sentence?.startsWith('Changed by ') ?? false) };
}

/** How long a refusal waits for the page of now, so that it is shown beside what stands there. */
const LOOK_MS = 3000;

/** The requests of the goal page of one release. */
export function useGoalActions(key: string) {
  const qc = useQueryClient();
  const send = useCallback(
    async (call: () => Promise<Release>): Promise<Saved> => {
      try {
        const release = await call();
        // an older look that is still on its way must not land on top of this answer
        void qc.cancelQueries({ queryKey: releaseKeys.one(key) });
        qc.setQueryData(releaseKeys.one(key), release);
        void qc.invalidateQueries({ queryKey: releaseKeys.all });
        return { ok: true };
      } catch (error) {
        const why = refusal(error);
        const look = qc.invalidateQueries({ queryKey: releaseKeys.all });
        if (why.conflict) await Promise.race([look, new Promise((done) => globalThis.setTimeout(done, LOOK_MS))]);
        return { ok: false, ...why };
      }
    },
    [qc, key],
  );
  return {
    write: (field: FieldKey, value: FieldValue, was: FieldValue) =>
      send(() => releaseApi.writeGoal(key, FIELDS[field].name, value, was)),
    writeLine: (id: string, edit: LineEdit) => send(() => releaseApi.writeLine(key, id, edit)),
    ask: (team: string) => send(() => releaseApi.ask(key, team)),
    stop: () => send(() => releaseApi.stopAsking(key)),
    answer: (point: string, pick: PointPick) => send(() => releaseApi.answer(key, point, pick)),
    reopen: (point: string, givenAt: string) => send(() => releaseApi.reopen(key, point, givenAt)),
    takeSuggestions: (seen: SeenPoint[]) => send(() => releaseApi.takeSuggestions(key, seen)),
  };
}

export type GoalActions = ReturnType<typeof useGoalActions>;
