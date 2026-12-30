/** "At work": how many tickets an AI is at, and at 2 × 2 the first three of them. */
import { Drawn } from '../paint/drawings';
import { atWork } from './cardsOf';
import { short } from './format';
import { RINGS_WORK, WAVES_WORK } from './moreArt';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Art, Empty, Frame, Head } from './Widget';

const waitingFor = (count: number) => (count === 1 ? '1 waits for you' : `${short(count)} wait for you`);

/** The tickets an AI is at. */
export function AtWork(props: WidgetProps) {
  const busy = atWork(props.snapshot);
  const waits = busy.filter(({ ticket }) => ticket.why === 'waits').length;
  const [first] = busy;
  const wide = props.size === '2x1';
  let body = <Empty title="At work" words="Nobody is working right now." />;
  if (first && wide) {
    body = (
      <>
        <Art size="2x1">
          <Drawn own={RINGS_WORK} paint={(d) => d.big(236, 64, 63, 'work')} />
        </Art>
        <span className="wg-n n-74">{short(busy.length)}</span>
        <span>
          <span className="wg-b b-18">at work</span>
          {waits > 0 && <span className="wg-s">{waitingFor(waits)}</span>}
        </span>
      </>
    );
  } else if (first) {
    body = (
      <>
        <Art size="2x2">{WAVES_WORK}</Art>
        <Head right={short(busy.length)}>At work</Head>
        <span className="wg-runs">
          {busy.slice(0, 3).map(({ card }, i) => (
            <span key={card.key} className="wg-run">
              <em className={`t-run-${i}`}>{card.total ? `${card.done}/${card.total}` : '–'}</em>
              <span>
                <span className="wg-b b-16">{card.title}</span>
                <span className="wg-s wg-one">{card.whoName}</span>
              </span>
            </span>
          ))}
        </span>
      </>
    );
  }
  return (
    <Frame
      {...props}
      id="at_work"
      name="At work"
      tone="blue"
      what="the runs"
      title={busy.map(({ card }) => `${card.key}, ${card.title}`).join('\n') || undefined}
      empty={!first}
      onOpen={first && opener(props, first.card.key)}
      openLabel="Open At work"
    >
      {body}
    </Frame>
  );
}
