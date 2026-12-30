/** A row of choices of which one is on: Tab reaches the row, arrows move inside it. */
import type { KeyboardEvent } from 'react';

export interface Segment<T> {
  value: T;
  words: string;
}

interface SegmentsProps<T> {
  name: string;
  value: T;
  options: Segment<T>[];
  off: boolean;
  onChoose: (value: T) => void;
}

const STEPS: Partial<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** A row of choices of which one is taken; the arrows move between them and `off` turns every one off. */
export function Segments<T extends string>({ name, value, options, off, onChoose }: SegmentsProps<T>) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.value === value);
    const to = (at + step + options.length) % options.length;
    onChoose(options[to].value);
    e.currentTarget.parentElement?.querySelectorAll('button')[to]?.focus();
  };
  return (
    <div className="lock-seg" role="radiogroup" aria-label={name}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          disabled={off}
          onClick={() => onChoose(option.value)}
          onKeyDown={onKey}
        >
          {option.words}
        </button>
      ))}
    </div>
  );
}
