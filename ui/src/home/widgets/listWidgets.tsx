/** The widgets that show what others have: "Waiting on someone" and "Checks". */
import { useDrawings } from '../paint/drawings';
import { age, short } from './format';
import { opener } from './open';
import { houses, type PullState } from './shelfArt';
import type { WidgetProps } from './types';
import { Art, Frame, Head } from './Widget';

/** Who the person waits for: the two longest waits, and how many there are. A click opens the longest. */
export function WaitingOn(props: WidgetProps) {
  const list = props.snapshot?.waitingOn ?? [];
  const first = list[0];
  return (
    <Frame
      {...props}
      id="waiting_on"
      name="Waiting on someone"
      tone="sky"
      what="who you wait for"
      title={
        list
          .slice(0, 2)
          .map((w) => `${w.title}, ${w.person}`)
          .join('\n') || undefined
      }
      empty={!first}
      onOpen={first && opener(props, first.key)}
      openLabel="Open Waiting on someone"
    >
      {first ? (
        <>
          <Head right={short(props.snapshot?.waitingOnTotal ?? list.length)}>Waiting on someone</Head>
          <span className="wg-rows low">
            {list.slice(0, 2).map((w) => (
              <span key={w.key} className="wg-row">
                <span className="wg-two">
                  <b>{w.title}</b>
                  <span>{w.person}</span>
                </span>
                <em>{age(w.since, props.now)}</em>
              </span>
            ))}
          </span>
        </>
      ) : (
        <>
          <Head>Waiting on someone</Head>
          <span className="wg-grow" />
          <span className="wg-s">Nobody waits for you.</span>
        </>
      )}
    </Frame>
  );
}

const WORDS: Record<PullState, string> = { failed: 'failed', running: 'runs', passed: 'passed' };
/** The failed ones are seen first: there is room for three. */
const RANK: Record<PullState, number> = { failed: 0, running: 1, passed: 2 };

/** The pull requests the board watches and what CI says of each. A click opens the ticket of the first that failed. */
export function Checks(props: WidgetProps) {
  const drawings = useDrawings();
  const pulls = [...(props.snapshot?.pulls ?? [])].sort((a, b) => RANK[a.state] - RANK[b.state]);
  const first = pulls[0];
  const hidden = pulls.length - 3;
  return (
    <Frame
      {...props}
      id="checks"
      name="Checks"
      tone="navy"
      what="the checks"
      empty={!first}
      onOpen={first && opener(props, first.key)}
      openLabel="Open Checks"
    >
      {first ? (
        <>
          <Art size="2x1">
            {houses(
              pulls.map((p) => p.state),
              drawings,
            )}
          </Art>
          <Head right={hidden > 0 ? `${short(hidden)} more` : 'PR and CI'}>Checks</Head>
          <span className="wg-pulls">
            {pulls.slice(0, 3).map((p) => (
              <span key={`${p.key} ${p.number}`} className="wg-s">
                <b>{p.number}</b> {WORDS[p.state]}
              </span>
            ))}
          </span>
        </>
      ) : (
        <>
          <Head>Checks</Head>
          <span className="wg-grow" />
          <span className="wg-s">This project has no checks.</span>
        </>
      )}
    </Frame>
  );
}
