/** "Waiting to start": the work that starts by itself, after the usage limit or after another ticket. */
import { clock, short } from './format';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Empty, Frame, Head } from './Widget';

/** The first two tickets of the queue. */
export function WaitingToStart(props: WidgetProps) {
  const queue = props.snapshot?.queue ?? [];
  const [first] = queue;
  return (
    <Frame
      {...props}
      id="waiting_to_start"
      name="Waiting to start"
      tone="queue"
      what="the queue"
      title={queue.map((q) => `${q.key}, ${q.title}`).join('\n') || undefined}
      empty={!first}
      onOpen={first && opener(props, first.key)}
      openLabel="Open Waiting to start"
    >
      {first ? (
        <>
          <Head right={short(queue.length)}>Waiting to start</Head>
          <span className="wg-rows low">
            {queue.slice(0, 2).map((q) => (
              <span key={q.key} className="wg-queue">
                <em>{q.at ? clock(q.at) : 'next'}</em>
                <span>
                  <span className="wg-b wg-b-one b-15">{q.title}</span>
                  <span className="wg-s wg-one">{q.reason === 'limit' ? 'limit opens' : `after ${q.after}`}</span>
                </span>
              </span>
            ))}
          </span>
        </>
      ) : (
        <Empty title="Waiting to start" words="The queue is empty." />
      )}
    </Frame>
  );
}
