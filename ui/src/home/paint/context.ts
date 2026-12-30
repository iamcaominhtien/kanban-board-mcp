/** The painting the screen wears, for what is drawn on it. */
import { createContext, useContext } from 'react';
import type { PaintingId } from './paintings';
import { installPaintings } from './styles';

installPaintings();

/** What the screen wears. */
export const PaintingContext = createContext<PaintingId>('starry');

/** The painting of the screen around the caller. */
export const usePainting = (): PaintingId => useContext(PaintingContext);
