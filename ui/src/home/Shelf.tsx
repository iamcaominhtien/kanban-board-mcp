/** The widgets under the board, each in its place. */
import { fits, slot, type Box, type Place } from './layout';
import { widgetOf } from './widgets';
import { Guard } from './widgets/Guard';
import type { WidgetProps } from './widgets/types';

export interface ShelfProps extends Omit<WidgetProps, 'size'> {
  box: Box;
  places: readonly Place[];
}

/** Draws the places that fit this window and whose widget is built. */
export function Shelf({ box, places, ...props }: ShelfProps) {
  return (
    <>
      {places
        .filter((place) => fits(box, place))
        .map((place) => {
          const kind = widgetOf(place.id);
          if (!kind) return null;
          const [x, y] = slot(box, place);
          const Body = kind.component;
          return (
            <div key={place.id} className="place" style={{ left: x, top: y }}>
              <Guard
                answer={props.snapshot}
                fallback={<Body size={place.size} {...props} snapshot={null} state="failed" />}
              >
                <Body size={place.size} {...props} />
              </Guard>
            </div>
          );
        })}
    </>
  );
}
