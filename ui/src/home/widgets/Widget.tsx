/** The frame every widget shares: its ground, the whole-widget button and the words while it loads or fails. */
import {
  createContext,
  useContext,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { WidgetSize } from '../layout';
import type { WidgetProps } from './types';

/** The design size of each widget, for its drawing. */
const VIEW: Record<WidgetSize, string> = {
  '1x1': '0 0 140 140',
  '2x1': '0 0 294 140',
  '3x1': '0 0 448 140',
  '2x2': '0 0 294 294',
  '4x1': '0 0 602 140',
  '6x1': '0 0 910 140',
  '6x2': '0 0 910 294',
};
/** Grounds that stay while a widget loads or fails; the light ones become paper. */
const DARK = new Set<Tone>(['navy', 'deep', 'blue', 'cypress']);

export type Tone =
  | 'blue'
  | 'butter'
  | 'cream'
  | 'cypress'
  | 'deep'
  | 'failed'
  | 'green'
  | 'late'
  | 'navy'
  | 'orange'
  | 'own'
  | 'paper'
  | 'queue'
  | 'sky'
  | 'waiting'
  | 'work'
  | 'yellow';

/** The words of a widget: heading left, a count or a note right. */
export function Head({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <h2 className="wg-h">
      <span>{children}</span>
      {right !== undefined && right !== null && <span>{right}</span>}
    </h2>
  );
}

/** A widget with nothing to show: its name and one sentence. */
export function Empty({ title, words }: { title: string; words: string }) {
  return (
    <>
      <Head>{title}</Head>
      <span className="wg-grow" />
      <span className="wg-s">{words}</span>
    </>
  );
}

/** Why something did not happen. */
export function Why({ words, className = '' }: { words: string; className?: string }) {
  return (
    <span className={`wg-s t-red ${className}`.trim()} role="alert" title={words}>
      {words}
    </span>
  );
}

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
  tone: Tone;
  /** What could not be read, in the words of a failed widget. */
  what?: string;
  /** There is nothing to show: a light ground becomes paper. */
  empty?: boolean;
  /** Whether a click on the widget does something, and what. A widget without it has no button over it. */
  onOpen?: () => void;
  /** What that button is called when not "Open …" or the widget's name. */
  openLabel?: string;
  /** What the content is about: a change of it fades the new content in. */
  face?: string;
  /** The content takes the place of something that just left: it comes down into it. */
  arrives?: boolean;
  /** Says what the widget has no room for. */
  title?: string;
  /** Set when the widget's project is gone: it says so, and offers to add one. */
  onAdd?: () => void;
  /** What watches the pointer and the focus on the whole widget. */
  holds?: HTMLAttributes<HTMLElement>;
  children: ReactNode;
}

/** The ground of a widget: a light one becomes paper while there is nothing to read in it. */
function groundOf(tone: Tone, state: WidgetProps['state'], empty: boolean): Tone {
  return (state === 'ready' && !empty) || DARK.has(tone) ? tone : 'paper';
}

/**
 * What a click or a key press draws stands where the last button stood: the rest of a double click, or a key held down,
 * must not press it unread.
 */
function onlyOnce(event: MouseEvent | KeyboardEvent) {
  const again = 'key' in event ? event.repeat && (event.key === 'Enter' || event.key === ' ') : event.detail > 1;
  if (!again) return;
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Whether content arrives where there was nothing, so that it comes down into its place (`states.json`, "something
 * arrives").
 */
function useArrival(ready: boolean, empty: boolean): boolean {
  const [last, setLast] = useState({ ready, empty, arrived: false });
  if (last.ready !== ready || last.empty !== empty) {
    const arrived = ready && !empty && last.ready && last.empty;
    setLast({ ready, empty, arrived });
    return arrived;
  }
  return last.arrived;
}

/** The classes of the content: what moves it in is there until it has moved. */
function classOfContent(moved: boolean, arrived: boolean | undefined): string {
  if (moved) return 'wg-p';
  return arrived ? 'wg-p wg-new wg-arrives' : 'wg-p wg-new';
}

/** Set on the lock screen: its widgets are pictures, with nothing to press. */
export const PictureContext = createContext(false);

/** Set in the saved lock screen picture: it stays, so it says at what time something was read, not how long ago. */
export const SavedContext = createContext(false);

/** A widget. `children` is its content once it is read. */
export function Frame(props: FrameProps) {
  const { id, name, tone, size, state, off, retry, onOpen, onAdd, children, what = 'the project' } = props;
  const ready = state === 'ready' && !onAdd;
  const empty = props.empty ?? false;
  const arrived = useArrival(ready, empty) || props.arrives;
  const picture = useContext(PictureContext);
  // the content moves in once: Home standing still and moving again must not play it again
  const drawn = `${state}/${empty}/${props.face ?? ''}`;
  const [moved, setMoved] = useState<string | null>(null);
  return (
    <section
      className={`wg wg-${size} wg-k-${id} t-${groundOf(tone, state, empty)}`}
      aria-label={name}
      title={picture ? undefined : props.title}
      {...props.holds}
      onClickCapture={onlyOnce}
      onKeyDownCapture={onlyOnce}
    >
      {ready && onOpen && !picture && (
        <button type="button" className="wg-hit" aria-label={props.openLabel ?? name} disabled={off} onClick={onOpen} />
      )}
      {/* drawn anew when its face changes: that is what fades the new content in */}
      <div
        key={drawn}
        className={classOfContent(moved === drawn, arrived)}
        onAnimationEnd={(e) => e.target === e.currentTarget && setMoved(drawn)}
      >
        {ready && children}
        {state === 'ready' && onAdd && (
          <>
            <Head>{name}</Head>
            <span className="wg-grow" />
            <span className="wg-s">No project yet.</span>
            {!picture && (
              <button type="button" className="wg-link" disabled={off} onClick={onAdd}>
                Add a project
              </button>
            )}
          </>
        )}
        {state === 'loading' && (
          <>
            <Head>{name}</Head>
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
            <Head>{name}</Head>
            <span className="wg-grow" />
            <span className="wg-s">{size === '1x1' ? 'No answer.' : `Couldn't read ${what}.`}</span>
            {!picture && (
              <button type="button" className="wg-link" onClick={retry}>
                Try again
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
