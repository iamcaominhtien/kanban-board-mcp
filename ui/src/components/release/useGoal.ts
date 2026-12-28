/** What a person does on the goal page: sends it, keeps the answer of the server, and says when it failed. */
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys } from '../../api/aiReleases';
import { extractError } from '../../api/extractError';
import type { Release } from '../../types/aiReleases';
import { FIELDS, type FieldKey, type FieldValue } from './goalLogic';

export type Saved =
  | { ok: true }
  /** `said`: the server's sentence when it refused; null when nothing came back. */
  | { ok: false; said: string | null };

/** The server's own words when it refused because of how things are. */
function refusal(error: unknown): string | null {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  return [400, 403, 404, 409].includes(status) ? extractError(error) : null;
}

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
        void qc.invalidateQueries({ queryKey: releaseKeys.all });
        return { ok: false, said: refusal(error) };
      }
    },
    [qc, key],
  );
  return {
    write: (field: FieldKey, value: FieldValue, was: FieldValue) =>
      send(() => releaseApi.writeGoal(key, FIELDS[field].name, value, was)),
    ask: (team: string) => send(() => releaseApi.ask(key, team)),
    stop: () => send(() => releaseApi.stopAsking(key)),
    answer: (point: string, pick: { option: string } | { text: string }) =>
      send(() => releaseApi.answer(key, point, pick)),
    reopen: (point: string) => send(() => releaseApi.reopen(key, point)),
    takeSuggestions: () => send(() => releaseApi.takeSuggestions(key)),
  };
}

export type GoalActions = ReturnType<typeof useGoalActions>;
