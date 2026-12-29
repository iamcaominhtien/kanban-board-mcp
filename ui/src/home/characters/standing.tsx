/** The characters that stand on widgets: who asks on "Your turn", who works on "Ticket", the lead on the road. */
import type { Question } from '../../types/questions';
import type { HomeRelease, HomeSnapshot, HomeTicket } from '../types';
import { BAR_FROM, stoneAt } from '../widgets/moreArt';
import { Character } from './Character';
import { hasRun, leadState, releaseAsks, shownState, useCast } from './stage';

/** A team's colour, as far as the answer names it on a card. */
function colorOf(snapshot: HomeSnapshot | null, team: string | undefined): string | null {
  const tickets = snapshot?.columns.flatMap((column) => column.tickets) ?? [];
  return tickets.find((ticket) => ticket.worker?.name === team)?.worker?.color ?? null;
}

/** The one who asks, at the upper right of "Your turn" at 2 × 2. */
export function AsksOnTop({ question, snapshot }: { question: Question; snapshot: HomeSnapshot | null }) {
  const { asker } = question;
  if (asker.kind === 'board') return null;
  const outside = asker.kind === 'outside';
  return (
    <Character
      role={outside ? 'guest' : (asker.role ?? 'lead')}
      team={{ name: asker.team ?? '', color: colorOf(snapshot, asker.team) }}
      state="ask"
      size={138}
      subject={question.ticketId ? `ticket:${question.ticketId}` : undefined}
      spoken
      className="cast-stand cast-asks"
    />
  );
}

/** The one at work on the ticket of the "Ticket" widget. */
export function AtTicket({ ticket }: { ticket: HomeTicket }) {
  const { log, now } = useCast();
  const { worker } = ticket;
  if (!worker || !hasRun(ticket)) return null;
  const subject = `ticket:${ticket.key}`;
  return (
    <Character
      role={worker.role}
      team={{ name: worker.name, color: worker.color }}
      state={shownState(worker.state, log.get(subject), now)}
      size={72}
      subject={subject}
      spoken
      className="cast-stand cast-at-ticket"
    />
  );
}

/** The lead on the stone of the ticket it works on; it walks on when a ticket joins. */
export function LeadOnRoad({ snapshot, release }: { snapshot: HomeSnapshot; release: HomeRelease }) {
  const { movement } = useCast();
  const { stones, total } = release;
  if (total > BAR_FROM || !stones.length || !release.team) return null;
  const state = leadState(release, releaseAsks(snapshot));
  const atWork = stones.indexOf('at_work');
  const next = atWork < 0 ? stones.findIndex((stone) => stone !== 'in') : atWork;
  const [x, y] = stoneAt(next < 0 ? stones.length - 1 : next, total);
  return (
    <span
      className={`cast-lead${movement === 'still' ? '' : ' cast-walks'}`}
      style={{ transform: `translate(${x - 36}px, ${y - 66}px)` }}
    >
      <Character
        role="lead"
        team={{ name: release.team, color: release.teamColor }}
        state={state}
        size={72}
        subject="road"
        spoken
      />
    </span>
  );
}
