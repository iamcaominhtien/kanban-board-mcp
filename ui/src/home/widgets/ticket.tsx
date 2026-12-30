/**
 * "Ticket": one ticket an AI is at, with its steps as a brush stroke. It shows the ticket it was asked for; without one
 * it takes the first of In progress, then of Review, that a team or an outside AI has to do with.
 */
import { useDrawings } from '../paint/drawings';
import { stepLine } from '../cards';
import { AtTicket } from '../characters/standing';
import { listed, type Listed } from './cardsOf';
import { brush, type Stroke } from './moreArt';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Art, Empty, Frame, Head, type Tone } from './Widget';

const TONES: Record<Stroke, Tone> = {
  working: 'work',
  waits: 'orange',
  own: 'own',
  quiet: 'sky',
  failed: 'failed',
  finished: 'green',
};

/** Which of the six ways the ticket stands. */
export function strokeOf({ ticket }: Listed): Stroke {
  if (ticket.why === 'waits' || ticket.worker?.state === 'ask') return 'waits';
  if (ticket.why === 'failed' || ticket.worker?.state === 'stuck') return 'failed';
  if (ticket.why === 'quiet') return 'quiet';
  if (ticket.worker?.state === 'done') return 'finished';
  return ticket.worker?.kind === 'outside' ? 'own' : 'working';
}

const NAMES: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  'in-progress': 'In progress',
  review: 'In Review',
  testing: 'In Testing',
  done: 'Done',
};

/** The ticket asked for, wherever it stands on the board; else the first an AI is at. */
function chosen(props: WidgetProps): Listed | undefined {
  // '' is a place of a layout that has no ticket left to show
  if (props.ticket === undefined)
    return listed(props.snapshot, 'in-progress', 'review').find(({ ticket }) => ticket.worker);
  const all = listed(props.snapshot, 'in-progress', 'review', 'testing', 'todo', 'done', 'backlog');
  return all.find(({ ticket }) => ticket.key === props.ticket);
}

/** Why the widget shows no ticket; `''` is a place of a layout with none left to show. */
function emptyWords(ticket: string | undefined): string {
  if (ticket) return `${ticket} is not on the board here.`;
  return ticket === '' ? 'No ticket in progress.' : 'No ticket is chosen.';
}

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** The line under the title: what the team does now, or what stopped it. */
function lineOf({ ticket }: Listed, stroke: Stroke): string {
  const note = ticket.note ?? '';
  // one that was asked for and nobody is at
  if (!ticket.worker && stroke === 'working') return note || (NAMES[ticket.status] ?? '');
  switch (stroke) {
    case 'waits':
      return 'Waits for your answer';
    case 'finished':
      return ticket.status === 'review' ? 'Finished, now in Review' : 'Finished';
    case 'quiet':
      return note || 'No step for a while';
    case 'failed':
      return note || 'The run failed';
    case 'own':
      return note ? `Your Claude Code is ${lower(note)}` : 'Your Claude Code is at work';
    default:
      return note || 'At work';
  }
}

/** One ticket an AI is at, with how far it is. */
export function Ticket(props: WidgetProps) {
  const drawings = useDrawings();
  const found = chosen(props);
  const stroke = found ? strokeOf(found) : 'working';
  let part = 0;
  if (found) part = stroke === 'finished' ? 1 : found.card.done / (found.card.total || 1);
  return (
    <>
      <Frame
        {...props}
        id="ticket"
        name="Ticket"
        tone={found ? TONES[stroke] : 'work'}
        what="this ticket"
        face={`${found?.card.key}/${stroke}`}
        title={found?.card.title}
        empty={!found}
        onOpen={found && opener(props, found.card.key)}
        openLabel="Open Ticket"
      >
        {found ? (
          <>
            <Art size="2x1">{brush(part, stroke, drawings)}</Art>
            <Head right={stepLine(found.card, props.now) || undefined}>{found.card.whoName}</Head>
            <span className="wg-b wg-b-one b-18 up-6">{found.card.title}</span>
            <span
              className={`wg-s wg-one${stroke === 'waits' ? ' t-brown' : ''}${stroke === 'failed' ? ' t-red' : ''}`}
            >
              {lineOf(found, stroke)}
            </span>
          </>
        ) : (
          <Empty title="Ticket" words={emptyWords(props.ticket)} />
        )}
      </Frame>
      <AtTicket
        ticket={found && props.state === 'ready' ? found.ticket : null}
        off={props.off}
        onOpen={found && opener(props, found.card.key)}
      />
    </>
  );
}
