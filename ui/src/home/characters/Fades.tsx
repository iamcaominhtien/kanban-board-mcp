/** What is taken off Home fades out instead of vanishing. */
import { useEffect, useState, type ReactNode } from 'react';
import { useCast } from './stage';

const FADE_MS = 180;

/** Keeps what it showed for one fade after it has nothing to show; standing still it is gone at once. */
export function Fades({ children }: { children: ReactNode }) {
  const { movement } = useCast();
  const [last, setLast] = useState(children);
  const gone = !children;
  if (children && last !== children) setLast(children);
  const leaving = gone && Boolean(last) && movement === 'full';
  if (gone && last && movement !== 'full') setLast(null);
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = setTimeout(() => setLast(null), FADE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  if (!gone) return <div className="cast-here">{children}</div>;
  return leaving ? <div className="cast-here cast-gone">{last}</div> : null;
}
