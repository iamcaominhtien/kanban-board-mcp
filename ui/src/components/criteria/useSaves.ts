import { useCallback, useState } from 'react';
import { useTimed } from './useTimed';

/** A change on its way to the board: a promise that fails when the board did not take it. */
export type Save = () => unknown;

/**
 * Which rows are being saved and which could not be: a failed row keeps what to try again, for ten seconds.
 */
export function useSaves() {
  const [busy, setBusy] = useState<ReadonlyMap<string, string>>(new Map());
  const failed = useTimed();
  const [retries, setRetries] = useState<ReadonlyMap<string, () => void>>(new Map());
  const { mark, clear } = failed;

  const run = useCallback(
    function run(id: string, kind: string, save: Save) {
      clear(id);
      setBusy((now) => new Map(now).set(id, kind));
      const done = () => setBusy((now) => new Map([...now].filter(([other]) => other !== id)));
      Promise.resolve()
        .then(save)
        .then(done, () => {
          done();
          setRetries((now) => new Map(now).set(id, () => run(id, kind, save)));
          mark(id);
        });
    },
    [clear, mark],
  );

  return { busy, failed: failed.ids, retries, run };
}
