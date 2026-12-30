/** "Layouts" and the gear at the right of the header, after "Widgets". */
import { TOP } from '../arrange/WidgetsButton';
import type { Box } from '../layout';

/** The width of each button and the space between them (`design/detail/layouts.md`). */
const GEAR = 48;
const LAYOUTS_WIDE = 133;
const GAP = 10;

/** "Layouts" and the gear at the right of the header. */
export function LayoutsButtons(props: {
  box: Box;
  open: boolean;
  /** "Layouts" is left out where the gallery is not offered either: nothing to lay out. */
  layouts: boolean;
  onLayouts: () => void;
  onSettings: () => void;
}) {
  const { box, open, layouts, onLayouts, onSettings } = props;
  return (
    <>
      {layouts && (
        <button
          type="button"
          className="dchip dchip-layouts"
          data-focus="layouts"
          aria-haspopup="dialog"
          aria-expanded={open}
          style={{ left: box.right - GEAR - GAP - LAYOUTS_WIDE, top: TOP }}
          onClick={onLayouts}
        >
          <svg className="i-18 i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          Layouts
        </button>
      )}
      <button
        type="button"
        className="dchip dchip-gear"
        data-focus="gear"
        aria-label="Settings, Home and lock screen"
        aria-haspopup="dialog"
        style={{ left: box.right - GEAR, top: TOP }}
        onClick={onSettings}
      >
        <svg className="i-18" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="12" cy="12" r="3.2" strokeWidth="2.2" />
          <path
            d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </>
  );
}
