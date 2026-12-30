/** One ticket on the board, half or whole (`design/detail/desk.js`, `BoardRules`). */
import { Fragment } from 'react';
import type { CardCall } from './call/useCall';
import { Tile } from './Tile';
import { nameOf } from './characters/cast';
import { Character } from './characters/Character';
import { useCast } from './characters/stage';
import { useDrawings } from './paint/drawings';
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

/** One dash for each step, the painting's small mark after the last one done. */
function Steps({ done, total }: { done: number; total: number }) {
  const drawings = useDrawings();
  if (!total) return null;
  const mark = drawings ? (
    <svg className="tk-star" viewBox="0 0 28 28" aria-hidden="true">
      {drawings.small(14, 14, 12)}
    </svg>
  ) : (
    STAR
  );
  const width = Math.max(12, Math.round((222 - 6 * total) / total));
  return (
    <span className="tk-brush" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => i + 1).map((step) => (
        <Fragment key={step}>
          <i className={`${step <= done ? 'on' : 'off'} ${step % 2 ? 'tilt-a' : 'tilt-b'}`} style={{ width }} />
          {step === done && <span>{mark}</span>}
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
        {/* beside a character the design has the team's name alone */}
        {!card.cast && <span>{stepLine(card, now)}</span>}
      </span>
      <span className="tt">{card.title}</span>
      <span className="tl">{card.line}</span>
      {/* beside a character the design draws no bar of steps */}
      {!card.cast && <Steps done={card.done} total={card.total} />}
    </>
  );
}

function Half({ card, locked }: { card: CardView; locked: boolean }) {
  let second = secondLine(card, false);
  // a face says who runs; what is asked of the person stays
  if (card.cast && !card.told && (card.tone === 'running' || card.tone === 'own')) second = '';
  const running = card.tone === 'running' || card.tone === 'own';
  return (
    <>
      <span className="tk-words">
        <span className={second ? 'tt' : 'tt tt-two'}>{card.halfTitle ?? card.title}</span>
        {second && <span className="ts">{second}</span>}
      </span>
      {card.tick && (
        <svg className="lock-tick" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="11" />
          <path d="M7 12.5l3.4 3.4L17 9" />
        </svg>
      )}
      {card.who && !card.cast && !card.tick && (
        <span className={`dc dc-${card.who}`} title={locked ? undefined : card.whoName} aria-hidden="true">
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
  /** No room on the right: the words on pointing open to the left. */
  tipLeft?: boolean;
  /** The lock screen: the card is a picture, nothing opens and nothing is said on pointing. */
  locked?: boolean;
}

/**
 * Who the card shows, and in which state. One who asks keeps its place on the card, though its AI has said nothing for
 * a while; what a call makes of it is said by the name as by the picture.
 */
function shownOn(card: CardView, call: CardCall | undefined) {
  const asker = call?.state && call.person ? call.person : null;
  const cast = card.cast ?? (asker && { role: asker.role, color: asker.team.color, state: 'rest' as const });
  const team = card.team || (asker?.team.name ?? '');
  const state = call?.state ?? cast?.state ?? 'rest';
  return { cast, team, state, card: cast === card.cast ? card : { ...card, cast, team } };
}

/** The classes of a card that say what stands on it. */
function shapeOf(whole: boolean, cast: boolean, tipLeft: boolean, tagged: boolean): string {
  let shape = whole ? ' tk-whole' : '';
  if (cast) shape += whole ? ' tk-cast' : ' tk-face';
  if (cast && tipLeft) shape += ' tip-left';
  return tagged ? `${shape} tk-called` : shape;
}

/** A card at `x`, `y`; a click opens its ticket in the app. */
export function Card({ card, whole, x, y, now, off, onOpen, tipLeft = false, locked = false }: CardProps) {
  const tone = card.tone ? ` tk-${card.tone}` : '';
  const { calls } = useCast();
  // the lock screen calls nobody, also where it is drawn inside Home, as its preview in Settings is
  const call = locked ? undefined : calls?.get(card.key);
  const { cast, team, state, card: shown } = shownOn(card, call);
  const who = cast ? nameOf(cast.role, team, state) : undefined;
  const label = cardLabel(card, whole);
  // the card's own words name the team: it is said once
  const said = cast && nameOf(cast.role, label.includes(team) ? '' : team, state);
  const shape = shapeOf(whole, Boolean(cast), tipLeft, Boolean(call?.tag));
  const spoken = said ? `${label}. ${said}` : label;
  return (
    <Tile
      locked={locked}
      className={`tk${tone}${shape}`}
      style={{ left: x, top: y }}
      data-key={card.key}
      data-x={x}
      data-y={y}
      data-whole={whole || undefined}
      aria-label={call?.tag ? `${spoken}. ${call.tag}` : spoken}
      disabled={off}
      onClick={() => onOpen(card.key)}
    >
      {whole ? <Whole card={shown} now={now} /> : <Half card={shown} locked={locked} />}
      {cast && (
        <Character
          role={cast.role}
          team={{ name: team, color: cast.color }}
          state={state}
          size={whole ? 118 : 48}
          subject={`ticket:${card.key}`}
          once={call?.once}
        />
      )}
      {call?.tag && (
        <span className="call-card-tag" aria-hidden="true">
          {call.tag}
        </span>
      )}
      {who && !locked && (
        <span className="cast-tip" aria-hidden="true">
          {who}
        </span>
      )}
    </Tile>
  );
}
