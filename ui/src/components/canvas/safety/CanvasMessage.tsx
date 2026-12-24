import { useEffect, useState } from 'react';
import styles from './safety.module.css';

/** How long a message stays; it stays while pointed at or focused. */
export const MESSAGE_STAYS_MS = 6000;

export interface Message {
  /** Changes for every new message, so the clock starts again. */
  key: number;
  text: string;
  action?: { label: string; run: () => void };
  /** It stays until it is answered: it tells about something that was not done. */
  stay?: boolean;
}

/** The dark line above the tool bar that says what just happened, with its way back. */
export function CanvasMessage({
  message,
  onGone,
  aside = 0,
}: {
  message: Message;
  onGone: () => void;
  /** The width a panel on the right covers: the line stands beside it, not over it. */
  aside?: number;
}) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || message.stay) return;
    const t = window.setTimeout(onGone, MESSAGE_STAYS_MS);
    return () => window.clearTimeout(t);
  }, [held, message.key, message.stay, onGone]);
  return (
    <div
      className={`${styles.look} ${styles.toast}`}
      role="status"
      data-ui
      data-message
      data-testid="canvas-message"
      style={aside ? { left: `calc(50% - ${aside / 2}px)`, maxWidth: `calc(100% - ${aside + 32}px)` } : undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{message.text}</span>
      {message.action && (
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            message.action?.run();
          }}
        >
          {message.action.label}
        </button>
      )}
      {message.stay && message.action?.label !== 'OK' && (
        <button type="button" className={styles.btn} onClick={onGone} data-testid="canvas-message-close">
          Close
        </button>
      )}
    </div>
  );
}
