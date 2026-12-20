import { useEffect, useRef, useState } from 'react';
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
 * Compact header pill showing which AI agents are subscribed to comment streams on this Canvas or Doc,
 * with a popover to switch between Batch (default) and Realtime delivery and a one-click "Send to AI" button.
 */
export function StreamPill({ targetKind, targetId }: Props) {
  const toast = useToast();
  const stream = useCommentStream(targetKind, targetId);
  const data = stream.data;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const subs = data?.subscribers ?? [];
  const mode: StreamDeliveryMode = data?.mode ?? 'batch';
  const pendingCount = data?.pendingCount ?? 0;
  const working = subs.some((s) => s.status === 'working');

  const pillLabel =
    subs.length === 0
      ? 'AI Stream'
      : subs.length === 1
        ? `${subs[0].agentName} · ${subs[0].status === 'working' ? 'Working' : 'Listening'}`
        : `${subs.length} AIs watching`;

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

  const flush = async (subscriberId?: string) => {
    if (busy || pendingCount === 0) return;
    setBusy(true);
    try {
      const res = await flushCommentStream(targetKind, targetId, subscriberId);
      stream.refresh();
      toast.success(
        `Sent ${res.delivered} ${res.delivered === 1 ? 'comment' : 'comments'} to AI`,
        res.subscribers > 1 ? `Delivered to ${res.subscribers} watching AIs.` : undefined,
      );
    } catch {
      toast.error('Could not send comments to AI');
    } finally {
      setBusy(false);
    }
  };

  const kick = async (subId: string) => {
    setBusy(true);
    try {
      await disconnectStreamSubscriber(targetKind, targetId, subId);
      stream.refresh();
    } catch {
      toast.error('Could not disconnect subscriber');
    } finally {
      setBusy(false);
    }
  };

  const copySnippet = () => {
    const cmd = streamSubscribeSnippet(targetKind, targetId);
    void navigator.clipboard?.writeText(cmd).then(() => toast.success('Copied stream command'));
  };

  return (
    <div className={styles.wrap} ref={wrapRef} data-testid="comment-stream-pill">
      {mode === 'batch' && subs.length > 0 && pendingCount > 0 && (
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
      <button
        type="button"
        className={`${styles.pill} ${subs.length > 0 ? styles.pillLive : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        data-testid="stream-toggle-btn"
        title={
          subs.length > 0
            ? `${subs.length} AI watching (${mode === 'realtime' ? 'Realtime' : 'Batch'} mode)`
            : 'AI comment stream settings'
        }
      >
        <span className={`${styles.dot} ${working ? styles.dotWorking : subs.length > 0 ? styles.dotLive : ''}`} />
        {pillLabel}
      </button>

      {open && (
        <div className={styles.pop} role="dialog" aria-label="AI comment stream" data-testid="stream-popover">
          <div>
            <div className={styles.secTitle}>Delivery mode</div>
            <div className={styles.modeBar} role="group" aria-label="Stream delivery mode">
              <button
                type="button"
                className={`${styles.modeBtn} ${mode === 'batch' ? styles.modeBtnOn : ''}`}
                aria-pressed={mode === 'batch'}
                disabled={busy}
                onClick={() => void changeMode('batch')}
                data-testid="stream-mode-batch"
              >
                Batch (default)
              </button>
              <button
                type="button"
                className={`${styles.modeBtn} ${mode === 'realtime' ? styles.modeBtnOn : ''}`}
                aria-pressed={mode === 'realtime'}
                disabled={busy}
                onClick={() => void changeMode('realtime')}
                data-testid="stream-mode-realtime"
              >
                Realtime
              </button>
            </div>
            <div className={styles.modeDesc}>
              {mode === 'batch'
                ? 'Comments are queued until you click Send to AI, so you can leave multiple notes first.'
                : 'Each new comment or reply is pushed immediately to watching AIs.'}
            </div>
          </div>

          <div>
            <div className={styles.secTitle}>Watching AIs ({subs.length})</div>
            {subs.length === 0 ? (
              <div className={styles.empty}>
                No AI agent is subscribed to this {targetKind} yet.
                <div>
                  <button type="button" className={styles.copyBtn} onClick={copySnippet}>
                    Copy subscribe command
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.subList}>
                {subs.map((s) => (
                  <div key={s.id} className={styles.subRow} data-testid="stream-subscriber-row">
                    <span className={`${styles.dot} ${s.status === 'working' ? styles.dotWorking : styles.dotLive}`} />
                    <div className={styles.subInfo}>
                      <div className={styles.subName}>{s.agentName}</div>
                      <div className={styles.subMeta}>
                        {s.status === 'working' ? 'Working' : 'Listening'}
                        {s.queuedCount > 0 ? ` · ${s.queuedCount} delivered` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={busy}
                      onClick={() => void kick(s.id)}
                      title="Disconnect this AI"
                    >
                      Disconnect
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {mode === 'batch' && pendingCount > 0 && (
            <div>
              <div className={styles.secTitle}>Queued comments ({pendingCount})</div>
              <div className={styles.pendingList}>
                {(data?.pending ?? []).map((ev) => (
                  <div key={ev.id} className={styles.pendingItem}>
                    <b>{ev.author}:</b> {ev.body}
                  </div>
                ))}
              </div>
              {subs.length > 0 && (
                <button
                  type="button"
                  className={styles.sendBtn}
                  style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                  disabled={busy}
                  onClick={() => void flush()}
                >
                  Send {pendingCount} {pendingCount === 1 ? 'comment' : 'comments'} to AI
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
