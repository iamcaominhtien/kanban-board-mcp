/** "Widgets" at the top of Home: opens the gallery. */
import type { Box } from '../layout';

/** From the right edge: the room of the gear and "Layouts" of the design, and its own width. */
const FROM_RIGHT = 48 + 10 + 133 + 10 + 134;
/** How far above the columns the chips of the header stand. */
const ABOVE = 62;

/** The button stands where the design puts it, whatever stands left of it. */
export function WidgetsButton({ box, onOpen }: { box: Box; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="dchip dchip-widgets"
      data-focus="widgets"
      style={{ left: box.right - FROM_RIGHT, top: box.head - ABOVE }}
      onClick={onOpen}
    >
      <svg className="i-18 i-sun" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      Widgets
    </button>
  );
}

/** How much of the header's row the button and what stands right of it take. */
export const HEADER_TAKEN = FROM_RIGHT + 10;
