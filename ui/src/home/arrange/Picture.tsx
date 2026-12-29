/** The widget itself at the chosen size, shrunk into its stage: a picture that nothing in it answers or moves. */
import { useContext, useMemo } from 'react';
import { CastContext } from '../characters/stage';
import { Movers } from '../characters/movers';
import { PITCH, type WidgetSize } from '../layout';
import { Guard } from '../widgets/Guard';
import type { WidgetKind, WidgetProps } from '../widgets/types';
import { dims } from './grid';

const STAGE = { width: 360, height: 150 };

/** The size of a widget on the board and how much it is shrunk for the gallery. */
export function pictureOf(size: WidgetSize) {
  const [width, height] = dims(size).map((n) => n * PITCH - 14);
  const scale = Math.min(1, STAGE.width / width, STAGE.height / height);
  return { width, height, scale };
}

const nothing = () => undefined;

export type Shown = Pick<WidgetProps, 'snapshot' | 'state' | 'now' | 'backAt' | 'otherProject'>;

/** The picture of one widget at one size, out of reach of pointer and keyboard. */
export function Picture({ kind, size, shown }: { kind: WidgetKind; size: WidgetSize; shown: Shown }) {
  const cast = useContext(CastContext);
  // its characters stand still, so the few that may move stay those of Home
  const still = useMemo(() => ({ ...cast, movement: 'still' as const, movers: new Movers() }), [cast]);
  const { width, height, scale } = pictureOf(size);
  const Body = kind.component;
  const props = { ...shown, size, off: false, ask: nothing, retry: nothing };
  return (
    <span
      className="gal-live"
      aria-hidden="true"
      {...({ inert: '' } as object)}
      style={{ width, height, transform: `scale(${scale.toFixed(3)})` }}
    >
      <CastContext.Provider value={still}>
        <Guard answer={shown.snapshot} fallback={<Body {...props} snapshot={null} state="failed" />}>
          <Body {...props} />
        </Guard>
      </CastContext.Provider>
    </span>
  );
}
