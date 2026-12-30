import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AWAY_MS, animated } from './motion';

/**
 * Shows its children, and for {@link AWAY_MS} after there are none, the last ones: out of the layout, fading, out of
 * reach (the leaving moves of design/detail: answer.*). At once for a person who wants no motion.
 */
export function FadeAway({ children }: Readonly<{ children: ReactNode }>) {
  const shown = Boolean(children);
  const last = useRef(children);
  if (shown) last.current = children;
  const [was, setWas] = useState({ shown, away: false });
  // said while rendering, so that what leaves is not gone for one frame first
  if (was.shown !== shown) setWas({ shown, away: !shown && animated() });
  useEffect(() => {
    if (!was.away) return;
    const timer = setTimeout(() => setWas((now) => ({ ...now, away: false })), AWAY_MS);
    return () => clearTimeout(timer);
  }, [was.away]);

  if (!shown && !was.away) return null;
  return (
    <div
      className={shown ? 'as-here' : 'as-away'}
      aria-hidden={shown ? undefined : true}
      {...(!shown && { inert: '' })}
    >
      <div>{shown ? children : last.current}</div>
    </div>
  );
}
