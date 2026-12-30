/**
 * What a window of "Show numbers" draws (`desktop/home-numbers.js`): one big number in the corner of its screen, which
 * fades after three seconds (`design/detail/screens.html`, state `list.numbers`).
 */
import { useEffect, useState } from 'react';
import './assets/fonts/fonts.css';
import './tokens.css';
import './screen-number.css';
import { useNoSplash } from './desk';

/** How long the number stands (`SHOWN_MS` of `desktop/home-numbers.js`, which closes the window after the fade). */
const SHOWN_MS = 3000;

/** The card with the screen's number, on a see-through page. */
export function ScreenNumber({ number, until }: { number: string; until?: number }) {
  const [gone, setGone] = useState(false);
  useNoSplash();
  useEffect(() => {
    // the window is see-through: nothing but the card may paint it
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    // the app closes the window at its own time, which began before this page was up
    const left = until ? Math.max(0, until - Date.now()) : SHOWN_MS;
    const timer = setTimeout(() => setGone(true), left);
    return () => clearTimeout(timer);
  }, [until]);
  return (
    <div className="desk desk-number">
      <span className={gone ? 'screen-num gone' : 'screen-num'}>{number}</span>
    </div>
  );
}
