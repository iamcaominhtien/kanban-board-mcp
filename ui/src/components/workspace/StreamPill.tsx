import { useState } from 'react';
import {
  disconnectStreamSubscriber,
  flushCommentStream,
  setCommentStreamMode,
  streamSubscribeSnippet,
  useCommentStream,
  type StreamDeliveryMode,
  type StreamTargetKind,
} from '../../api/commentStreams';
import { useToast } from '../Toast';
import styles from './StreamPill.module.css';

interface Props {
  targetKind: StreamTargetKind;
  targetId: string;
}

/**
 * Compact inline header controls for Canvas & Docs AI comment streams (no covering popover):
 * - Shows connected AI agents (`● Antigravity · Listening` / `Working`) with one-click disconnect (`×`)
 * - One-click inline `Batch` | `Realtime` mode switch when an AI is watching
 * - One-click `Send N to AI` button in Batch mode when comments are queued
 */
export function StreamPill({ targetKind, targetId }: Props) {
  const toast = useToast();
  const stream = useCommentStream(targetKind, targetId);
  const data = stream.data;
  const [busy, setBusy] = useState(false);

  const subs = data?.subscribers ?? [];
  const mode: StreamDeliveryMode = data?.mode ?? 'batch';
  const pendingCount = data?.pendingCount ?? 0;
  const working = subs.some((s) => s.status === 'working');
  // sent to an AI that has no call open: it reads them when it listens again
  const unread = Math.max(0, ...subs.filter((s) => !s.waiting).map((s) => s.queuedCount ?? 0));

  const changeMode = async (next: StreamDeliveryMode) => {
    if (next === mode || busy) return;
    setBusy(true);
    try {
      await setCommentStreamMode(targetKind, targetId, next);
      stream.refresh();
    } catch {
      toast.error('Could not change stream mode');
    } finally {
      setBusy(false);
    }
  };

  const flush = async () => {
    if (busy || pendingCount === 0) return;
    setBusy(true);
    // an AI with no call open (working, or gone without saying) reads nothing until it listens again
    const reading = subs.some((s) => s.waiting);
    try {
      const res = await flushCommentStream(targetKind, targetId);
      stream.refresh();
      const comments = `${res.delivered} ${res.delivered === 1 ? 'comment' : 'comments'}`;
      if (!reading) {
        toast.success(`Queued ${comments} for the AI`, 'It gets them when it listens again.');
      } else {
        toast.success(
          `Sent ${comments} to AI`,
          res.subscribers > 1 ? `Delivered to ${res.subscribers} watching AIs.` : undefined,
        );
      }
    } catch {
      toast.error('Could not send comments to AI');
    } finally {
      setBusy(false);
    }
  };

  const kickAll = async () => {
    if (busy || subs.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(subs.map((s) => disconnectStreamSubscriber(targetKind, targetId, s.id)));
      stream.refresh();
    } catch {
      toast.error('Could not disconnect AI');
    } finally {
      setBusy(false);
    }
  };

  const copySnippet = () => {
    const cmd = streamSubscribeSnippet(targetKind, targetId);
    void navigator.clipboard?.writeText(cmd).then(() => toast.success('Copied. Paste it into your AI chat.'));
  };

  if (subs.length === 0) {
    return (
      <div className={styles.wrap} data-testid="comment-stream-pill">
        <button
          type="button"
          className={`${styles.pill} ${styles.pillBtn}`}
          onClick={copySnippet}
          data-testid="stream-toggle-btn"
          title="No AI watching yet — click to copy subscribe command"
        >
          <span className={styles.dot} />
          {pendingCount > 0 ? `AI Stream · ${pendingCount} waiting` : 'AI Stream'}
        </button>
      </div>
    );
  }

  // a long name is cut so the header stays on one line; the tooltip has it in full
  const short = (name: string) => (name.length > 28 ? `${name.slice(0, 27).trimEnd()}…` : name);
  // "Listening" would be false beside comments nobody has a call open to read
  const idle = unread > 0 && !subs.some((s) => s.waiting) ? 'Not listening' : 'Listening';
  const label =
    subs.length === 1
      ? `${short(subs[0].agentName)} · ${subs[0].status === 'working' ? 'Working' : idle}`
      : `${subs.length} AIs · ${working ? 'Working' : idle}`;

  return (
    <div className={styles.wrap} data-testid="comment-stream-pill">
      {/* realtime queues too: a comment an AI that stopped listening may still hold */}
      {pendingCount > 0 && (
        <button
          type="button"
          className={styles.sendBtn}
          disabled={busy}
          onClick={() => void flush()}
          data-testid="stream-send-btn"
          title="Send all queued comments to watching AI agents"
        >
          Send {pendingCount} to AI
        </button>
      )}
      {unread > 0 && (
        <span className={styles.pill} title="The AI gets these when it listens again" data-testid="stream-unread">
          {unread} not read yet
        </span>
      )}
      <div className={styles.modeBar} role="group" aria-label="Stream delivery mode">
        <button
          type="button"
          className={`${styles.modeBtn} ${mode === 'batch' ? styles.modeBtnOn : ''}`}
          aria-pressed={mode === 'batch'}
          disabled={busy}
          onClick={() => void changeMode('batch')}
          data-testid="stream-mode-batch"
          title="Queue comments and send in one batch"
        >
          Batch
        </button>
        <button
          type="button"
          className={`${styles.modeBtn} ${mode === 'realtime' ? styles.modeBtnOn : ''}`}
          aria-pressed={mode === 'realtime'}
          disabled={busy}
          onClick={() => void changeMode('realtime')}
          data-testid="stream-mode-realtime"
          title="Push every new comment immediately to watching AI"
        >
          Realtime
        </button>
      </div>
      <span
        className={`${styles.pill} ${styles.pillLive}`}
        data-testid="stream-toggle-btn"
        title={`Watching: ${subs.map((s) => `${s.agentName} (${s.status})`).join(', ')}`}
      >
        <span className={`${styles.dot} ${working ? styles.dotWorking : styles.dotLive}`} />
        {label}
        <button
          type="button"
          className={styles.kickBtn}
          disabled={busy}
          onClick={() => void kickAll()}
          title="Stop listening. The AI listens again when you next ask it to change this."
          aria-label="Disconnect watching AI"
        >
          ×
        </button>
      </span>
    </div>
  );
}
