import { useState } from 'react';
import {
  disconnectStreamSubscriber,
  flushCommentStream,
  setCommentStreamMode,
  streamSubscribeSnippet,
  useCommentStream,
  type StreamDeliveryMode,
} from '../../../api/commentStreams';
import { ShellIcon } from './ShellIcon';
import type { Say } from './notify';
import { copyText } from './copyText';
import own from './Comments.module.css';
import styles from './Shell.module.css';

const many = (n: number) => `${n} ${n === 1 ? 'comment' : 'comments'}`;

/** Which AI reads the comments of this canvas: connect one, send what waits, choose when it gets them, disconnect. */
export function AiBox({ canvasId, say }: { canvasId: string; say: Say }) {
  const stream = useCommentStream('canvas', canvasId);
  const [busy, setBusy] = useState<'send' | 'other' | null>(null);
  const [failed, setFailed] = useState<{ words: string; again: () => void } | null>(null);
  const subs = stream.data?.subscribers ?? [];
  const mode: StreamDeliveryMode = stream.data?.mode ?? 'batch';
  const waiting = stream.data?.pendingCount ?? 0;
  const unread = Math.max(0, ...subs.filter((s) => !s.waiting).map((s) => s.queuedCount ?? 0));

  const run = async (kind: 'send' | 'other', words: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    setFailed(null);
    try {
      await fn();
      stream.refresh();
    } catch {
      setFailed({ words, again: () => void run(kind, words, fn) });
    } finally {
      setBusy(null);
    }
  };
  const choose = (next: StreamDeliveryMode) => {
    if (next === mode) return;
    void run('other', 'Could not change how comments are sent.', async () => {
      await setCommentStreamMode('canvas', canvasId, next);
    });
  };
  const send = () =>
    void run('send', 'Could not send comments to AI.', async () => {
      // an AI with no call open reads nothing until it listens again
      const reading = subs.some((s) => s.waiting);
      const out = await flushCommentStream('canvas', canvasId);
      say(reading ? `Sent ${many(out.delivered)} to AI` : `${many(out.delivered)} wait for the AI to listen again`);
    });
  const disconnect = () =>
    void run('other', 'Could not disconnect the AI.', async () => {
      await Promise.all(subs.map((s) => disconnectStreamSubscriber('canvas', canvasId, s.id)));
    });
  const connect = () =>
    void copyText(streamSubscribeSnippet('canvas', canvasId)).then((ok) =>
      say(
        ok
          ? 'Copied. Paste it to your AI so it can watch these comments.'
          : 'Could not copy. Allow this page to use the clipboard.',
      ),
    );

  const working = subs.some((s) => s.status === 'working');
  const doing = working ? 'Working' : unread > 0 && !subs.some((s) => s.waiting) ? 'Not listening' : 'Listening';
  return (
    <div className={own.box} data-testid="comment-stream-pill">
      {subs.length === 0 ? (
        <>
          <p className={own.line}>
            No AI is watching these comments.{waiting > 0 && ` ${many(waiting)} ${waiting === 1 ? 'waits' : 'wait'}.`}
          </p>
          <button
            type="button"
            className={`${styles.btn} ${styles.small}`}
            onClick={connect}
            data-testid="stream-toggle-btn"
          >
            <ShellIcon name="spark" size={14} /> Connect an AI
          </button>
        </>
      ) : (
        <>
          <div className={own.watch} data-testid="stream-toggle-btn">
            <span className={own.dot} />
            <b data-hint={subs.map((s) => s.agentName).join(', ')}>
              {subs.length === 1 ? subs[0].agentName : `${subs.length} AIs`}
            </b>
            <span className={own.kind}>· {doing}</span>
            <button
              type="button"
              className={`${styles.mini} ${own.end}`}
              aria-label="Disconnect the AI"
              data-hint="Disconnect the AI"
              disabled={!!busy}
              onClick={disconnect}
            >
              <ShellIcon name="close" size={12} />
            </button>
          </div>
          {unread > 0 && (
            <p className={own.line} data-testid="stream-unread">
              {many(unread)} not read yet
            </p>
          )}
          <div className={own.seg} role="group" aria-label="When comments go to the AI">
            {(
              [
                ['batch', 'Send together'],
                ['realtime', 'Send at once'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={mode === id ? own.segOn : ''}
                aria-pressed={mode === id}
                disabled={!!busy}
                onClick={() => choose(id)}
                data-testid={`stream-mode-${id}`}
              >
                {label}
              </button>
            ))}
          </div>
          {waiting > 0 && (
            <button
              type="button"
              className={`${styles.btn} ${styles.small} ${styles.primary}`}
              disabled={!!busy}
              onClick={send}
              data-testid="stream-send-btn"
            >
              {busy === 'send' ? 'Sending…' : `Send ${waiting} to AI`}
            </button>
          )}
        </>
      )}
      {failed && (
        <div className={own.problem} role="alert">
          {failed.words}
          <button type="button" className={`${styles.btn} ${styles.small}`} onClick={failed.again}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
