/** The frame every widget shares: its ground, the whole-widget button and the words while it loads or fails. */
import type { ReactNode } from 'react';
import type { WidgetSize } from '../layout';
import type { WidgetProps } from './types';

/** The design size of each widget, for its drawing. */
const VIEW: Record<WidgetSize, string> = { '1x1': '0 0 140 140', '2x1': '0 0 294 140', '2x2': '0 0 294 294' };
/** Grounds that stay while a widget loads or fails; the light ones become paper. */
const DARK = new Set(['navy', 'deep', 'cypress', 'blue']);

/** A drawing that lies under the words of a widget. */
export function Art({ size, children }: { size: WidgetSize; children: ReactNode }) {
  return (
    <svg className="wg-art" viewBox={VIEW[size]} aria-hidden="true">
      {children}
    </svg>
  );
}

export interface FrameProps extends Pick<WidgetProps, 'size' | 'state' | 'off' | 'retry'> {
  id: string;
  name: string;
  tone: 'blue' | 'cream';
  /** Whether a click on the widget does something, and what. */
  onOpen: () => void;
  /** Set when the widget's project is gone: it says so, and offers to add one. */
  onAdd?: () => void;
  children: ReactNode;
}

/** A widget. `children` is its content once it is read. */
export function Frame({ id, name, tone, size, state, off, retry, onOpen, onAdd, children }: FrameProps) {
  const ready = state === 'ready' && !onAdd;
  const ground = state === 'ready' || DARK.has(tone) ? tone : 'paper';
  return (
    <section className={`wg wg-${size} wg-k-${id} t-${ground}`} aria-label={name}>
      {ready && <button type="button" className="wg-hit" aria-label={name} disabled={off} onClick={onOpen} />}
      <div className="wg-p">
        {ready && children}
        {state === 'ready' && onAdd && (
          <>
            <h2 className="wg-h">
              <span>{name}</span>
            </h2>
            <span className="wg-grow" />
            <span className="wg-s">No project yet.</span>
            <button type="button" className="wg-link" disabled={off} onClick={onAdd}>
              Add a project
            </button>
          </>
        )}
        {state === 'loading' && (
          <>
            <h2 className="wg-h">
              <span>{name}</span>
            </h2>
            <span className="wg-skel" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="sr">Loading</span>
          </>
        )}
        {state === 'failed' && (
          <>
            <h2 className="wg-h">
              <span>{name}</span>
            </h2>
            <span className="wg-grow" />
            <span className="wg-s">{size === '1x1' ? 'No answer.' : "Couldn't read the project."}</span>
            <button type="button" className="wg-link" onClick={retry}>
              Try again
            </button>
          </>
        )}
      </div>
    </section>
  );
}
