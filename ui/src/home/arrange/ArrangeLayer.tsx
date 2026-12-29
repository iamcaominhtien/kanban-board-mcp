/**
 * What arranging draws over the shelf: the free places, where a carried widget would land, the take-off and size
 * buttons of each widget, the bar and the line. Each widget is moved by its buttons' keys or by carrying it.
 */
import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { fits, keyOf, PITCH, rowsAsked, shelfRows, slot, type Box, type Place, type WidgetSize } from '../layout';
import type { HomeSnapshot } from '../types';
import { useLeave } from '../useLeave';
import { widgetOf } from '../widgets';
import type { WidgetKind } from '../widgets/types';
import { choicesFor } from './choices';
import type { Square } from './drag';
import { cycleSize, dims, freeSquares, stepSize, type Direction } from './grid';
import { RetryButton } from './Gallery';
import { Question } from './Question';
import type { Arrangement, Note } from './useArrange';

const GAP = 14;
/** The width of the bar where the window has room for it. */
const BAR = 820;

const written = (size: WidgetSize) => size.replace('x', ' × ');

/** A place's width and height in board pixels. */
export const spanOf = (size: WidgetSize): [number, number] => {
  const [wide, tall] = dims(size);
  return [wide * PITCH - GAP, tall * PITCH - GAP];
};

const ARROWS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/** Right and up take the next larger size, left and down the next smaller. */
const LARGER: ReadonlySet<Direction> = new Set(['right', 'up']);

/** The keys of a widget: arrows move, Shift and arrows size, Delete takes off. */
export function keyOnWidget(event: KeyboardEvent, place: Place, kind: WidgetKind, arranging: Arrangement) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const way = ARROWS[event.key];
  if (event.key === 'Delete') {
    event.preventDefault();
    return arranging.remove(keyOf(place));
  }
  if (!way) return;
  event.preventDefault();
  if (!event.shiftKey) return arranging.arrow(keyOf(place), way);
  const size = stepSize(kind.sizes, place.size, LARGER.has(way) ? 1 : -1);
  if (size) arranging.setSize(keyOf(place), size);
}

interface MarksProps {
  box: Box;
  place: Place;
  kind: WidgetKind;
  arranging: Arrangement;
  onPress: (event: PointerEvent, place: Place, grab: [number, number]) => void;
  /** Where it is while it is carried: its take-off button goes with it. */
  held: { left: number; top: number } | null;
}

/** One widget's handle for the pointer and its two buttons. */
function Marks({ box, place, kind, arranging, onPress, held }: MarksProps) {
  const described = useId();
  const key = keyOf(place);
  const [x, y] = held ? [held.left, held.top] : slot(box, place);
  const [width, height] = spanOf(place.size);
  const about = place.ticket ?? place.columnName;
  const name = about ? `${kind.name} ${about}` : kind.name;
  const next = cycleSize(kind.sizes, place.size);
  const keys = (e: KeyboardEvent) => keyOnWidget(e, place, kind, arranging);
  const grab = (e: PointerEvent) => {
    const [px, py] = [e.clientX / box.zoom, e.clientY / box.zoom];
    onPress(e, place, [px - x, py - y]);
  };
  return (
    <>
      <div
        className="grab"
        aria-hidden="true"
        data-grab={key}
        style={{ left: x, top: y, width, height }}
        onPointerDown={grab}
      />
      <button
        type="button"
        className="rm"
        data-focus={`rm:${key}`}
        aria-label={`Take off ${name}`}
        aria-describedby={described}
        style={{ left: x - 20, top: y - 20 }}
        onClick={() => arranging.remove(key)}
        onKeyDown={keys}
      >
        −
      </button>
      {!held && kind.sizes.length > 1 && (
        <button
          type="button"
          className="rz"
          data-focus={`size:${key}`}
          aria-label={`${name}, ${written(place.size)}. Change to ${written(next)}`}
          aria-describedby={described}
          style={{ left: x + width - 84, top: y + height - 50 }}
          onClick={() => arranging.setSize(key, next)}
          onKeyDown={keys}
        >
          ↔ {written(next)}
        </button>
      )}
      <span className="sr" id={described}>
        {name}, {written(place.size)}, column {place.col + 1}, row {place.row + 1}. Arrows move, Shift and arrows size,
        Delete takes off
      </span>
    </>
  );
}

interface LineProps {
  box: Box;
  arranging: Arrangement;
  snapshot: HomeSnapshot | null;
  note: Note;
}

/** The line under the shelf: what the last step did, a failure with "Try again", or a question. */
function ArrangeLine({ box, arranging, snapshot, note }: LineProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLeave(ref);
  const { ask } = note;
  let line = (
    <output className="hello">
      <span>{note.text}</span>
    </output>
  );
  if (ask) {
    line = (
      <Question
        className="hello hello-ask"
        words={ask.id === 'ticket' ? 'Which ticket?' : 'Which column?'}
        choices={choicesFor(ask.id, snapshot, arranging.places)}
        onChoose={(choice) => arranging.choose(ask, choice)}
      />
    );
  } else if (note.retry) {
    line = (
      <div className="hello" role="alert">
        <span>{note.text}</span>
        <RetryButton retry={arranging.retry} />
      </div>
    );
  }
  return (
    <div ref={ref} className="arrange-note" style={{ left: box.left, maxWidth: box.right - box.left }}>
      {line}
    </div>
  );
}

function Bar({ box, arranging }: { box: Box; arranging: Arrangement }) {
  const ref = useRef<HTMLDivElement>(null);
  useLeave(ref);
  // a narrow window holds a narrower bar, whose buttons go under its words
  const width = Math.min(BAR, box.width - 2 * GAP);
  return (
    <div ref={ref} className="panel arrange-bar" style={{ left: Math.round((box.width - width) / 2), width }}>
      <p>
        <b>Arrange widgets</b>Drag to move. Drop on another to swap.
      </p>
      <button type="button" className="bt bt-sand" onClick={arranging.undo}>
        Undo
      </button>
      <button type="button" className="bt bt-sand" onClick={arranging.putBack}>
        Put back
      </button>
      <button type="button" className="bt bt-sand" data-focus="add-widgets" onClick={() => arranging.enter('gallery')}>
        Add widgets
      </button>
      <button type="button" className="bt" data-focus="done" onClick={arranging.done}>
        Done
      </button>
    </div>
  );
}

/** What the layer draws from. */
export interface ArrangeLayerProps {
  box: Box;
  arranging: Arrangement;
  snapshot: HomeSnapshot | null;
  /** The key of the widget that is carried, and where it would land. */
  carried: { key: string; size: WidgetSize; square: Square | null; left: number; top: number } | null;
  onPress: MarksProps['onPress'];
}

/** The free places, the drop mark, each widget's buttons, the bar and the line. */
export function ArrangeLayer({ box, arranging, snapshot, carried, onPress }: ArrangeLayerProps) {
  const { places, note } = arranging;
  const others = places.filter((p) => keyOf(p) !== carried?.key);
  const shown = shelfRows(box, rowsAsked(box, others));
  // while a widget is carried, one row more
  const rows = Math.min(carried ? shown + 1 : shown, arranging.grid.rows);
  const mark = carried?.square && { id: '', size: carried.size, ...carried.square };
  const at = (col: number, row: number, size: WidgetSize = '1x1') => {
    const [left, top] = slot(box, { id: '', size, col, row });
    return { left, top };
  };
  return (
    <>
      {/* the squares under the drop mark are its own */}
      {freeSquares(box.cols, rows, mark ? [...others, mark] : others).map(([col, row]) => (
        <span key={`${col},${row}`} className="free" aria-hidden="true" style={at(col, row)}>
          <b>+</b>
        </span>
      ))}
      {carried?.square && (
        <span
          className="drop"
          aria-hidden="true"
          style={{
            ...at(carried.square.col, carried.square.row, carried.size),
            width: spanOf(carried.size)[0],
            height: spanOf(carried.size)[1],
          }}
        />
      )}
      {places.map((place) => {
        const kind = widgetOf(place.id);
        if (!kind || !fits(box, place)) return null;
        const held = carried?.key === keyOf(place) ? carried : null;
        const props = { box, place, kind, arranging, onPress, held };
        return <Marks key={keyOf(place)} {...props} />;
      })}
      <Bar box={box} arranging={arranging} />
      {note && (note.text || note.ask) && (
        <ArrangeLine box={box} arranging={arranging} snapshot={snapshot} note={note} />
      )}
    </>
  );
}
