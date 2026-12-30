/** `index.html?lock=1`: the lock screen. It reads the board of Home's project and takes no input. */
import { useCallback, useEffect, useState } from 'react';
import { useBackendStatus } from '../../hooks/useBackendStatus';
import { CastContext } from '../characters/stage';
import { useNoSplash } from '../desk';
import { useStill } from '../motion';
import { parseSettings, SETTINGS_KEY, useHomeSettings } from '../settings';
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
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

/** Whether the stored settings cannot be read: the choice about titles is then unknown. */
function unreadable(): boolean {
  try {
    const text = window.localStorage.getItem(SETTINGS_KEY);
    return text !== null && !parseSettings(text);
  } catch {
    return true;
  }
}

/** The page at `?lock=1`: the lock screen of this computer, kept up to date, and `window.renderLockImage`. */
export default function LockPage() {
  useNoSplash('Lock screen');
  // asked before the settings are read, which sets an unreadable text aside
  const [unknown] = useState(unreadable);
  const [settings, change] = useHomeSettings();
  const { status } = useBackendStatus();
  const { project, days } = settings;
  const gone = useCallback(() => change({ project: null }), [change]);
  const reading = useSnapshot({ project, days }, status === 'ready', gone);
  const { data, state, since } = reading;
  const box = useBox();
  const now = useMinute();
  const movement = useStill(settings.movement);
  const cast = useStage(data, state === 'offline' ? 'still' : movement, reading.answers);

  useEffect(() => {
    if (data) keepReading(data, Date.now());
  }, [data]);
  useEffect(() => {
    Object.assign(window, { renderLockImage });
  }, []);

  // what was to read when the screen was locked is no news
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null);
  if (data && !seen) setSeen(new Set(data.reviews.map(newsKey)));

  const prefs = readLock(settings.lock);
  return (
    <CastContext.Provider value={cast}>
      <LockView
        box={box}
        data={data}
        state={state}
        since={since}
        now={now}
        prefs={unknown ? { ...prefs, titles: 'hidden' } : prefs}
        seen={seen ?? undefined}
        backlog={settings.backlog !== false}
        lively={movement === 'full'}
      />
    </CastContext.Provider>
  );
}
