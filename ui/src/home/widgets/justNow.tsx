/** "Just now": the last three things that happened on the board. */
import { clock, weekday } from './format';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Empty, Frame, Head } from './Widget';

/** The time today, else the day: a time alone would read as today's. */
function whenShort(iso: string, now: number): string {
  if (new Date(iso).toDateString() === new Date(now).toDateString()) return clock(iso);
  return weekday(iso).slice(0, 3);
}

/** The words about the period the empty widget names: the one the answer was made for. */
const period = (days: number | 'all' | undefined) => {
  if (days === 'all') return 'Nothing changed yet.';
  return days === 1 ? 'Nothing changed in 1 day.' : `Nothing changed in ${days ?? 7} days.`;
};

/** The last three things that happened. */
export function JustNow(props: WidgetProps) {
  const recent = (props.snapshot?.recent ?? []).slice(0, 3);
  const [first] = recent;
  return (
    <Frame
      {...props}
      id="just_now"
      name="Just now"
      tone="cream"
      what="the latest changes"
      title={recent.map((r) => r.text).join('\n') || undefined}
      empty={!first}
      onOpen={first && opener(props, first.key)}
      openLabel="Open Just now"
    >
      {first ? (
        <>
          <Head>Just now</Head>
          <span className="wg-rows low">
            {recent.map((r) => (
              <span key={`${r.at} ${r.key} ${r.text}`} className="wg-s wg-event">
                <b>{whenShort(r.at, props.now)}</b>
                <span>{r.text}</span>
              </span>
            ))}
          </span>
        </>
      ) : (
        <Empty title="Just now" words={period(props.snapshot?.days)} />
      )}
    </Frame>
  );
}
