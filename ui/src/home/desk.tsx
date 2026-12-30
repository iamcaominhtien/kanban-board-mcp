/** The design box as CSS: its size, how much it is scaled, and the times the styles read. */
import { useEffect, type CSSProperties } from 'react';
import type { Box } from './layout';
import { MOVE, STAR_LOOP } from './motion';

/** Returns the desk's size and zoom for a screen measured as `box`. */
export const deskStyle = (box: Box) =>
  ({
    width: box.width,
    height: box.height,
    zoom: box.zoom,
    '--desk-z': box.zoom,
    '--star-ms': `${STAR_LOOP.ms}ms`,
    '--star-frames': STAR_LOOP.frames,
    // the moves of a widget, as the styles read their times
    '--fade-ms': `${MOVE.fadeIn.ms}ms`,
    '--arrive-ms': `${MOVE.enter.ms}ms`,
    '--tint-ms': `${MOVE.tint.ms}ms`,
    '--ease-out': MOVE.fadeIn.easing,
  }) as CSSProperties;

/** The boot splash of index.html goes: the painting is what Home shows while it starts. */
export function useNoSplash(title = 'Home') {
  useEffect(() => {
    document.getElementById('kb-splash')?.remove();
    document.title = title;
  }, [title]);
}
