import { useEffect, useState } from 'react';
import { ShellIcon } from './ShellIcon';
import styles from './Shell.module.css';

/** When the wait is said in words, and when it adds that it is still trying. */
export const SAY_AFTER_MS = 300;
export const STILL_AFTER_MS = 10_000;

const Bar = ({ w, h = 12 }: { w: number | string; h?: number }) => (
  <span className={styles.skel} style={{ width: w, height: h, display: 'block', maxWidth: '100%' }} />
);

/** What shows before the canvas is there: grey shapes while it loads, or why it could not be opened. */
export function Opening({
  state,
  canClose,
  onRetry,
  onClose,
}: {
  state: 'loading' | 'failed' | 'missing';
  canClose: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    setWaited(0);
    if (state !== 'loading') return;
    const a = window.setTimeout(() => setWaited(1), SAY_AFTER_MS);
    const b = window.setTimeout(() => setWaited(2), STILL_AFTER_MS);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [state]);
  return (
    <>
      <div className={styles.bar}>
        <div className={styles.barIn}>
          {state === 'loading' ? (
            <>
              <Bar w={150} h={16} />
              <Bar w={90} />
            </>
          ) : (
            <b className={styles.name}>Canvas</b>
          )}
          <span className={styles.grow} />
          {state === 'loading' && (
            <button type="button" className={styles.btn} disabled>
              <ShellIcon name="play" size={14} /> <span className={styles.word}>Present</span>
            </button>
          )}
          {canClose && (
            <button type="button" className={styles.btn} onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </div>
      <div className={styles.body}>
        {state === 'loading' && (
          <div className={styles.rail} aria-hidden="true">
            {[1, 2, 3].map((i) => (
              <span key={i} style={{ padding: 10 }}>
                <Bar w={16} h={16} />
              </span>
            ))}
          </div>
        )}
        <div className={`${styles.stage} ${styles.dots}`}>
          {state === 'loading' ? (
            <>
              <div className={styles.sheets} aria-hidden="true">
                {[1, 2].map((i) => (
                  <div key={i} className={styles.sheet}>
                    <Bar w="55%" h={18} />
                    <Bar w="72%" h={34} />
                    <Bar w="72%" h={34} />
                  </div>
                ))}
              </div>
              <div role="status" aria-live="polite">
                {waited > 0 && (
                  <span className={styles.wait}>
                    <span className={styles.spinner} />
                    {waited > 1 ? 'Opening the canvas… Still trying.' : 'Opening the canvas…'}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className={styles.empty} role="alert" data-testid="canvas-not-open">
              <ShellIcon name="warning" size={22} />
              <h3>{state === 'missing' ? 'Canvas not found' : 'Could not load this canvas'}</h3>
              <p>
                {state === 'missing'
                  ? 'It was deleted, or you do not have access.'
                  : 'Check the connection, then try again. Nothing was changed or lost.'}
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                {state === 'failed' && (
                  <button type="button" className={`${styles.btn} ${styles.primary}`} autoFocus onClick={onRetry}>
                    Try again
                  </button>
                )}
                {canClose && state === 'missing' && (
                  <button type="button" className={`${styles.btn} ${styles.primary}`} autoFocus onClick={onClose}>
                    Close
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
