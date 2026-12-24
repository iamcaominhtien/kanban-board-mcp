/** Home: what is waiting on you, over the night lake. */
import { NightLake } from '../scene/NightLake';
import { sceneState } from '../scene/sceneState';
import type { SummaryRow } from './boardSummary';
import { useHomeData } from './useHomeData';
import styles from './HomeView.module.css';

/** Rows shown in a group before "+N more". */
export const GROUP_LIMIT = 8;

/** "Good morning" from 5 to 11, "Good afternoon" from 12 to 17, otherwise "Good evening". */
export function greetingAt(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** `14:05`. */
export const clockText = (now: Date) =>
  `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

/** `Thursday, Dec 24`. */
export const dateText = (now: Date) =>
  now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

interface GroupProps {
  title: string;
  rows: SummaryRow[];
  empty?: string;
  onOpenTicket: (ticketId: string) => void;
  onShowBoard: () => void;
}

function Group({ title, rows, empty, onOpenTicket, onShowBoard }: GroupProps) {
  if (!rows.length && !empty) return null;
  const hidden = rows.length - GROUP_LIMIT;
  return (
    <section className={styles.card} aria-label={title}>
      <h2 className={styles.cardTitle}>
        {title}
        {rows.length > 0 && <span className={styles.count}>{rows.length}</span>}
      </h2>
      {rows.length === 0 && <p className={styles.empty}>{empty}</p>}
      <ul className={styles.rows}>
        {rows.slice(0, GROUP_LIMIT).map(({ ticket, reason }) => (
          <li key={ticket.id}>
            <button type="button" className={styles.row} onClick={() => onOpenTicket(ticket.id)} title={ticket.title}>
              <span className={styles.key}>{ticket.id}</span>
              <span className={styles.title}>{ticket.title}</span>
              {reason && <span className={styles.reason}>{reason}</span>}
            </button>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" className={styles.more} onClick={onShowBoard}>
          +{hidden} more
        </button>
      )}
    </section>
  );
}

function Notice({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <section className={styles.notice}>
      <span role="status">{text}</span>
      <button type="button" className={styles.more} onClick={onRetry}>
        Retry
      </button>
    </section>
  );
}

interface Props {
  projectId: string;
  projectName: string;
  /** The project list itself could not be loaded. */
  projectsFailed?: boolean;
  onRetryProjects?: () => void;
  onOpenTicket: (ticketId: string) => void;
  onShowBoard: () => void;
  /** Covered by the lock screen: the picture need not move. */
  paused?: boolean;
}

/** The Home screen of one project. */
export function HomeView({
  projectId,
  projectName,
  projectsFailed,
  onRetryProjects,
  onOpenTicket,
  onShowBoard,
  paused,
}: Props) {
  const data = useHomeData(projectId);
  const { now, summary } = data;
  const failed = data.loadFailed || projectsFailed;
  const scene = sceneState(summary, now);
  const groupProps = { onOpenTicket, onShowBoard };

  return (
    <div className={styles.home} data-testid="home-view">
      <NightLake state={scene} paused={paused} />
      <div className={styles.scroll}>
        <header className={styles.header}>
          <p className={styles.greeting}>{greetingAt(now.getHours())}</p>
          <h1 className={styles.clock}>{clockText(now)}</h1>
          <p className={styles.date}>
            {dateText(now)}
            {projectName && <> · {projectName}</>}
          </p>
        </header>

        <div className={styles.groups}>
          {failed ? (
            <section className={styles.card}>
              <p className={styles.empty} role="alert">
                Couldn&apos;t load your tickets
              </p>
              <button
                type="button"
                className={styles.more}
                onClick={projectsFailed ? onRetryProjects : data.retryTickets}
              >
                Retry
              </button>
            </section>
          ) : !summary ? (
            <section className={styles.card}>
              <p className={styles.empty} role="status">
                Loading your board…
              </p>
            </section>
          ) : (
            <>
              {data.refreshFailed && <Notice text="Could not refresh" onRetry={data.retryTickets} />}
              {data.aiFailed && <Notice text="AI status unavailable" onRetry={data.retryAi} />}
              <Group
                title="Waiting on you"
                rows={summary.waiting}
                empty={data.aiUnknown ? undefined : 'Nothing is waiting on you.'}
                {...groupProps}
              />
              <Group title="In progress" rows={summary.inProgress} {...groupProps} />
              <Group title="Blocked" rows={summary.blocked} {...groupProps} />
            </>
          )}
        </div>

        {summary && !failed && (
          <p className={styles.legend}>
            <span>Lanterns: done today ({summary.doneToday})</span> ·{' '}
            <span>Fireflies: AI working ({data.aiUnknown ? '–' : summary.aiWorking})</span> ·{' '}
            <span>Lit windows: in review ({summary.inReview})</span>
          </p>
        )}
      </div>
    </div>
  );
}
