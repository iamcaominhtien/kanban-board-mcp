/**
 * What the settings say about this computer: only in the desktop app, once it can put Home behind the icons (B10).
 * "Other displays" is its `displays` of the `home` preference: `main` leaves the painting on the others, `all` shows
 * Home on each. B10 adds its own rows here ("Home on the desktop", start with the computer); B20 replaces the row.
 */
import { useEffect, useState } from 'react';
import { Choice, Row } from './controls';

type Displays = 'main' | 'all';

/** The part of B10's `homeDesktop` this row uses. */
interface Desktop {
  get: () => Promise<{ supported: boolean; displays: Displays }>;
  set: (change: { displays: Displays }) => Promise<{ displays: Displays }>;
}

const desktopOf = (): Desktop | undefined => (window.electronAPI as { homeDesktop?: Desktop } | undefined)?.homeDesktop;

/** The rows only the desktop app has. */
export function ComputerRows({ onFail }: { onFail: () => void }) {
  const [displays, setDisplays] = useState<Displays | null>(null);
  useEffect(() => {
    let live = true;
    desktopOf()
      ?.get()
      .then((view) => live && view.supported && setDisplays(view.displays))
      // no row for what cannot be read
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!displays) return null;
  const choose = (next: Displays) => {
    desktopOf()
      ?.set({ displays: next })
      .then((view) => setDisplays(view.displays))
      .catch(onFail);
  };
  return (
    <>
      <h3 className="panel-h">Computer</h3>
      <Row name="Other displays" help="The board shows on the main one.">
        <Choice
          name="Other displays"
          value={displays}
          options={[
            { value: 'main', words: 'Picture' },
            { value: 'all', words: 'Same as main' },
          ]}
          onChoose={choose}
        />
      </Row>
    </>
  );
}
