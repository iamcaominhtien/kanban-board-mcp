/** The panel over a layout Claude proposed: what changed, and keep it or not. Escape is "Put back". */
import { useEffect, useRef } from 'react';
import type { Box } from '../layout';

/** The panel over a proposed layout: what changed, and keep it or not. */
export function Preview(props: { box: Box; note: string; onKeep: () => void; onPutBack: () => void }) {
  const { box, note, onKeep, onPutBack } = props;
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);
  const back = useRef(onPutBack);
  back.current = onPutBack;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && back.current();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <output className="panel preview" style={{ left: Math.round((box.width - 720) / 2) }}>
      <p>
        <b>Preview</b>
        {note || "Claude's layout for your wish."}
      </p>
      <span className="btns">
        <button type="button" className="bt bt-sand" onClick={onPutBack}>
          Put back
        </button>
        <button ref={keep} type="button" className="bt" onClick={onKeep}>
          Keep
        </button>
      </span>
    </output>
  );
}
