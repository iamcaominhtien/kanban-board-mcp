/** `index.html?lock=1`: the lock screen. It reads the board of Home's project and takes no input. */
import { useCallback, useEffect, useState } from 'react';
import { useBackendStatus } from '../../hooks/useBackendStatus';
import { CastContext } from '../characters/stage';
import { useNoSplash } from '../desk';
import { useStill } from '../motion';
import type { HomeSnapshot } from '../types';
import { useOlder } from '../useOlder';
import { useHomeSettings } from '../settings';
import { useSnapshot } from '../useSnapshot';
import { useBox } from '../useWindow';
import { keepReading } from './last';
import { LockView } from './LockView';
import { renderLockImage } from './picture';
import { useStage } from './useStage';
import { readLock } from './prefs';
import { newsKey } from './waiting';

const MINUTE = 60_000;

/** The time, read again as each minute begins: no request. */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      setNow(Date.now());
      timer = setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 20);
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, []);
  return now;
}

/** All the project's tickets, however old, asked only when the period shows none. */
function useOlderOfLock(data: HomeSnapshot | null): number | null {
  const project = data?.project?.id ?? null;
  const empty = Boolean(data) && data?.days !== 'all' && data?.columns.every((c) => c.total === 0) === true;
  return useOlder(project, empty, `${project}/${data?.days}`);
}

/** The page at `?lock=1`: the lock screen of this computer, kept up to date, and `window.renderLockImage`. */
export default function LockPage() {
  useNoSplash('Lock screen');
  const [settings, change] = useHomeSettings();
  const { status } = useBackendStatus();
  const { project, days } = settings;
  const gone = useCallback(() => change({ project: null }), [change]);
  // "While you were away" counts from the moment the screen was locked
  const [lockedAt] = useState(() => new Date().toISOString());
  const reading = useSnapshot({ project, days, since: lockedAt }, status === 'ready', gone);
  const { data, state, since } = reading;
  const box = useBox();
  const now = useMinute();
  const movement = useStill(settings.movement);
  const cast = useStage(data, state === 'offline' ? 'still' : movement, reading.answers);

  useEffect(() => {
    // the time of the last good answer, also of one that said nothing changed
    if (data) keepReading(data, since ?? Date.now());
  }, [data, state, since]);
  useEffect(() => {
    Object.assign(window, { renderLockImage });
  }, []);

  // what was to read when the screen was locked is no news
  const [seen, setSeen] = useState<{ project: string | undefined; keys: ReadonlySet<string> } | null>(null);
  if (data && (!seen || seen.project !== data.project?.id)) {
    setSeen({ project: data.project?.id, keys: new Set(data.reviews.map(newsKey)) });
  }
  const older = useOlderOfLock(data);

  const prefs = readLock(settings.lock);
  return (
    <CastContext.Provider value={cast}>
      <LockView
        background={settings.background}
        box={box}
        data={data}
        state={state}
        since={since}
        now={now}
        prefs={prefs}
        seen={seen?.keys}
        older={older}
        backlog={settings.backlog !== false}
        lively={movement === 'full'}
      />
    </CastContext.Provider>
  );
}
