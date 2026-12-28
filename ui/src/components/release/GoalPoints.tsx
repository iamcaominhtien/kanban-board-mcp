/** The points the PM cannot decide: a question with its answers, or words of one's own (`goal.point.*`). */
import { useEffect, useRef, useState } from 'react';
import type { PointPick } from '../../api/aiReleases';
import { Button, Note, TextLink } from '../ai/release/releaseParts';
import type { GoalPoint } from '../../types/aiReleases';
import { COULD_NOT_ANSWER } from './goalLogic';
import { mayTakeFocus } from './GoalEditor';
import type { GoalActions } from './useGoal';
import { useKept } from './useKept';

/**
 * Words typed at a point and not sent, by the point's id, with the question they were typed for. `settled`: the person
 * has picked another answer beside them, in this window.
 */
type Unsent = Record<string, { question: string; text: string; settled?: true }>;

const NOTHING_TYPED: Unsent = {};

const hasUnsent = (all: Unsent) => Object.values(all).some(({ text, settled }) => text.trim() && !settled);

const useUnsent = (releaseKey: string) => useKept<Unsent>(`${releaseKey}/own`, NOTHING_TYPED, hasUnsent);

/** Once the release is approved no point takes an answer: words left at one are kept, and hold nobody back. */
export function useSettledWords(releaseKey: string, draft: boolean) {
  const [unsent, setUnsent] = useUnsent(releaseKey);
  useEffect(() => {
    if (draft || !hasUnsent(unsent)) return;
    setUnsent((all) =>
      Object.fromEntries(Object.entries(all).map(([id, words]) => [id, { ...words, settled: true as const }])),
    );
  }, [draft, unsent, setUnsent]);
}

/** Words that were typed for a question the PM does not ask any more: they stay until the person lets them go. */
export function LeftWords({ releaseKey, points }: Readonly<{ releaseKey: string; points: GoalPoint[] }>) {
  const [unsent, setUnsent] = useUnsent(releaseKey);
  const left = Object.entries(unsent).filter(([id, { text }]) => text.trim() && !points.some((p) => p.id === id));
  return left.map(([id, { question, text }]) => (
    <Note key={id} action={<TextLink onClick={() => setUnsent(({ [id]: _, ...rest }) => rest)}>Clear</TextLink>}>
      The PM no longer asks “{question}” Your words were: “{text}”
    </Note>
  ));
}

interface PointCardProps {
  releaseKey: string;
  point: GoalPoint;
  number: number;
  /** Nothing can be picked: offline, or no right to change. */
  off: boolean;
  actions: GoalActions;
}

/** One point: its question, the answers, and a field for words of one's own. */
export function PointCard({ releaseKey, point, number, off, actions }: Readonly<PointCardProps>) {
  const [unsent, setUnsent] = useUnsent(releaseKey);
  const own = unsent[point.id]?.text ?? '';
  const setOwn = (change: (now: string) => string) =>
    setUnsent((all) => ({ ...all, [point.id]: { question: point.text, text: change(all[point.id]?.text ?? '') } }));
  const [sending, setSending] = useState<PointPick | null>(null);
  const [trouble, setTrouble] = useState<{ said: string | null; again: () => void } | null>(null);
  // where the focus goes after what was just done in this window, once
  const [focusNext, setFocusNext] = useState<'first' | 'change' | 'own' | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const ownField = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);
  const inOwn = useRef(false);
  const { answer } = point;
  const answered = answer !== null;

  const run = async (call: () => ReturnType<GoalActions['reopen']>, again: () => void) => {
    setTrouble(null);
    const saved = await call();
    if (!saved.ok) setTrouble({ said: saved.said, again });
    return saved;
  };
  const pick = async (choice: PointPick) => {
    if (sending || answered || off) return;
    setSending(choice);
    const saved = await run(
      () => actions.answer(point.id, choice),
      () => void pick(choice),
    );
    setSending(null);
    if (!saved.ok) {
      // the field was away while its words were sent; "Try again" takes the focus itself
      if ('text' in choice && saved.said !== null) setFocusNext('own');
      return;
    }
    // what was sent is kept now; words typed beside a picked answer come back with "Change"
    if ('text' in choice) setOwn((now) => (now.trim() === choice.text ? '' : now));
    else setUnsent((all) => (all[point.id] ? { ...all, [point.id]: { ...all[point.id], settled: true } } : all));
    setFocusNext('change');
  };
  const change = async () => {
    if (!answer) return;
    const saved = await run(
      () => actions.reopen(point.id, answer.at),
      () => void change(),
    );
    if (!saved.ok) return;
    // an answer in one's own words is there to be changed, not to be typed again
    setOwn((now) => (answer.key === null && !now ? answer.text : now));
    setFocusNext('first');
  };

  useEffect(() => {
    let target = null;
    if (focusNext === 'first' && !answered) target = first;
    if (focusNext === 'own' && !answered) target = ownField;
    // somebody else's answer may stand there by now
    if ((focusNext === 'change' || focusNext === 'own') && answered) target = changeButton;
    if (!target?.current) return;
    // the person may be typing somewhere else by now
    if (mayTakeFocus(card.current)) target.current.focus();
    setFocusNext(null);
  }, [focusNext, answered]);
  useEffect(() => {
    // somebody else's answer took the field away from under the person
    if (!answered || !inOwn.current) return;
    inOwn.current = false;
    if (document.activeElement === document.body) changeButton.current?.focus();
  }, [answered]);

  const chosen = (key: string) =>
    answer?.key === key || (sending !== null && 'option' in sending && sending.option === key);
  const locked = off || answered || sending !== null;
  const sendWhy = own.trim() ? null : 'Type an answer first';

  return (
    <section className={`gl-point${focusNext ? ' gl-point-changed' : ''}`} aria-label={`Point ${number}`} ref={card}>
      <h3>{point.text}</h3>
      <div className="gl-options">
        {point.options.map((option, i) => (
          <button
            key={option.key}
            type="button"
            className={['gl-option', chosen(option.key) && 'is-chosen', (off || sending) && 'is-off']
              .filter(Boolean)
              .join(' ')}
            aria-pressed={chosen(option.key)}
            aria-disabled={locked || undefined}
            ref={i === 0 ? first : undefined}
            onClick={() => void pick({ option: option.key, label: option.label, question: point.text })}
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
      {answer?.key === null && <p className="gl-answer">{answer.text}</p>}
      {answered && own.trim() && own.trim() !== answer.text && !unsent[point.id]?.settled && (
        <Note action={<TextLink onClick={() => setOwn(() => '')}>Clear</TextLink>}>
          Your words were not sent: “{own.trim()}”
        </Note>
      )}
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
      {!answered && !sending && (
        <form
          className="gl-own"
          onSubmit={(e) => {
            e.preventDefault();
            if (!sendWhy) void pick({ text: own.trim(), question: point.text });
          }}
        >
          <label className="gl-own-label">
            Or answer in your own words
            <input
              className="rl-field"
              ref={ownField}
              placeholder="Type an answer…"
              value={own}
              readOnly={off}
              onFocus={() => {
                inOwn.current = true;
              }}
              onBlur={(e) => {
                // a field that goes away names no next place
                if (e.relatedTarget) inOwn.current = false;
              }}
              onChange={(e) => {
                const { value } = e.target;
                setOwn(() => value);
              }}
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
