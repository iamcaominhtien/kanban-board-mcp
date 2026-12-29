/** The characters that stand on widgets: who asks on "Your turn", who works on "Ticket", the lead on the road. */
import type { CSSProperties, ReactNode } from 'react';
import type { Question } from '../../types/questions';
import type { HomeRelease, HomeSnapshot, HomeTicket } from '../types';
import { BAR_FROM, stoneAt } from '../widgets/moreArt';
import { Character } from './Character';
import { Fades } from './Fades';
import { hasRun, leadState, releaseAsks, shownState, useCast } from './stage';

/** A team's colour, as far as the answer names it on a card. */
function colorOf(snapshot: HomeSnapshot | null, team: string | undefined): string | null {
  const tickets = snapshot?.columns.flatMap((column) => column.tickets) ?? [];
  return tickets.find((ticket) => ticket.worker?.name === team)?.worker?.color ?? null;
}

interface StandProps {
  className: string;
  style?: CSSProperties;
  off?: boolean;
  /** Opens what the widget under it opens; without it a click goes through to the widget. */
  onOpen?: () => void;
  children: ReactNode;
}

/** A character on a widget covers part of it, so a click on it is the widget's click. No tab stop of its own. */
function Stand({ className, style, off, onOpen, children }: StandProps) {
  if (!onOpen) {
    return (
      <span className={`cast-through ${className}`} style={style}>
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`cast-hit ${className}`}
      style={style}
      disabled={off}
      onClick={onOpen}
    >
      {children}
    </button>
  );
}

type Opens = Pick<StandProps, 'off' | 'onOpen'>;

function asking(question: Question, snapshot: HomeSnapshot | null, opens: Opens) {
  const { asker } = question;
  if (asker.kind === 'board') return null;
  const outside = asker.kind === 'outside';
  return (
    <Stand className="cast-stand cast-asks" {...opens}>
      <Character
        role={outside ? 'guest' : (asker.role ?? 'lead')}
        team={{ name: (outside ? asker.label : asker.team) ?? '', color: colorOf(snapshot, asker.team) }}
        state="ask"
        size={138}
        subject={question.ticketId ? `ticket:${question.ticketId}` : undefined}
        spoken
      />
    </Stand>
  );
}

/** The one who asks, at the upper right of "Your turn" at 2 × 2; `null` for no question. */
export function AsksOnTop({
  question,
  snapshot,
  ...opens
}: Opens & { question: Question | null; snapshot: HomeSnapshot | null }) {
  return <Fades>{question && asking(question, snapshot, opens)}</Fades>;
}

/** The one at work on the ticket of the "Ticket" widget. */
export function AtTicket({ ticket, ...opens }: Opens & { ticket: HomeTicket | null }) {
  const { log, now } = useCast();
  const worker = ticket && hasRun(ticket) ? ticket.worker : null;
  const subject = `ticket:${ticket?.key}`;
  return (
    <Fades>
      {worker && (
        <Stand className="cast-stand cast-at-ticket" {...opens}>
          <Character
            role={worker.role}
            team={{ name: worker.name, color: worker.color }}
            state={shownState(worker.state, log.get(subject), now)}
            size={72}
            subject={subject}
            spoken
          />
        </Stand>
      )}
    </Fades>
  );
}

/** The lead on the stone of the ticket it works on; it walks on when a ticket joins. */
export function LeadOnRoad({ snapshot, release, ...opens }: Opens & { snapshot: HomeSnapshot; release: HomeRelease }) {
  const { movement } = useCast();
  const { stones, total } = release;
  const drawn = total <= BAR_FROM && stones.length > 0 && release.team;
  const atWork = stones.indexOf('at_work');
  const next = atWork < 0 ? stones.findIndex((stone) => stone !== 'in') : atWork;
  const stone = next < 0 ? stones.length - 1 : next;
  const [x, y] = drawn ? stoneAt(stone, total) : [0, 0];
  return (
    <Fades>
      {drawn && (
        <Stand
          className={`cast-lead${movement === 'still' ? '' : ' cast-walks'}`}
          style={{ transform: `translate(${x - 36}px, ${y - 66}px)` }}
          {...opens}
        >
          <Character
            role="lead"
            team={{ name: release.team!, color: release.teamColor }}
            state={leadState(release, releaseAsks(snapshot))}
            size={72}
            subject="road"
            spoken
          />
        </Stand>
      )}
    </Fades>
  );
}
