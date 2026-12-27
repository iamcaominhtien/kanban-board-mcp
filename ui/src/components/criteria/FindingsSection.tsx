import { useEffect, useRef } from 'react';
import type { FindingState, ReviewFinding } from '../../types/ticket';
import styles from './criteria.module.css';
import { Icon } from './Icon';
import { Line, Skeleton, Spinner } from './Lines';
import { useSaves } from './useSaves';
import { actor, when } from './words';

export interface FindingsSectionProps {
  findings: ReviewFinding[];
  onSet: (id: string, state: FindingState) => unknown;
  loading?: boolean;
  loadFailed?: boolean;
  onReload?: () => void;
  /** Findings somebody else changed in the last seconds. */
  changed?: ReadonlySet<string>;
  offlineSince?: string;
  readOnly?: boolean;
}

/** What the reviews of a ticket found. Shown only when there is something to show. */
export function FindingsSection(props: FindingsSectionProps) {
  const { findings, loading, loadFailed, offlineSince, readOnly } = props;
  const saves = useSaves();
  const off = !!offlineSince || !!readOnly;
  if (!loading && !loadFailed && findings.length === 0) return null;
  const closed = findings.filter((f) => f.state !== 'open').length;
  return (
    <section className={styles.scope} aria-label="Findings of the review">
      <div className={styles.head}>
        <h3 className={styles.heading}>Findings of the review</h3>
        {closed > 0 && (
          <span className={styles.muted}>
            {findings.length - closed} open, {closed} closed
          </span>
        )}
      </div>
      {offlineSince && <Line tone="warn">Not connected. This is what the board last said, at {offlineSince}.</Line>}
      {readOnly && !offlineSince && (
        <Line tone="plain" icon="lock">
          You can read this project, not change it.
        </Line>
      )}
      {loading && <Skeleton rows={2} />}
      {loadFailed && (
        <Line tone="bad" onRetry={props.onReload}>
          Couldn't load the findings.
        </Line>
      )}
      <ul className={styles.list}>
        {findings.map((finding) => (
          <Finding
            key={finding.id}
            finding={finding}
            off={off}
            justNow={props.changed?.has(finding.id)}
            saving={saves.busy.has(finding.id)}
            failed={saves.failed.has(finding.id)}
            retry={saves.retries.get(finding.id)}
            onSet={(state) => saves.run(finding.id, state, () => props.onSet(finding.id, state))}
          />
        ))}
      </ul>
    </section>
  );
}

function StateChip({ finding }: { finding: ReviewFinding }) {
  if (finding.state === 'fixed') {
    return (
      <span className={`${styles.chip} ${styles.chip_ok}`}>
        <Icon name="check" />
        Fixed
      </span>
    );
  }
  if (finding.state === 'declined') return <span className={`${styles.chip} ${styles.chip_grey}`}>Declined</span>;
  const tone = finding.mustFix ? styles.chip_bad : styles.chip_plain;
  return <span className={`${styles.chip} ${tone}`}>{finding.mustFix ? 'Must fix' : 'Can wait'}</span>;
}

function Finding({
  finding,
  off,
  justNow,
  saving,
  failed,
  retry,
  onSet,
}: {
  finding: ReviewFinding;
  off: boolean;
  justNow?: boolean;
  saving: boolean;
  failed: boolean;
  retry?: () => void;
  onSet: (state: FindingState) => void;
}) {
  // the buttons give way to "Saving": afterwards the keyboard goes back to the row it was on
  const row = useRef<HTMLLIElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (saving || !pressed.current) return;
    pressed.current = false;
    if (!document.activeElement || document.activeElement === document.body)
      row.current?.querySelector('button')?.focus();
  }, [saving, finding.state]);
  const set = (state: FindingState) => {
    pressed.current = true;
    onSet(state);
  };
  return (
    <li ref={row} className={styles.finding}>
      <div className={`${styles.text} ${styles.grow}`}>
        <span>{finding.text}</span>
        <span className={styles.muted}>
          {actor(finding.by)}, {justNow ? 'just now' : when(finding.at)}
        </span>
        {failed && (
          <Line tone="bad" onRetry={retry}>
            Couldn't save. The finding is still {finding.state}.
          </Line>
        )}
      </div>
      <StateChip finding={finding} />
      <span className={styles.findingActs}>
        {saving && (
          <output className={styles.muted}>
            <Spinner /> Saving
          </output>
        )}
        {!saving && !off && finding.state === 'open' && (
          <>
            <button type="button" className={styles.btn} onClick={() => set('fixed')}>
              Mark as fixed
            </button>
            <button type="button" className={styles.btn} onClick={() => set('declined')}>
              Decline
            </button>
          </>
        )}
        {!saving && !off && finding.state !== 'open' && (
          <button type="button" className={styles.btn} onClick={() => set('open')}>
            Open again
          </button>
        )}
        {!saving && off && finding.state === 'open' && (
          <>
            <button type="button" className={styles.btn} aria-disabled="true">
              Mark as fixed
            </button>
            <button type="button" className={styles.btn} aria-disabled="true">
              Decline
            </button>
          </>
        )}
      </span>
    </li>
  );
}
