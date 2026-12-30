/** One part of the lock screen, so that it can come and go as a whole (`design/detail/states.json`). */
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useLeave } from '../useLeave';

/** A wrapper named `name` that leaves a fading copy behind when it goes. */
export function Layer({ name, style, children }: { name: string; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLeave(ref);
  return (
    <div ref={ref} className={name} style={style}>
      {children}
    </div>
  );
}
