/** The part "Screens" while the app does not say what screens there are (`design/detail/screens.html`, `list.failed`). */
import { useEffect, useState, type RefObject } from 'react';
import { loading as skeleton } from '../../arrange/Gallery';

/** How long "loading" stands before the app is asked: its answer is at once, and a flash would not be seen. */
const READ_MS = 180;

interface Props {
  onRead: () => void;
  /** Where "Try again" is kept, so that the panel gives it the focus. */
  again: RefObject<HTMLButtonElement>;
}

/** The line that the screens could not be read, with "Try again", and the loading state while they are asked again. */
export function UnreadScreens({ onRead, again }: Props) {
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (!reading) return undefined;
    const timer = setTimeout(() => {
      onRead();
      // still here: it could not be read again
      setReading(false);
    }, READ_MS);
    return () => clearTimeout(timer);
  }, [reading, onRead]);
  useEffect(() => {
    if (!reading) again.current?.focus();
  }, [reading, again]);
  return (
    <>
      <h3 className="panel-h">Screens</h3>
      {reading ? (
        skeleton
      ) : (
        <div className="line line-bad" role="alert">
          <span className="grow">Couldn&apos;t read the screens. Every screen keeps its Home.</span>
          <button ref={again} type="button" className="bt bt-sand" onClick={() => setReading(true)}>
            Try again
          </button>
        </div>
      )}
    </>
  );
}
