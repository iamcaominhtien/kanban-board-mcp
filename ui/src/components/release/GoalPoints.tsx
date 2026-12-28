/** The points the PM cannot decide: a question with its answers, or words of one's own (`goal.point.*`). */
import { useEffect, useRef, useState } from 'react';
import { Button, Note, TextLink } from '../ai/release/releaseParts';
import type { GoalPoint } from '../../types/aiReleases';
import { COULD_NOT_ANSWER } from './goalLogic';
import type { GoalActions } from './useGoal';

type Pick = { option: string } | { text: string };

interface PointCardProps {
  point: GoalPoint;
  number: number;
  /** Nothing can be picked: offline, or no right to change. */
  off: boolean;
  actions: GoalActions;
}

/** One point: its question, the answers, and a field for words of one's own. */
export function PointCard({ point, number, off, actions }: Readonly<PointCardProps>) {
  const [own, setOwn] = useState('');
  const [sending, setSending] = useState<Pick | null>(null);
  const [trouble, setTrouble] = useState<{ said: string | null; again: () => void } | null>(null);
  // where the focus goes after what was just done in this window, once
  const [focusNext, setFocusNext] = useState<'first' | 'change' | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const { answer } = point;
  const answered = answer !== null;

  const run = async (call: () => ReturnType<GoalActions['reopen']>, again: () => void) => {
    setTrouble(null);
    const saved = await call();
    if (!saved.ok) setTrouble({ said: saved.said, again });
    return saved.ok;
  };
  const pick = async (choice: Pick) => {
    if (sending || answered || off) return;
    setSending(choice);
    const ok = await run(
      () => actions.answer(point.id, choice),
      () => void pick(choice),
    );
    setSending(null);
    if (!ok) return;
    setOwn('');
    setFocusNext('change');
  };
  const change = async () => {
    const ok = await run(
      () => actions.reopen(point.id),
      () => void change(),
    );
    if (ok) setFocusNext('first');
  };

  useEffect(() => {
    let target = null;
    if (focusNext === 'first' && !answered) target = first;
    if (focusNext === 'change' && answered) target = changeButton;
    if (!target?.current) return;
    target.current.focus();
    setFocusNext(null);
  }, [focusNext, answered]);

  const chosen = (key: string) =>
    answer?.key === key || (sending !== null && 'option' in sending && sending.option === key);
  const locked = off || answered || sending !== null;
  const sendWhy = own.trim() ? null : 'Type an answer first';

  return (
    <section className={`gl-point${focusNext ? ' gl-point-changed' : ''}`} aria-label={`Point ${number}`}>
      <h3>{point.text}</h3>
      <div className="gl-options">
        {point.options.map((option, i) => (
          <button
            key={option.key}
            type="button"
            className={`gl-option${chosen(option.key) ? ' is-chosen' : ''}`}
            aria-pressed={chosen(option.key)}
            aria-disabled={locked || undefined}
            ref={i === 0 ? first : undefined}
            onClick={() => void pick({ option: option.key })}
          >
            <span>
              <span className="gl-option-name">
                {option.label}
                {option.suggested && <span className="rl-chip rl-chip-ok">Suggested</span>}
              </span>
              {option.cost && <span className="gl-option-cost">{option.cost}</span>}
            </span>
          </button>
        ))}
      </div>
      {answer && answer.key === null && <p className="gl-answer">{answer.text}</p>}
      {sending && (
        <output className="gl-working">
          <span className="ck-spin" />
          Saving
        </output>
      )}
      {trouble && (
        <Note
          tone="bad"
          action={
            trouble.said === null && (
              <TextLink focus onClick={trouble.again}>
                Try again
              </TextLink>
            )
          }
        >
          {trouble.said ?? COULD_NOT_ANSWER}
        </Note>
      )}
      {answered && !off && (
        <div>
          <button
            type="button"
            className="rl-link"
            aria-label={`Change the answer of point ${number}`}
            ref={changeButton}
            onClick={() => void change()}
          >
            Change
          </button>
        </div>
      )}
      {!answered && (
        <form
          className="gl-own"
          onSubmit={(e) => {
            e.preventDefault();
            if (!sendWhy) void pick({ text: own.trim() });
          }}
        >
          <label className="gl-own-label">
            Or answer in your own words
            <input
              className="rl-field"
              placeholder="Type an answer…"
              value={own}
              readOnly={locked}
              onChange={(e) => setOwn(e.target.value)}
            />
          </label>
          <Button primary submit why={off ? 'Not to be answered now' : sendWhy}>
            Send
          </Button>
        </form>
      )}
    </section>
  );
}
