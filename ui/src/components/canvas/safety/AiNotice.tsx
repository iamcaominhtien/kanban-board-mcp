import type { CSSProperties } from 'react';
import { CanvasIcon } from '../CanvasIcon';
import styles from './safety.module.css';

/** The notice under a frame that AI changed after a person had saved it. */
export function AiNotice({
  style,
  onSee,
  onDismiss,
}: {
  style: CSSProperties;
  onSee: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      className={`${styles.look} ${styles.aiNotice}`}
      style={style}
      role="group"
      aria-label="AI changed this frame"
      data-ui
      data-testid="canvas-ai-notice"
    >
      <CanvasIcon name="sparkle" size={16} />
      <div>
        AI changed this frame
        <div className={styles.aiNoticeButtons}>
          <button type="button" className={styles.btn} onClick={onSee}>
            See the earlier one
          </button>
          <button type="button" className={styles.btn} onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
