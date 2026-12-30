/** "Can you trust this log?": the check, and the first wrong place it found (design/detail/log.md, `log.check.*`). */
import { useEffect, useRef, useState } from 'react';
import type { Broken, LogCare } from '../../api/aiLog';
import { FocusButton } from './FocusButton';
import { brokenWords, checkWords, count, shownFacts } from './logCareWords';
import { Facts } from './LogEntryCard';
import { clockTime } from './logParts';
import { useBroughtIntoList } from './useBroughtIntoList';

interface MarkProps {
  state: 'done' | 'work' | 'off' | 'bad';
}

const MARKS = { done: '✓', off: '−', bad: '✕', work: '' };

function Mark({ state }: Readonly<MarkProps>) {
  return (
    <span className={`lg-tick is-${state}`} aria-hidden="true">
      {MARKS[state]}
    </span>
  );
}

interface Props {
  care: LogCare;
  /** The log of this project has no entry. */
  empty: boolean;
  offline: boolean;
  /** The wrong entry, or its gap, is open in the list. */
  shown: boolean;
  onShow: (broken: Broken) => void;
  onCheck: () => Promise<unknown>;
}

/** Why the button of the check does nothing, or nothing. */
export function checkOff({ care, empty, offline }: Pick<Props, 'care' | 'empty' | 'offline'>): string {
  if (offline) return 'Not connected';
  if (!care.canChange) return 'Only an admin of this project can start a check';
  return !care.checkedAt && empty ? 'There are no entries yet' : '';
}

/** A check the person starts: busy until the board answers, and whether the request was lost on the way. */
export function useCheckRequest(care: LogCare, onCheck: () => Promise<unknown>) {
  const [asking, setAsking] = useState(false);
  const [lost, setLost] = useState(false);
  const busy = asking || care.state === 'running';
  const run = async () => {
    setAsking(true);
    setLost(false);
    try {
      await onCheck();
    } catch {
      setLost(true);
    }
    setAsking(false);
  };
  return { busy, run, unfinished: !busy && (lost || !!care.failedAt) };
}

export const UNFINISHED = "Couldn't finish the check. What you see is the one before.";

/** Where the focus goes when a check ends or what it showed is closed. */
function useCheckFocus(care: LogCare, busy: boolean, broken: boolean, shown: boolean) {
  // of a check the person started from here: when the one before it ran; its result takes the focus
  const before = useRef<{ checkedAt: string | null; failedAt: string | null } | null>(null);
  const again = useRef<HTMLButtonElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  const wasShown = useRef(shown);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!before.current) return;
    if (busy) {
      // the red card gave way to the running one, and its button went with it
      if (document.activeElement === document.body) again.current?.focus();
      return;
    }
    const ended = care.checkedAt !== before.current.checkedAt;
    if (!ended && care.failedAt === before.current.failedAt) return;
    before.current = null;
    if (ended && broken) (show.current ?? heading.current)?.focus();
  }, [busy, broken, care.checkedAt, care.failedAt]);
  // what was shown is closed again: back to the button that showed it
  useEffect(() => {
    if (wasShown.current && !shown) show.current?.focus();
    wasShown.current = shown;
  }, [shown]);
  const started = () => {
    before.current = { checkedAt: care.checkedAt, failedAt: care.failedAt };
  };
  return { again, show, heading, started };
}

/** The check's part of the right column, red when an entry is wrong. */
export function LogCheck(props: Readonly<Props>) {
  const { care, empty, shown, onShow, onCheck } = props;
  const request = useCheckRequest(care, onCheck);
  const { busy } = request;
  const broken = care.state === 'broken' ? care.broken : null;
  const { again, show, heading, started } = useCheckFocus(care, busy, !!broken, shown);
  const off = checkOff(props);
  const check = () => {
    if (off || busy) return;
    started();
    void request.run();
  };
  const button = (
    <button
      type="button"
      ref={again}
      className="lg-btn"
      aria-disabled={!!off || busy}
      aria-busy={busy}
      title={off || undefined}
      onClick={check}
    >
      {busy ? (
        <>
          <span className="lg-spin" aria-hidden="true" />
          Checking the log
        </>
      ) : (
        'Check the log now'
      )}
    </button>
  );
  const unfinished = request.unfinished ? (
    <p className="lg-small lg-strong" role="alert">
      {UNFINISHED}
    </p>
  ) : null;
  if (broken && !busy) {
    const words = brokenWords(broken);
    const shows = broken.fault !== 'end' && broken.open;
    return (
      <section className="lg-care-card is-bad" data-testid="log-broken">
        <div className="lg-say">
          <Mark state="bad" />
          <div>
            <h2 className="lg-h2" ref={heading} tabIndex={-1}>
              {words.title}
            </h2>
            <p>{words.body}</p>
          </div>
        </div>
        {unfinished}
        {care.canChange ? null : <p className="lg-small">Only an admin of this project can start a check.</p>}
        <div className="lg-row">
          {shows && !shown ? (
            <button type="button" className="lg-btn lg-primary" ref={show} onClick={() => onShow(broken)}>
              Show it
            </button>
          ) : null}
          {button}
        </div>
      </section>
    );
  }
  const words = checkWords(busy ? { ...care, state: 'running' } : care, empty);
  return (
    <section className="lg-care" data-testid="log-check">
      <h2 className="lg-h2">Can you trust this log?</h2>
      <div className="lg-say">
        <Mark state={words.mark} />
        <div>
          <p className="lg-strong">{words.title}</p>
          <p>{words.next ? `${words.body} ${words.next}` : words.body}</p>
        </div>
      </div>
      {unfinished}
      {care.canChange ? null : <p className="lg-small">Only an admin of this project can start a check.</p>}
      <div className="lg-row">{button}</div>
    </section>
  );
}

/** The place of an entry that is not there, open between the two beside it. */
export function LogGap({ broken, onClose }: Readonly<{ broken: Broken; onClose: () => void }>) {
  const title = `Entry ${count(broken.seq)} is missing here`;
  const between = [broken.at, broken.until].flatMap((at) => (at ? [clockTime(at)] : []));
  const ref = useRef<HTMLElement>(null);
  useBroughtIntoList(ref);
  return (
    <section className="lg-card" aria-label={title} data-testid="log-gap" ref={ref}>
      <div className="lg-card-head">
        <span className="lg-time">{between.join(' to ')}</span>
        <Mark state="bad" />
        <h3 className="lg-h3">{title}</h3>
        <FocusButton className="lg-btn" onClick={onClose}>
          Close
        </FocusButton>
      </div>
      <Facts list={shownFacts(broken)} />
    </section>
  );
}
