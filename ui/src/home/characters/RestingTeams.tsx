/**
 * The leads of the teams that have no run, standing on the widgets at the right, by name: three at most, then
 * "+n teams rest" (`design/detail/cast.md`). A lead stands only where neither a card nor a widget is.
 */
import type { HomeAction } from '../actions';
import { cardOf, fill, staying } from '../cards';
import { CELL, columnAt, floorOf, fits, HALF, GAP, shownColumns, slot, type Box, type Place } from '../layout';
import type { HomeColumn, HomeSnapshot } from '../types';
import { widgetOf } from '../widgets';
import { MOVERS } from './cast';
import { Character } from './Character';
import { changedAt, shownState, useCast, type Cast } from './stage';

/** The measures of `tokens.css`: how far the first is from the right edge, how high above the widgets, the step. */
const AT = { right: 200, up: 188, step: 180, two: 36 };
/** The width of a team on the shelf, and of a name that needs a second line. */
const WIDTH = 168;
const LONG_NAME = 20;
const MOST = 3;

/** How far down the cards of each column reach. */
function reaches(box: Box, columns: HomeColumn[], rows: number, cast: Cast) {
  const drawn = shownColumns(box, columns).map((column, i) => ({
    cards: column.tickets.map((t) => {
      const card = cardOf(t, new Set());
      const state = card.cast && shownState(card.cast.state, cast.log.get(`ticket:${t.key}`), cast.now);
      return { ...card, grows: card.grows || state === 'done' };
    }),
    room: floorOf(box, i, rows) - columnAt(box, i).cards,
    status: column.status,
  }));
  const stay = staying(drawn, changedAt(cast.log), MOVERS);
  return drawn.map(({ cards, room, status }, i) => {
    const at = columnAt(box, i);
    const tall = fill(cards, room, status, stay);
    const bottom = tall.reduce((y, [, whole]) => y + (whole ? CELL : HALF) + GAP, at.cards);
    return { left: at.x, right: at.x + CELL * 2 + GAP, bottom };
  });
}

export interface RestingTeamsProps {
  box: Box;
  snapshot: HomeSnapshot;
  columns: HomeColumn[];
  places: readonly Place[];
  rows: number;
  ask: (action: HomeAction) => void;
}

/**
 *
 */
export function RestingTeams({ box, snapshot, columns, places, rows, ask }: RestingTeamsProps) {
  const cast = useCast();
  const teams = snapshot.restingTeams ?? [];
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
          aria-label={`${team.name}: open its project`}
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
