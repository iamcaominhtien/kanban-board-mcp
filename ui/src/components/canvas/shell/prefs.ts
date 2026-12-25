import { useCallback, useState } from 'react';

/**
 * A choice about the editor's panels, remembered on this computer.
 * @param name - What is remembered.
 * @param first - What it is until somebody chooses.
 */
export function useRemembered<T extends string>(name: string, first: T): [T, (next: T) => void] {
  const key = `kanban-canvas-${name}`;
  const [value, setValue] = useState<T>(() => {
    try {
      return (localStorage.getItem(key) as T | null) ?? first;
    } catch {
      return first;
    }
  });
  const set = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        /* it lasts until the canvas is closed */
      }
    },
    [key],
  );
  return [value, set];
}
