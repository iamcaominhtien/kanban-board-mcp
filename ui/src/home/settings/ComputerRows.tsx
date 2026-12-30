/**
 * What the settings say about this computer: only in the desktop app, where Home can go behind the icons (B10).
 */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DesktopQuestion } from '../desktop/DesktopQuestion';
import { useDesktopView } from '../desktop/useDesktop';
import { WORDS, type DesktopView } from '../desktop/view';
import { Row, Switch } from './controls';

/** The rows only the desktop app has. */
export function ComputerRows({ onFail }: { onFail: () => void }) {
  const view = useDesktopView();
  const [asking, setAsking] = useState(false);
  /** The control the question was opened from, which gets the focus back. */
  const opener = useRef<HTMLElement | null>(null);
  // where the system cannot do it there is nothing, not even a greyed row
  if (!view?.supported) return null;
  const set = (change: Partial<DesktopView>) => {
    window.electronAPI?.homeDesktop?.set(change).catch(onFail);
  };
  const turn = (on: boolean) => {
    if (!on || view.introduced) return set({ on });
    opener.current = document.activeElement as HTMLElement | null;
    return setAsking(true);
  };
  const answered = () => {
    setAsking(false);
    opener.current?.focus();
  };
  return (
    <>
      <h3 className="panel-h">Computer</h3>
      <Row name={WORDS.name} help={WORDS.help}>
        <Switch name={WORDS.name} on={view.on} onTurn={turn} />
      </Row>
      {view.otherWallpaper && (
        <p role="alert" className="set-help">
          {WORDS.otherWallpaper}
        </p>
      )}
      {view.on && view.clickNote && <output className="set-help">{WORDS.clickNote}</output>}
      {view.on && (
        <Row name={WORDS.startName} help={WORDS.startHelp}>
          <Switch
            name={WORDS.startName}
            on={view.startWithComputer}
            onTurn={(startWithComputer) => set({ startWithComputer })}
          />
        </Row>
      )}
      {/* outside the scaled screen, whose own button styles would hide the main button */}
      {asking &&
        createPortal(
          <DesktopQuestion
            saved
            onYes={() => {
              answered();
              set({ on: true });
            }}
            onNo={answered}
          />,
          document.body,
        )}
    </>
  );
}
