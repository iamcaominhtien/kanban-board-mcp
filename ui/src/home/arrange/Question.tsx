/** "Which ticket?" or "Which column?" with its answers; the first one has the focus. */
import { useEffect, useRef } from 'react';
import type { Choice } from './choices';

/** A question and its answers as buttons. */
export function Question({
  words,
  choices,
  onChoose,
  className,
}: {
  words: string;
  choices: Choice[];
  onChoose: (choice: Choice) => void;
  className: string;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  return (
    <output className={className}>
      <span className="grow">{words}</span>
      {choices.map((choice, i) => (
        <button
          key={choice.words}
          ref={i === 0 ? first : undefined}
          type="button"
          className="bt bt-sand"
          onClick={() => onChoose(choice)}
        >
          {choice.words}
        </button>
      ))}
    </output>
  );
}
