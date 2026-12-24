import { useEffect, useRef, useState } from 'react';
import {
  canvasFailure,
  fetchEarlier,
  type CanvasBoard,
  type EarlierEntry,
  type EarlierList,
} from '../../../api/canvases';
import { AskDialog } from './AskDialog';
import { refusalWords } from './refusalWords';
import { VersionPreview } from './VersionPreview';
import { capital, savedWhen } from './when';
import styles from './safety.module.css';

interface Props {
  canvasId: string;
  board: CanvasBoard;
  me: string;
  /** Brings the earlier version back; rejects with the server's refusal. */
  onBringBack: (entry: EarlierEntry, baseContentRev: number | null) => Promise<void>;
  /** Keep what is there now: the notice goes. */
  onKeep: () => void;
  /** Closed without choosing (Escape, a click outside): the notice stays. */
  onClose: () => void;
  /** The person asked for the whole list. */
  onAll: () => void;
  /** The two versions cannot be read or the earlier one is not listed: show the list, the notice stays. */
  onUnavailable: () => void;
}

const WIDTH = 270;
const HEIGHT = 330;

/** "See what AI changed": the version AI replaced beside what is there now. */
export function AiChanges({ canvasId, board, me, onBringBack, onKeep, onClose, onAll, onUnavailable }: Props) {
  const [list, setList] = useState<EarlierList | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;
  const beforeRev = board.aiChanged?.beforeRev;
  const contentRev = board.content?.rev;
  useEffect(() => {
    let off = false;
    fetchEarlier(canvasId, board.id)
      .then((out) => {
        if (off) return;
        if (out.entries.some((e) => e.rev === beforeRev)) setList(out);
        else unavailable.current();
      })
      .catch(() => !off && unavailable.current());
    return () => {
      off = true;
    };
  }, [canvasId, board.id, beforeRev, contentRev]);

  const before = list?.entries.find((e) => e.rev === beforeRev);
  const now = list?.entries.find((e) => e.kind === 'now');
  const mine = before?.by === me;
  const theirs = before?.by ? `${before.by}'s` : 'the earlier';
  const scale = Math.min(WIDTH / board.w, HEIGHT / board.h);

  const bring = async () => {
    if (!before || !list) return;
    setBusy(true);
    setRefused(null);
    try {
      await onBringBack(before, list.contentRev);
    } catch (e) {
      setRefused(refusalWords(canvasFailure(e)));
      setBusy(false);
    }
  };

  const side = (label: string, who: string, e: EarlierEntry | undefined) => (
    <div className={styles.aiSide}>
      <b>{label}</b>
      <div className={styles.when}>{e ? `${who}, ${savedWhen(e.at)}` : ' '}</div>
      <div className={styles.aiStage}>
        <div className={styles.aiPreview} style={{ width: board.w * scale, height: board.h * scale }}>
          {e && <VersionPreview canvasId={canvasId} board={board} rev={e.rev} entry={e.entry} scale={scale} />}
        </div>
      </div>
    </div>
  );

  return (
    <AskDialog
      testId="canvas-ai-changes"
      title="See what AI changed"
      size="compare"
      onDismiss={onClose}
      choices={[
        { label: 'All earlier versions', tone: 'quiet', run: onAll },
        { label: 'Keep what is here now', run: onKeep },
        {
          label: mine ? 'Bring back my version' : `Bring back ${theirs} version`,
          tone: 'primary',
          focus: true,
          disabled: !before || busy,
          run: () => void bring(),
        },
      ]}
    >
      <div className={styles.aiSides}>
        {side(mine ? 'Your version' : capital(`${theirs} version`), mine ? 'You' : before?.by || 'Someone', before)}
        {side('Now', 'Changed by AI', now)}
      </div>
      <p>
        {mine ? 'Bringing yours back' : 'Bringing it back'} replaces what AI did in this frame only. AI's version stays
        in the list, so you can return to it.
      </p>
      {refused && (
        <div className={styles.refused} role="alert">
          <span>{refused}</span>
        </div>
      )}
    </AskDialog>
  );
}
