/**
 * The one line of a screen nobody has set up, over the painting (`design/detail/screens.html`, `screens.first.*`), and
 * the line that says a screen's setup has come back.
 */
import { useEffect, useRef, useState } from 'react';
import type { ScreenSetup, ScreensView } from '../../desktop/screens';
import { nameOf } from './names';
import './screens.css';

/** How long the line of a new screen stands. */
export const HELLO_MS = 60_000;
/** How long "Its setup is back." stands. */
const BACK_MS = 8000;

/** True for `ms`, then false; `ms` of `null` never ends. */
function useFor(ms: number | null): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (ms === null) return undefined;
    const timer = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return on;
}

interface Props {
  view: ScreensView;
  screen: ScreenSetup;
  /** How far the line stands from the bottom beyond its usual place, past the system's panel; in the page's pixels. */
  inset: number;
  /** Settings is open over the painting. */
  settings: boolean;
  onSetUp: () => void;
  onAnswer: (yes: boolean) => void;
}

/** The line of a new screen: "Set up this screen", or "Is this Screen 2?" with its two answers. */
export function NewScreen({ view, screen, inset, settings, onSetUp, onAnswer }: Props) {
  const asked = view.screens.find((s) => s.key === screen.ask);
  // alone, the line stays: there is no other screen to set this one up from
  const only = view.screens.filter((s) => s.connected).length === 1;
  const [pressed, setPressed] = useState(false);
  // once: a page loaded again does not say it again
  const [due] = useState(() => only || !screen.hello_shown);
  const [refused, setRefused] = useState(false);
  const inTime = useFor(only ? null : HELLO_MS);
  const hello = !pressed && (refused || (due && inTime));
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    window.electronAPI?.homeScreens?.helloShown();
  }, []);
  // "Yes" has the focus while the question is asked
  const question = !settings && Boolean(asked);
  useEffect(() => {
    if (question) yes.current?.focus();
  }, [question]);
  if (settings) return null;
  const style = { bottom: `calc(var(--space-30) + ${inset}px)` };
  if (asked) {
    return (
      <output className="hello hello-screen" style={style}>
        <span>{`Is this ${nameOf(asked, view.screens)}?`}</span>
        <button ref={yes} type="button" onClick={() => onAnswer(true)}>
          Yes
        </button>
        <button
          type="button"
          onClick={() => {
            setRefused(true);
            onAnswer(false);
          }}
        >
          No
        </button>
      </output>
    );
  }
  if (!hello) return <output className="sr">This screen shows the painting only</output>;
  return (
    <output className="hello hello-screen" style={style}>
      <span>New screen</span>
      <button
        type="button"
        onClick={() => {
          setPressed(true);
          onSetUp();
        }}
      >
        Set up this screen
      </button>
    </output>
  );
}

/** "Its setup is back.", after "Yes". */
export function SetupBack() {
  return useFor(BACK_MS) ? <output className="hello hello-news is-middle">Its setup is back.</output> : null;
}
