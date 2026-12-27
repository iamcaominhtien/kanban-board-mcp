import { useCallback, useEffect, useRef, useState } from 'react';

export const FLASH_MS = 10_000;

/** Ids marked for ten seconds: a row that changed, or whose old result is gone. */
export function useTimed() {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());

  const clear = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setIds((now) => new Set([...now].filter((other) => other !== id)));
  }, []);

  const mark = useCallback(
    (id: string) => {
      window.clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        window.setTimeout(() => clear(id), FLASH_MS),
      );
      setIds((now) => new Set(now).add(id));
    },
    [clear],
  );

  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return { ids, mark, clear };
}
