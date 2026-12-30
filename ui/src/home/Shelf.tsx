/** The widgets under the board, each in its place. */
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { fits, keyOf, slot, type Box, type Place } from './layout';
import { MOVE, reducedMotion } from './motion';
import { widgetOf } from './widgets';
import { Guard } from './widgets/Guard';
import type { WidgetProps } from './widgets/types';

export interface ShelfProps extends Omit<WidgetProps, 'size'> {
  box: Box;
  places: readonly Place[];
  /** Home moves: a widget that changed its place goes there, a new one comes down. */
  live?: boolean;
  /** Arranging: the widgets keep what they show and nothing in them answers. */
  arranged?: boolean;
  /** The key of the widget a ring shows. */
  ring?: string | null;
  /** The widget that follows the pointer, and where it is; `key` is its own while it is not on the shelf yet. */
  carried?: { key: string; place: Place; left: number; top: number } | null;
}

/** Where a widget was drawn, and at which size. */
interface Spot {
  x: number;
  y: number;
  widget: string;
}

/** Plays each widget's way from where it stood at the last drawing. */
function useShelfMoves(box: Box, live: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<{ size: string; spots: Map<string, Spot> } | null>(null);
  useLayoutEffect(() => {
    const size = `${box.ratio} ${box.width} ${box.height}`;
    const elements = [...(root.current?.querySelectorAll<HTMLElement>('.place[data-key]') ?? [])];
    const before = last.current;
    const spots = new Map(
      elements.map((el) => [
        el.dataset.key as string,
        { x: Number(el.dataset.x), y: Number(el.dataset.y), widget: el.dataset.size as string },
      ]),
    );
    last.current = { size, spots };
    // a window of another size has other places, and the first drawing has nowhere to come from
    if (!live || reducedMotion() || before?.size !== size || !before.spots.size) return;
    elements.forEach((el) => {
      const { x, y, widget } = spots.get(el.dataset.key as string) as Spot;
      const old = before.spots.get(el.dataset.key as string);
      if (!old) {
        const frames = [
          { opacity: 0, transform: 'translateY(-24px)' },
          { opacity: 1, transform: 'none' },
        ];
        el.animate?.(frames, { duration: MOVE.place.ms, easing: MOVE.place.easing });
      } else if (old.widget !== widget) {
        // another size is another picture of it: it fades in where it now stands
        el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: MOVE.fadeIn.ms, easing: MOVE.fadeIn.easing });
      } else if (old.x !== x || old.y !== y) {
        const frames = [{ transform: `translate(${old.x - x}px, ${old.y - y}px)` }, { transform: 'none' }];
        el.animate?.(frames, { duration: MOVE.drop.ms, easing: MOVE.drop.easing });
      }
    });
  });
  return root;
}

/** Draws the places that fit this window and whose widget is built. */
export function Shelf({ box, places, live = false, arranged, ring, carried, ...props }: ShelfProps) {
  const root = useShelfMoves(box, live);
  const drawn = places.filter((place) => fits(box, place)).map((place) => ({ key: keyOf(place), place }));
  // one out of the gallery is not on the shelf yet
  if (carried && !drawn.some(({ key }) => key === carried.key)) drawn.push(carried);
  return (
    <div
      ref={root}
      className={arranged ? 'shelf-arranged' : undefined}
      {...((arranged ? { inert: '' } : {}) as object)}
    >
      {drawn.map(({ key, place }) => {
        const kind = widgetOf(place.id);
        if (!kind) return null;
        const held = carried?.key === key ? carried : null;
        const [x, y] = held ? [held.left, held.top] : slot(box, place);
        const Body = kind.component;
        const its = { ...props, size: place.size, ticket: place.ticket, column: place.column };
        const classes = ['place', held && 'is-carried', ring === key && 'is-seen'].filter(Boolean).join(' ');
        const style: CSSProperties = { left: x, top: y };
        return (
          <div key={key} className={classes} data-key={key} data-x={x} data-y={y} data-size={place.size} style={style}>
            <Guard answer={props.snapshot} fallback={<Body {...its} snapshot={null} state="failed" />}>
              <Body {...its} />
            </Guard>
          </div>
        );
      })}
    </div>
  );
}
