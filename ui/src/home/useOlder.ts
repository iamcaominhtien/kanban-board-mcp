/** How many tickets a project has in all, however old: what tells an empty project from a quiet period. */
import { useEffect, useState } from 'react';
import { client } from '../api/client';
import type { HomeSnapshot } from './types';

/** How many tickets the project has in all, asked only when the period shows none. */
export function useOlder(project: string | null, empty: boolean, answer: string): number | null {
  const [older, setOlder] = useState<number | null>(null);
  useEffect(() => {
    setOlder(null);
    if (!project || !empty) return undefined;
    let live = true;
    client
      .get<HomeSnapshot>('/api/home', { params: { project, days: 'all' } })
      .then((r) => live && setOlder(r.data.columns.reduce((sum, c) => sum + c.total, 0)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [project, empty, answer]);
  return older;
}
