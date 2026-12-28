/** The pieces of a question card (design/detail/parts.js): head, lines, options, own words and the last line. */
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { Question, QuestionOption } from '../../../types/questions';
import { OutsideAvatar } from '../../outside/OutsideName';
import { LineIcon, type LineIconName } from '../../ui/LineIcon';
import { AiAvatar, useAiBoardState } from '../aiUi';
import css from './questionCard.module.css';
import { useFocusOnShow } from './steady';
import { askerName, whenLine, WENT_ON_ALREADY } from './words';

/** The class names that apply, in one string. */
const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Who asks, about which ticket and since when, and whether the work waits. */
export function Head({ question, done, justNow }: { question: Question; done?: boolean; justNow?: boolean }) {
  const { members } = useAiBoardState();
  const member = members.get(question.asker.memberId ?? '');
  const canWait = question.level === 'can_wait';
  return (
    <div className={css.head}>
      <span aria-hidden="true">
        {question.asker.kind === 'outside' ? <OutsideAvatar /> : <AiAvatar color={member?.color} size={30} />}
      </span>
      <div className={css.grow}>
        <div className={css.who}>{askerName(question)}</div>
        <div className={css.when}>{whenLine(question, justNow)}</div>
      </div>
      {!done && (
        <span className={`${css.chip} ${canWait ? css.chipPlain : css.chipWarn}`}>
          {canWait ? 'Can wait' : 'Stops the work'}
        </span>
      )}
    </div>
  );
}

/** One line that says what happened: an alert when something failed, else a status. */
export function Note({
  tone,
  icon,
  action,
  children,
}: {
  tone?: 'bad' | 'warn';
  icon?: LineIconName;
  action?: ReactNode;
  children: ReactNode;
}) {
  const inner = (
    <>
      <LineIcon name={icon ?? (tone ? 'warning' : 'clock')} size={13} />
      <span className={css.grow}>{children}</span>
      {action}
    </>
  );
  const className = classes(css.note, tone && css[tone]);
  if (tone === 'bad')
    return (
      <div className={className} role="alert">
        {inner}
      </div>
    );
  return <output className={className}>{inner}</output>;
}

/** The link that does a failed action again; it takes the focus. `sends`: it sends an answer. */
export function TryAgain({ onClick, sends }: { onClick: () => void; sends?: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusOnShow(button, true);
  return (
    // the person's answer did not arrive: the way to send it again is where the keyboard is
    <button ref={button} type="button" className={css.link} onClick={onClick} data-sends={sends || undefined}>
      Try again
    </button>
  );
}

function OptionButton({
  option,
  chosen,
  why,
  onPick,
}: {
  option: QuestionOption;
  chosen: boolean;
  why: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      className={classes(css.option, chosen && css.chosen)}
      data-option={option.key}
      aria-disabled={why ? true : undefined}
      title={why || undefined}
      onClick={why ? undefined : onPick}
    >
      <span className={css.grow}>
        <span className={css.optionName}>
          <span>{option.label}</span>
          {option.suggested && <span className={`${css.chip} ${css.chipOk}`}>Suggested</span>}
        </span>
        {option.cost && <span className={css.cost}>{option.cost}</span>}
      </span>
    </button>
  );
}

/** The options as buttons. `off` says why none can be pressed; `taken` is the one the work went on with. */
export function Options({
  options,
  chosen,
  taken,
  off,
  dim,
  onPick,
}: {
  options: QuestionOption[];
  chosen?: string;
  taken?: string;
  off?: string;
  dim?: boolean;
  onPick: (option: QuestionOption) => void;
}) {
  if (!options.length) return null;
  return (
    <div className={classes(css.options, dim && css.dim)}>
      {options.map((o) => (
        <OptionButton
          key={o.key}
          option={o}
          chosen={o.key === chosen || o.key === taken}
          why={off || (o.key === taken ? WENT_ON_ALREADY : '')}
          onPick={() => onPick(o)}
        />
      ))}
    </div>
  );
}

/** The field for an answer in own words: Enter or Send sends it, Esc empties it. */
export function OwnWords({
  text,
  off,
  label,
  onText,
  onSend,
}: {
  text: string;
  off?: string;
  label: string;
  onText: (text: string) => void;
  onSend: () => void;
}) {
  const why = off || (text.trim() ? '' : 'Type an answer first');
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter that ends a Vietnamese or Japanese composition is not "send"
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!why) onSend();
    } else if (e.key === 'Escape' && text) {
      e.stopPropagation();
      onText('');
    }
  };
  return (
    <div className={css.own}>
      <div className={css.grow}>
        <label className={css.label}>
          {label}
          <input
            className={css.field}
            placeholder="Type an answer…"
            value={text}
            maxLength={8000}
            readOnly={!!off}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={key}
          />
        </label>
      </div>
      <button
        type="button"
        className={`${css.button} ${css.primary}`}
        data-sends
        aria-disabled={why ? true : undefined}
        title={why || undefined}
        onClick={why ? undefined : onSend}
      >
        Send
      </button>
    </div>
  );
}

/** A short statement with its icon, in the last line of a card. */
export function Said({ icon, children }: { icon: LineIconName; children: ReactNode }) {
  return (
    <span className={css.said}>
      <LineIcon name={icon} size={13} />
      <span>{children}</span>
    </span>
  );
}

/** The last line of a card whose answer is on its way. */
export function Sending() {
  return (
    <div className={css.foot}>
      <span className={css.spin} aria-hidden="true" />
      <output>Sending</output>
    </div>
  );
}

/** The answer that counts, with a line above it and one under it. */
export function Answered({
  lead,
  words,
  icon,
  action,
  line,
}: {
  lead: string;
  words: string;
  icon?: LineIconName;
  action?: ReactNode;
  line?: string;
}) {
  return (
    <>
      <div className={css.sent}>
        <LineIcon name={icon ?? 'check'} size={16} />
        <span className={css.grow}>
          <span className={css.when}>{lead}</span>
          <br />
          {words}
        </span>
        {action}
      </div>
      {line && <div className={css.foot}>{line}</div>}
    </>
  );
}

/** A ring that empties over the ten seconds. */
function Ring({ left }: { left: number }) {
  return (
    <svg
      className={css.ring}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" opacity=".2" />
      <circle
        cx="12"
        cy="12"
        r="9.5"
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - left / 10}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

function UndoButton({ onUndo, focus }: { onUndo: () => void; focus?: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusOnShow(button, !!focus);
  return (
    <button ref={button} type="button" className={`${css.button} ${css.undo}`} onClick={onUndo}>
      <LineIcon name="undo" size={13} />
      <span>Undo</span>
    </button>
  );
}

/** The ten seconds: "Sent in 7 s · Undo", "Taking it back", then "Sent". */
export function TenSeconds({
  words,
  left,
  undoing,
  onUndo,
  focus,
  line,
  onItsWay,
}: {
  words: string;
  /** Seconds left; 0: the ten seconds are over. */
  left: number;
  /** The ten seconds are over and the board has not sent it yet. */
  onItsWay?: boolean;
  undoing: boolean;
  onUndo: () => void;
  /** The person has just answered here: Undo takes the focus. */
  focus?: boolean;
  line?: string;
}) {
  const counting = left > 0 && !undoing;
  const sending = !counting && !undoing && !!onItsWay;
  let status = 'Sent';
  if (undoing) status = 'Taking it back';
  else if (counting) status = `Sent in ${left} s`;
  else if (sending) status = 'Sending';
  return (
    <>
      <div className={css.sent}>
        {counting && <Ring left={left} />}
        {(undoing || sending) && <span className={css.spin} aria-hidden="true" />}
        {!counting && !undoing && !sending && <LineIcon name="check" size={16} />}
        <span className={css.grow}>
          <span>{words}</span>
          <output className={css.line}>{status}</output>
        </span>
        {counting && <UndoButton onUndo={onUndo} focus={focus} />}
      </div>
      {line && <div className={css.foot}>{line}</div>}
    </>
  );
}
