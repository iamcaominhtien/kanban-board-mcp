/** One ticket on the board, half or whole (`design/detail/desk.js`, `BoardRules`). */
import { Fragment } from 'react';
import { cardLabel, secondLine, stepLine, type CardView } from './cards';

const STAR = (
  <svg className="tk-star" viewBox="0 0 28 28" aria-hidden="true">
    <circle
      cx="14"
      cy="14"
      r="9"
      fill="none"
      stroke="var(--yellow)"
      strokeWidth="4.2"
      strokeLinecap="round"
      strokeDasharray="3.8 7.5"
    />
    <circle className="art-tw" cx="14" cy="14" r="6" fill="var(--orange)" />
  </svg>
);

/** One dash for each step, the star after the last one done. */
function Steps({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const width = Math.max(12, Math.round((222 - 6 * total) / total));
  return (
    <span className="tk-brush" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => i + 1).map((step) => (
        <Fragment key={step}>
          <i className={`${step <= done ? 'on' : 'off'} ${step % 2 ? 'tilt-a' : 'tilt-b'}`} style={{ width }} />
          {step === done && <span>{STAR}</span>}
        </Fragment>
      ))}
    </span>
  );
}

function Whole({ card, now }: { card: CardView; now: number }) {
  return (
    <>
      <span className="tk-row">
        <b>{card.team}</b>
        <span>{stepLine(card, now)}</span>
      </span>
      <span className="tt">{card.title}</span>
      <span className="tl">{card.line}</span>
      <Steps done={card.done} total={card.total} />
    </>
  );
}

function Half({ card }: { card: CardView }) {
  const second = secondLine(card, false);
  const running = card.tone === 'running' || card.tone === 'own';
  return (
    <>
      <span className="tk-words">
        <span className={second ? 'tt' : 'tt tt-two'}>{card.title}</span>
        {second && <span className="ts">{second}</span>}
      </span>
      {card.who && (
        <span className={`dc dc-${card.who}`} title={card.whoName} aria-hidden="true">
          {card.who === 'CC' ? '>_' : card.who}
        </span>
      )}
      {running && card.total > 0 && (
        <span
          className="tk-progress"
          aria-hidden="true"
          style={{ width: `${Math.round((100 * card.done) / card.total)}%` }}
        />
      )}
    </>
  );
}

export interface CardProps {
  card: CardView;
  whole: boolean;
  x: number;
  y: number;
  now: number;
  /** No connection: the card opens nothing. */
  off: boolean;
  onOpen: (key: string) => void;
}

/** A card at `x`, `y`; a click opens its ticket in the app. */
export function Card({ card, whole, x, y, now, off, onOpen }: CardProps) {
  const tone = card.tone ? ` tk-${card.tone}` : '';
  return (
    <button
      type="button"
      className={`tk${tone}${whole ? ' tk-whole' : ''}`}
      style={{ left: x, top: y }}
      data-key={card.key}
      data-x={x}
      data-y={y}
      data-whole={whole || undefined}
      aria-label={cardLabel(card, whole)}
      disabled={off}
      onClick={() => onOpen(card.key)}
    >
      {whole ? <Whole card={card} now={now} /> : <Half card={card} />}
    </button>
  );
}
