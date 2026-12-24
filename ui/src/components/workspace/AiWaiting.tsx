import type { CommentStreamState } from '../../api/commentStreams';
import styles from './AiWaiting.module.css';

interface Props {
  stream: CommentStreamState | undefined;
  threadId: string;
  testId: string;
}

/** The line under a thread whose comment a connected AI has received and not answered yet. */
export function AiWaiting({ stream, threadId, testId }: Props) {
  const workingOn = (stream?.subscribers ?? []).filter((s) => s.activeThreadIds?.includes(threadId));
  if (workingOn.length === 0) return null;
  return (
    <div className={styles.line} data-testid={testId}>
      <span className={styles.dots} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span>{workingOn.map((s) => s.agentName).join(', ')} received · waiting for reply…</span>
    </div>
  );
}
