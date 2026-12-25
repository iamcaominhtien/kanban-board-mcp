/** The fields of the Properties tab. Each shows one value, or "Mixed" when what is selected differs. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ShellIcon, type ShellIconName } from '../shell/ShellIcon';
import { useRemembered } from '../shell/prefs';
import { composing } from '../shell/names';
import type { OneStep } from '../edit/parts';
import shell from '../shell/Shell.module.css';
import styles from './Props.module.css';

/** What a field shows when the selected things differ. */
export const MIXED = Symbol('mixed');
/** One value for all, `MIXED`, or `null` for none. */
export type Shown<T = string> = T | typeof MIXED | null;

/** A group of fields that opens and closes; which ones are open is remembered on this computer. */
export function Group({
  name,
  closed,
  end,
  onHead,
  forceOpen,
  children,
}: {
  name: string;
  /** Closed until somebody opens it. */
  closed?: boolean;
  /** A control at the right end of the heading while the group is closed. */
  end?: ReactNode;
  /** Used in place of opening it here. */
  onHead?: () => void;
  forceOpen?: boolean;
  children?: ReactNode;
}) {
  const [kept, setKept] = useRemembered<'open' | 'closed' | 'first'>(
    `group-${name.toLowerCase().replace(/\s+/g, '-')}`,
    'first',
  );
  const open = !onHead && (forceOpen || (kept === 'first' ? !closed : kept === 'open'));
  return (
    <section className={styles.group} aria-label={name} data-group={name}>
      <div className={styles.groupHead}>
        <button
          type="button"
          className={styles.heading}
          aria-expanded={open}
          onClick={() => {
            if (onHead) setKept('open');
            else setKept(open ? 'closed' : 'open');
            onHead?.();
          }}
        >
          <ShellIcon name={open ? 'down' : 'right'} size={14} />
          <span className={styles.grow}>{name}</span>
        </button>
        {!open && end}
      </div>
      {open && <div className={styles.body}>{children}</div>}
    </section>
  );
}

const say = (v: number) => String(Math.round(v * 100) / 100);

/** A number read from what was typed: `46`, `46px`, `1,5`. */
export function readNumber(words: string): number | null {
  const m = /^\s*([-+−]?\d*[.,]?\d+)\s*(?:px)?\s*$/i.exec(words);
  return m ? Number(m[1].replace(',', '.').replace('−', '-')) : null;
}

/**
 * A field for a number. Up and Down change it by `by`, with Shift ten times that. What cannot be used leaves the old
 * value and says what to type.
 */
export function NumberField({
  label,
  value,
  onSet,
  least = -Infinity,
  most = Infinity,
  by = 1,
  off,
  bad: badWords = 'Type a number, such as 46.',
  onBad,
  empty,
  unit = '',
  testId,
}: {
  label: string;
  value: Shown<number>;
  /** A new value. Those of one row of key presses come with the same `step`, so that one undo takes them back. */
  onSet: (n: number, step: OneStep) => void;
  least?: number;
  most?: number;
  by?: number;
  /** Greyed. */
  off?: boolean;
  bad?: string;
  /** Tells the row it stands in, which then says it under all of its fields. */
  onBad?: (words: string | null) => void;
  /** Said in the empty field. */
  empty?: string;
  /** Shown after the number; it may be typed or left out. */
  unit?: string;
  testId?: string;
}) {
  const shown = typeof value === 'number' ? say(value) + unit : '';
  const [typed, setTyped] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const step = useRef<OneStep>({});
  const mark = (on: boolean) => {
    setBad(on);
    onBad?.(on ? badWords : null);
  };
  const id = useId();
  const keep = () => {
    if (typed === null || typed.trim() === shown) {
      setTyped(null);
      mark(false);
      return;
    }
    // an emptied "Mixed" field was only looked at
    if (!typed.trim() && value === MIXED) return setTyped(null);
    const n = readNumber(unit ? typed.replace(unit, '') : typed);
    if (n === null) return mark(true);
    mark(false);
    setTyped(null);
    const next = Math.min(most, Math.max(least, n));
    if (next !== value) onSet(next, {});
  };
  return (
    <div className={styles.label}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className={`${styles.field} ${bad ? styles.bad : ''}`}
        value={typed ?? shown}
        placeholder={value === MIXED ? 'Mixed' : empty}
        inputMode="decimal"
        autoComplete="off"
        disabled={off}
        aria-invalid={bad || undefined}
        aria-describedby={bad && !onBad ? `${id}-bad` : undefined}
        onFocus={(e) => {
          step.current = {};
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setTyped(e.target.value);
          if (bad) mark(false);
        }}
        onBlur={keep}
        onKeyDown={(e) => {
          if (composing(e.nativeEvent)) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            keep();
          } else if (e.key === 'Escape') {
            if (typed === null && e.currentTarget.closest('[data-pop]')) return;
            e.preventDefault();
            e.stopPropagation();
            mark(false);
            if (typed === null) e.currentTarget.blur();
            setTyped(null);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const from = typed === null ? value : readNumber(unit ? typed.replace(unit, '') : typed);
            if (typeof from !== 'number') return;
            const next = from + by * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
            setTyped(null);
            mark(false);
            onSet(Math.min(most, Math.max(least, Math.round(next * 100) / 100)), step.current);
          }
        }}
        data-untyped={typed === null || undefined}
        data-testid={testId}
      />
      {bad && !onBad && (
        <span id={`${id}-bad`} className={styles.badWords} role="alert">
          {badWords}
        </span>
      )}
    </div>
  );
}

/** Fields side by side, with what is wrong in one of them said under the row. */
export function Pair({ children }: { children: (bad: (words: string | null) => void) => ReactNode }) {
  const [words, setWords] = useState<string | null>(null);
  return (
    <>
      <div className={styles.two}>{children(setWords)}</div>
      {words && (
        <span className={styles.badWords} role="alert">
          {words}
        </span>
      )}
    </>
  );
}

/** A field for words. With `live` every letter is a change, all of them one undo step. */
export function WordsField({
  label,
  value,
  onSet,
  live,
  many,
  empty,
  check,
  after,
  testId,
}: {
  label: string;
  value: string;
  onSet: (words: string, step: OneStep) => void;
  live?: boolean;
  /** More than one line. */
  many?: boolean;
  empty?: string;
  /** What is wrong with the words, if anything: they are then not used. */
  check?: (words: string) => string | null;
  /** Said under the field. */
  after?: string;
  testId?: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const step = useRef<OneStep>({});
  const first = useRef(value);
  const id = useId();
  const keep = () => {
    if (typed === null) return;
    const no = check?.(typed) ?? null;
    setBad(no);
    if (no) return;
    setTyped(null);
    if (!live && typed !== value) onSet(typed, {});
  };
  const props = {
    id,
    className: `${styles.field} ${bad ? styles.bad : ''}`,
    value: typed ?? value,
    placeholder: empty,
    autoComplete: 'off',
    'aria-invalid': bad ? true : undefined,
    onFocus: () => {
      step.current = {};
      first.current = value;
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setTyped(e.target.value);
      setBad(null);
      if (live) onSet(e.target.value, step.current);
    },
    onBlur: keep,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (composing(e.nativeEvent)) return;
      if (e.key === 'Enter' && !(many && e.shiftKey)) {
        e.preventDefault();
        keep();
      } else if (e.key === 'Escape') {
        if (typed === null && e.currentTarget.closest('[data-pop]')) return; // it closes the card
        e.preventDefault();
        e.stopPropagation();
        if (typed === null) e.currentTarget.blur();
        else if (live && typed !== first.current) onSet(first.current, step.current);
        setTyped(null);
        setBad(null);
      }
    },
    'data-untyped': typed === null || undefined,
    'data-testid': testId,
  };
  return (
    <div className={styles.label}>
      <label htmlFor={id}>{label}</label>
      {many ? <textarea {...props} /> : <input {...props} />}
      {bad ? (
        <span className={styles.badWords} role="alert">
          {bad}
        </span>
      ) : (
        after && <span className={styles.muted}>{after}</span>
      )}
    </div>
  );
}

/** A field that is chosen from a list. A value the list has not is shown as it is. */
export function PickField({
  label,
  hideLabel,
  value,
  choices,
  onSet,
  off,
  testId,
}: {
  label: string;
  hideLabel?: boolean;
  value: Shown;
  choices: { id: string; label: string }[];
  onSet: (id: string) => void;
  off?: boolean;
  testId?: string;
}) {
  const id = useId();
  const known = typeof value === 'string' && choices.some((c) => c.id === value);
  const field = (
    <span className={styles.pick}>
      <select
        id={id}
        aria-label={hideLabel ? label : undefined}
        className={`${styles.field} ${value === MIXED ? styles.mixed : ''}`}
        value={value === MIXED ? '\u0000mixed' : (value ?? '')}
        disabled={off}
        onChange={(e) => onSet(e.target.value)}
        data-testid={testId}
      >
        {value === MIXED && (
          <option value={'\u0000mixed'} disabled>
            Mixed
          </option>
        )}
        {!known && value !== MIXED && <option value={value ?? ''}>{value || '—'}</option>}
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <ShellIcon name="down" size={14} />
    </span>
  );
  if (hideLabel) return field;
  return (
    <div className={styles.label}>
      <label htmlFor={id}>{label}</label>
      {field}
    </div>
  );
}

/** A few choices side by side, one of them on. */
export function Segments<T extends string>({
  label,
  hideLabel,
  value,
  choices,
  onSet,
}: {
  label: string;
  hideLabel?: boolean;
  value: Shown<T>;
  choices: { id: T; label: string; icon?: ShellIconName; keys?: string; off?: string }[];
  onSet: (id: T) => void;
}) {
  return (
    <div className={styles.label}>
      {!hideLabel && <span>{label}</span>}
      <div className={styles.segments} role="group" aria-label={label}>
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            className={styles.segment}
            aria-pressed={value === c.id}
            aria-label={c.icon ? c.label : undefined}
            aria-disabled={c.off ? true : undefined}
            data-hint={c.off ?? (c.icon ? c.label : undefined)}
            data-hint-keys={c.keys}
            onClick={() => !c.off && onSet(c.id)}
          >
            {c.icon ? <ShellIcon name={c.icon} size={14} /> : c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** An on and off switch; for mixed values it stands in the middle, and a click turns all on. */
export function Switch({
  label,
  value,
  onSet,
  testId,
}: {
  label: string;
  value: Shown<boolean>;
  onSet: (on: boolean) => void;
  testId?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = value === MIXED;
  }, [value]);
  return (
    <label className={styles.switchRow}>
      <span>{label}</span>
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        className={styles.switch}
        checked={value === true}
        onChange={(e) => onSet(e.target.checked)}
        data-testid={testId}
      />
    </label>
  );
}

/** A small button of the panel. */
export function Small({
  children,
  icon,
  onClick,
  off,
  testId,
}: {
  children: ReactNode;
  icon?: ShellIconName;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Why it cannot be used now. */
  off?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      className={`${shell.btn} ${styles.small}`}
      aria-disabled={off ? true : undefined}
      data-hint={off}
      onClick={(e) => !off && onClick(e)}
      data-testid={testId}
    >
      {icon && <ShellIcon name={icon} />}
      {children}
    </button>
  );
}
