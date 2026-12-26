import { sentence } from './docsShared';
import { useCallback, useEffect, useState } from 'react';
import { StateBar } from './states/StateBar';
import { StIcon } from './states/stIcons';
import './docs.css';

/**
 * "You are offline" bar of the editor (Docs states D 21, 22): grey, the edits are kept in this browser.
 * @param props.onRetry - Retry now (not on a phone, where the bar is a slim overlay): checks the connection.
 * @param props.phone - The phone's short words.
 * @param props.checking - A check is running: the button says so and waits.
 */
export function OfflineBanner({
  onRetry,
  phone,
  checking = false,
}: {
  onRetry: () => void;
  phone?: boolean;
  checking?: boolean;
}) {
  return (
    <StateBar
      tone="grey"
      icon="offline"
      testId="offline-banner"
      title="You are offline"
      text={
        phone
          ? 'Edits are kept here and sync when you are back.'
          : 'Your edits are kept in this browser and sync when the connection returns. Publishing needs a connection.'
      }
      actions={
        phone ? undefined : (
          <button type="button" className="st-btn st-btn-sm" onClick={onRetry} disabled={checking} aria-busy={checking}>
            <StIcon name="retry" size={13} sw={2} />
            {checking ? 'Checking…' : 'Retry now'}
          </button>
        )
      }
    />
  );
}

/**
 * How coming back online ended (Docs states D 25): merging, nothing else changed, a newer text shown (nothing was
 * typed here), joined, or a block to choose.
 */
export type BackOnlineState = 'merging' | 'synced' | 'newer' | 'joined' | 'same';

interface BackOnlineProps {
  state: BackOnlineState;
  /** Who published meanwhile. */
  who?: string;
  /** Blocks they changed (joined) or blocks both changed (same). */
  count?: number;
  /** Joined while publishing, not on reconnecting: the first line names the version instead of "Back online". */
  publish?: boolean;
  version?: number;
  onReview?: () => void;
  onChoose?: () => void;
  onDismiss: () => void;
}

const blocks = (n: number) => `${n} block${n === 1 ? '' : 's'}`;

/**
 * What the banner says after a join.
 * @param who - The other person; null when it was another window of this person.
 * @param count - Blocks they changed: none when they changed the title, or wrote what is already here.
 * @param publish - The join came from pressing Publish.
 * @param version - The version that was joined.
 */
function joinedText(who: string | null, count: number, publish: boolean, version?: number): string {
  const away = publish ? '' : ' while you were away';
  if (count === 0) {
    // no word about the edit being kept: the join takes the newer block order, so a move made here is not
    const kept = 'No block of the page text needed joining.';
    // after Publish the title says who; on coming back online only this line can
    if (publish) return `${kept} Publish again when you are ready.`;
    const news =
      who === null
        ? `v${version ?? ''} was published in another window`
        : `${sentence(who)} published v${version ?? ''}`;
    return `${news}${away}. ${kept}`;
  }
  const what =
    who === null ? `${blocks(count)} changed in another window` : `${sentence(who)} changed ${blocks(count)}`;
  return publish
    ? `${what}. They are joined with your changes; publish again when you are ready.`
    : `${what}${away}. They are joined with your changes.`;
}

/**
 * "Back online" bar (`data-testid="online-banner"`): its four endings, from quiet to needing a choice. "Draft synced"
 * goes by itself after 6 seconds.
 * @param props.state - Which ending.
 * @param props.who - Who published meanwhile.
 * @param props.count - How many blocks.
 * @param props.publish - The page was joined while publishing.
 * @param props.version - The version that was joined.
 * @param props.onReview - Opens "Merged for you".
 * @param props.onChoose - Opens the block-by-block choice.
 * @param props.onDismiss - Closes the bar.
 */
export function BackOnlineBanner({
  state,
  who = 'Someone else',
  count = 0,
  publish,
  version,
  onReview,
  onChoose,
  onDismiss,
}: BackOnlineProps) {
  useEffect(() => {
    if (state !== 'synced') return undefined;
    const t = setTimeout(onDismiss, 6000);
    return () => clearTimeout(t);
  }, [onDismiss, state]);
  // "You" is the one person of this board: the other changes came from another window
  const self = who === 'You';
  if (state === 'merging')
    return (
      <StateBar
        tone="merging"
        icon="online"
        testId="online-banner"
        title="Back online"
        text="Merging your changes with the saved page…"
        actions={<span className="mc-spin" aria-hidden="true" />}
      />
    );
  if (state === 'synced')
    return (
      <StateBar
        tone="green"
        icon="online"
        testId="online-banner"
        title="Back online"
        text="Draft synced. No one else changed this page while you were away."
        onClose={onDismiss}
      />
    );
  if (state === 'newer') {
    const news = self
      ? `v${version ?? ''} was published in another window`
      : `${sentence(who)} published v${version ?? ''}`;
    return (
      <StateBar
        tone="green"
        icon="online"
        testId="online-banner"
        title="Back online"
        text={`${news} while you were away. You are looking at it now.`}
        onClose={onDismiss}
      />
    );
  }
  if (state === 'joined') {
    let title = 'Back online';
    if (publish)
      title = self
        ? `v${version ?? ''} was published in another window`
        : `${sentence(who)} published v${version ?? ''} meanwhile`;
    return (
      <StateBar
        tone="blue"
        icon="merge"
        testId="online-banner"
        title={title}
        text={joinedText(self ? null : who, count, !!publish, version)}
        actions={
          // with no block of theirs changed there is nothing to look through
          onReview &&
          count > 0 && (
            <button type="button" className="st-btn st-btn-sm" onClick={onReview} data-testid="merged-review">
              Review
            </button>
          )
        }
        onClose={onDismiss}
      />
    );
  }
  const where = self ? 'here and in another window' : `and by ${who}`;
  return (
    <StateBar
      tone="amber"
      icon="warn"
      role="alert"
      testId="online-banner"
      title="Back online"
      text={`${blocks(count)} ${count === 1 ? 'was' : 'were'} changed by you ${where}. Publish waits until you choose.`}
      actions={
        onChoose && (
          <button
            type="button"
            className="st-btn st-btn-sm st-btn-primary"
            onClick={onChoose}
            data-testid="conflict-choose"
          >
            Choose
          </button>
        )
      }
    />
  );
}

/** Tracks navigator.onLine; `setOnline` lets callers report a failed request. */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [justBack, setJustBack] = useState(false);
  useEffect(() => {
    const on = () => {
      setOnline(true);
      setJustBack(true);
    };
    const off = () => {
      setOnline(false);
      setJustBack(false);
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  const clearJustBack = useCallback(() => setJustBack(false), []);
  return { online, setOnline, justBack, clearJustBack };
}
