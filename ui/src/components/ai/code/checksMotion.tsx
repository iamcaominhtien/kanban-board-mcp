/**
 * The moves of the Checks section (design/detail/states.json). Only a change moves: what a ticket opens with is there
 * at once, and with reduced motion every new state is.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react';

/** Whether something may be kept on the page until its move has ended. */
const moves = () =>
  typeof document.getAnimations === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Whether the value has changed since this part came on the screen. */
export function useChanged(value: string): boolean {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && value !== first) setChanged(true);
  return changed;
}

/** A part that opens and closes: its height and its opacity, 180 ms. */
export function Fold({ show, children }: Readonly<{ show: boolean; children: ReactNode }>) {
  const [was, setWas] = useState(show);
  const [phase, setPhase] = useState<'still' | 'in' | 'out'>('still');
  const [kept, setKept] = useState(children);
  if (show !== was) {
    setWas(show);
    const leaving = moves() ? 'out' : 'still';
    setPhase(show ? 'in' : leaving);
  }
  // what leaves shows what it showed last
  useLayoutEffect(() => {
    if (show) setKept(children);
  }, [show, children]);
  if (!show && phase !== 'out') return null;
  return (
    <div
      className={`ck-fold ck-fold-${phase}`}
      aria-hidden={show ? undefined : true}
      // what is leaving takes no click and no focus (React 18 knows no `inert` property)
      {...(show ? {} : ({ inert: '' } as object))}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) setPhase('still');
      }}
    >
      <div>{show ? children : kept}</div>
    </div>
  );
}

/** What the section showed last, fading away over what has taken its place. */
export function Leaving({ children }: Readonly<{ children: ReactNode }>) {
  const [gone, setGone] = useState(() => !moves());
  if (gone) return null;
  return (
    <div className="ck-leaving" aria-hidden="true" onAnimationEnd={() => setGone(true)}>
      {children}
    </div>
  );
}
