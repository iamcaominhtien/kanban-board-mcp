/** "While you were away": what changed since the person was last here. */
import { useRef } from 'react';
import { short } from './format';
import type { WidgetProps } from './types';
import { Empty, Frame, Head } from './Widget';

/** "2 h 10 min", "12 d 4 h": how long somebody was gone. */
export function gone(since: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

function Stat({ value, word, tone }: { value: number; word: string; tone: string }) {
  return (
    <span className="wg-stat">
      <span className={`wg-n n-50 ${tone}`}>{short(value)}</span>
      <span className="wg-s">{word}</span>
    </span>
  );
}

/** How much moved, was asked and failed while the person was away. */
export function Away(props: WidgetProps) {
  const away = props.snapshot?.away;
  const some = Boolean(away && away.moved + away.questions + away.failedRuns > 0);
  const project = props.snapshot?.project;
  // without a connection the old counts stay after the five minutes: their length must not go on growing
  const back = useRef(props.backAt);
  if (props.backAt) back.current = props.backAt;
  return (
    <Frame
      {...props}
      id="away"
      name="While you were away"
      tone="cream"
      what="what happened"
      empty={!some}
      onOpen={some && project ? () => props.ask({ command: 'open-board', project: project.id }) : undefined}
      openLabel="Open While you were away"
    >
      {away && some ? (
        <>
          <Head right={gone(away.since, back.current ?? props.now)}>While you were away</Head>
          <span className="wg-stats">
            <Stat value={away.moved} word="moved" tone="t-blue" />
            <Stat value={away.questions} word={away.questions === 1 ? 'question' : 'questions'} tone="t-ochre" />
            <Stat value={away.failedRuns} word={away.failedRuns === 1 ? 'failed run' : 'failed runs'} tone="t-red" />
          </span>
        </>
      ) : (
        <Empty title="While you were away" words="Nothing changed while you were away." />
      )}
    </Frame>
  );
}
