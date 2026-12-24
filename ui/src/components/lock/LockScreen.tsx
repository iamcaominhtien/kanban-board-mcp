/**
 * The idle screen over the whole app: the night lake, the time and what the board is up to. It hides the board from
 * a passer-by and nothing more: there is no password.
 */
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NightLake } from '../scene/NightLake';
import { sceneState } from '../scene/sceneState';
import { clockText, dateText } from '../home/HomeView';
import { useHomePrefs } from '../home/homePrefs';
import { useHomeData } from '../home/useHomeData';
import { engageLock } from './keyGate';
import styles from './LockScreen.module.css';

interface Props {
  /** '' when there is no project: the screen then shows the time only. */
  projectId: string;
  projectName: string;
  onUnlock: () => void;
}

/** The lock screen; a key press or a click calls `onUnlock`. */
export function LockScreen({ projectId, projectName, onUnlock }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const unlock = useRef(onUnlock);
  unlock.current = onUnlock;
  const { showTitles } = useHomePrefs();
  const { now, summary, loadFailed, refreshFailed, aiUnknown } = useHomeData(projectId);
  const known = summary && !loadFailed && !refreshFailed ? summary : null;

  useLayoutEffect(() => (ref.current ? engageLock(ref.current, () => unlock.current()) : undefined), []);

  return createPortal(
    <div ref={ref} className={styles.lock} role="dialog" aria-modal="true" aria-label="Lock screen" tabIndex={-1}>
      <NightLake state={sceneState(summary, now)} />
      <div className={styles.content}>
        <h1 className={styles.clock}>{clockText(now)}</h1>
        <p className={styles.date}>
          {dateText(now)}
          {projectName && <> · {projectName}</>}
        </p>
        {known && (
          <p className={styles.counts}>
            {/* without the AI state, "0 waiting" would be a claim nobody checked */}
            {aiUnknown && !known.waiting.length ? '–' : known.waiting.length} waiting on you · {known.inProgress.length}{' '}
            in progress · {known.blocked.length} blocked · {known.doneToday} done today
          </p>
        )}
        {showTitles && known && known.waiting.length > 0 && (
          <ul className={styles.titles}>
            {known.waiting.slice(0, 3).map(({ ticket }) => (
              <li key={ticket.id}>
                <span className={styles.key}>{ticket.id}</span> {ticket.title}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className={styles.hint}>Press any key or click to return</p>
    </div>,
    document.body,
  );
}
