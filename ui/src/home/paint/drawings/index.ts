/** The drawings of each painting; The Starry Night keeps the widgets' own. */
import type { ReactNode } from 'react';
import { usePainting } from '../context';
import type { PaintingId } from '../paintings';
import { city } from './city';
import { flowers } from './flowers';
import { garden } from './garden';
import { lilies } from './lilies';
import { magpie } from './magpie';
import { sunrise } from './sunrise';
import type { Drawings } from './types';

export type { Drawings } from './types';

export const DRAWINGS: Partial<Record<PaintingId, Drawings>> = { sunrise, lilies, magpie, flowers, city, garden };

/** The drawings of the painting on screen; `undefined` on The Starry Night. */
export const useDrawings = (): Drawings | undefined => DRAWINGS[usePainting()];

interface DrawnProps {
  /** What The Starry Night draws here. */
  own: ReactNode;
  paint: (drawings: Drawings) => ReactNode;
}

/** A drawing of a widget, in the painting on screen. */
export function Drawn({ own, paint }: DrawnProps) {
  const drawings = useDrawings();
  return drawings ? paint(drawings) : own;
}
