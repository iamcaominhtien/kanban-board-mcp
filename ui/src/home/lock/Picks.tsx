/** The widgets that can stand under the board: a small picture of each, shown or not. */
import type { HomeSnapshot } from '../types';
import { PictureContext } from '../widgets/Widget';
import { hasRoom, keyOfPick, MOST_WIDGETS, MOST_SQUARES, PICKS, sameWidget, squaresOf, type LockPick } from './prefs';
import { LockWidget } from './Widgets';

interface PicksProps {
  chosen: LockPick[];
  snapshot: HomeSnapshot | null;
  now: number;
  off: boolean;
  onPick: (widgets: LockPick[]) => void;
}

/** "Room for 4 more squares.", or why there is none. */
function roomWords(chosen: readonly LockPick[]): string {
  if (chosen.length >= MOST_WIDGETS) return 'Six widgets is the most: hide one to add another.';
  const room = MOST_SQUARES - squaresOf(chosen);
  return `Room for ${room} more ${room === 1 ? 'square' : 'squares'}.`;
}

function stateOf(on: boolean, none: boolean): string {
  if (on) return 'Shown';
  return none ? 'No room' : 'Add';
}

/** The widgets that can stand under the board: which are shown, and how much room is left. */
export function Picks({ chosen, snapshot, now, off, onPick }: PicksProps) {
  return (
    <>
      <div className="lock-head">
        <p className="set-name">Widgets</p>
        <p className="lock-help">
          {`Tap to show or hide. ${squaresOf(chosen)} of ${MOST_SQUARES} squares used. ${roomWords(chosen)}`}
        </p>
      </div>
      <div className="lock-picks">
        {PICKS.map((pick) => {
          const on = chosen.some((c) => sameWidget(c, pick));
          const none = !on && !hasRoom(chosen, pick);
          const toggle = () =>
            onPick(on ? chosen.filter((c) => !sameWidget(c, pick)) : [...chosen, { id: pick.id, size: pick.size }]);
          return (
            <button
              key={keyOfPick(pick)}
              type="button"
              className="lock-pick"
              aria-pressed={on}
              aria-disabled={none || undefined}
              aria-label={`${pick.name}, ${pick.size}, ${stateOf(on, none)}`}
              disabled={off}
              onClick={none ? undefined : toggle}
            >
              <span className={`lock-thumb sz-${pick.size}`} aria-hidden="true">
                <span>
                  {snapshot && (
                    <PictureContext.Provider value>
                      <LockWidget pick={pick} snapshot={snapshot} now={now} />
                    </PictureContext.Provider>
                  )}
                </span>
              </span>
              <b>{pick.name}</b>
              <small>{stateOf(on, none)}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}
