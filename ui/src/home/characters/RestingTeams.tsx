/**
 * The leads of the teams that have no run, standing on the widgets at the right, by name: three at most, then
 * "+n teams rest" (`design/detail/cast.md`). A lead stands only where neither a card nor a widget is.
 */
import type { HomeAction } from '../actions';
import { laidOut } from '../Board';
import { fill } from '../cards';
import { CELL, columnAt, floorOf, fits, HALF, GAP, slot, type Box, type Place } from '../layout';
import type { HomeColumn, HomeSnapshot } from '../types';
import { widgetOf } from '../widgets';
import { Character } from './Character';
import { Fades } from './Fades';
import { hasRun, useCast, type Cast } from './stage';

/** The measures of `tokens.css`: how far the first is from the right edge, how high above the widgets, the step. */
const AT = { right: 200, up: 188, step: 180, two: 36 };
/** The width of a team on the shelf, and of a name that needs a second line. */
const WIDTH = 168;
const LONG_NAME = 20;
const MOST = 3;

/** How far down the cards of each column reach. */
function reaches(box: Box, columns: HomeColumn[], rows: number, cast: Cast) {
  const { drawn, stay } = laidOut(box, columns, rows, new Set(), cast);
  return drawn.map(({ cards, room, status }, i) => {
    const at = columnAt(box, i);
    const tall = fill(cards, room, status, stay);
    const bottom = tall.reduce((y, [, whole]) => y + (whole ? CELL : HALF) + GAP, at.cards);
    return { left: at.x, right: at.x + CELL * 2 + GAP, bottom };
  });
}

/** The teams of the runs on the cards that are drawn: a team that stands on one is not on the shelf too. */
function teamsOnCards(box: Box, columns: HomeColumn[], rows: number, cast: Cast): Set<string> {
  const { drawn, stay } = laidOut(box, columns, rows, new Set(), cast);
  const keys = new Set(drawn.flatMap((c) => fill(c.cards, c.room, c.status, stay).map(([card]) => card.key)));
  const tickets = columns.flatMap((column) => column.tickets);
  return new Set(tickets.filter((t) => keys.has(t.key) && hasRun(t)).map((t) => t.worker!.name));
}

export interface RestingTeamsProps {
  box: Box;
  snapshot: HomeSnapshot;
  columns: HomeColumn[];
  places: readonly Place[];
  rows: number;
  /** No connection: a team opens nothing. */
  off: boolean;
  ask: (action: HomeAction) => void;
}

/** The row of resting leads; it fades when the last team starts to work. */
export function RestingTeams(props: RestingTeamsProps) {
  const some = Boolean(props.snapshot.restingTeams?.length && props.snapshot.project);
  return <Fades>{some && <Row {...props} />}</Fades>;
}

function Row({ box, snapshot, columns, places, rows, off, ask }: RestingTeamsProps) {
  const cast = useCast();
  const onCards = teamsOnCards(box, columns, rows, cast);
  const teams = (snapshot.restingTeams ?? []).filter((team) => !onCards.has(team.name));
  const project = snapshot.project?.id;
  if (!teams.length || !project) return null;
  const tops = places.filter((p) => widgetOf(p.id) && fits(box, p)).map((p) => slot(box, p)[1]);
  const floor = tops.length ? Math.min(...tops) : floorOf(box, 0, 0);
  const taken = reaches(box, columns, rows, cast);
  const named = teams.slice(0, MOST);
  // a long name takes a second line, so its lead stands higher
  const heightOf = (name: string) => floor - AT.up - (name.length > LONG_NAME ? AT.two : 0);
  const top = Math.min(...named.map((team) => heightOf(team.name)));
  const spot = (fromRight: number) => box.right - AT.right - fromRight * AT.step;
  const taking = named.findIndex((_, i) => {
    const x = spot(i);
    return x < box.left || !taken.every((c) => c.right <= x || c.left >= x + WIDTH || c.bottom <= top);
  });
  const room = taking < 0 ? named.length : taking;
  // they read by name from left to right, the last one at the edge
  const drawn = named.slice(0, room).map((team, i) => ({ team, x: spot(room - 1 - i), y: heightOf(team.name) }));
  const rest = teams.length - drawn.length;
  return (
    <div className="cast-shelf">
      {drawn.map(({ team, x, y }) => (
        <button
          key={team.id}
          type="button"
          className="cast-free"
          style={{ left: x, top: y }}
          aria-label={`${team.name}: open its project. Resting`}
          disabled={off}
          onClick={() => ask({ command: 'open-board', project })}
        >
          <Character role="lead" team={team} state="rest" size={166} subject={`team:${team.id}`} />
          <b>{team.name}</b>
        </button>
      ))}
      {rest > 0 && (
        <span
          className="cast-more"
          style={{ left: box.right - AT.right - drawn.length * AT.step + 20, top: floor - 60 }}
        >
          +{rest} {rest === 1 ? 'team rests' : 'teams rest'}
        </span>
      )}
    </div>
  );
}
