import { useEffect, useRef, useState, type ReactNode } from 'react';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import type { BoardActionKind, HealthConfig, MayChoice, MayKey } from '../../types/assist';
import { toggleNumber } from '../../utils/sorted';
import { LineIcon } from '../ui/LineIcon';
import { PickButton, type Option } from './PickButton';
import { READ_ONLY } from './BoardSuggestions';
import { everyText, fullRoundText, modelText, serverTimeText } from './roundText';
import { alwaysAsks, KINDS, RESTART_ROW } from './suggestionText';

const EVERY = [0, 15, 30, 60, 120, 240];
const MODELS: [HealthConfig['model'], HealthConfig['effort']][] = [
  ['haiku', 'low'],
  ['haiku', 'high'],
  ['sonnet', 'low'],
  ['opus', 'low'],
];
const STUCK = [1, 2, 3, 5, 7, 14, 30];
const WIP = [1, 2, 3, 4, 5, 8, 10];
const MOST = [3, 5, 8, 10, 15, 20];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WRONG_TIME = 'Write a time like 08:00.';

/** A setting whose value is chosen from a list. */
function ListButton({
  name,
  value,
  options,
  current,
  onChoose,
}: {
  name: string;
  value: string;
  options: Option[];
  current: string;
  onChoose: (id: string) => void;
}) {
  return (
    <PickButton
      name={name}
      label={`${name}: ${value}`}
      className="bh-btn bh-list"
      options={options}
      current={current}
      onChoose={onChoose}
    >
      <span>{value}</span>
      <LineIcon name="chevronDown" size={14} />
    </PickButton>
  );
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="bh-switch"
      onClick={() => onChange(!on)}
    >
      <i>
        <b />
      </i>
    </button>
  );
}

function Setting({
  name,
  what,
  more,
  children,
}: {
  name: string;
  what?: string;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="bh-row bh-setting">
      <div className="bh-words">
        <p className="bh-name">{name}</p>
        {what && <p className="bh-muted">{what}</p>}
        {more}
      </div>
      {children}
    </li>
  );
}

/** The days and the time of the full round, saved together. */
function RoundEditor({
  days,
  time,
  onSave,
  onCancel,
}: {
  days: number[];
  time: string;
  onSave: (days: number[], time: string) => void;
  onCancel: () => void;
}) {
  const [chosen, setChosen] = useState(days);
  const [typed, setTyped] = useState(time);
  const save = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const wrong = !TIME.test(typed.trim());

  useEffect(() => save.current?.focus(), []);
  useEffect(() => {
    // Esc anywhere in the editor closes it alone, before the panel hears it
    const node = editor.current;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancel();
    };
    node?.addEventListener('keydown', onKey);
    return () => node?.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const submit = () => {
    if (!wrong) onSave(chosen, typed.trim());
  };
  return (
    <div ref={editor} className="bh-round">
      <div className="bh-round-line">
        {DAYS.map((d, i) => (
          <button
            key={d}
            type="button"
            className="bh-day"
            aria-pressed={chosen.includes(i)}
            onClick={() => setChosen(toggleNumber(chosen, i))}
          >
            {d}
          </button>
        ))}
      </div>
      <label className="bh-round-line">
        <span className="bh-name">Time</span>
        <input
          className="bh-time"
          value={typed}
          aria-invalid={wrong}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
      </label>
      {wrong && (
        <p className="bh-wrong" role="alert">
          {WRONG_TIME}
        </p>
      )}
      <div className="bh-round-line">
        <button ref={save} type="button" className="bh-btn bh-btn-main" aria-disabled={wrong} onClick={submit}>
          Save
        </button>
        <button type="button" className="bh-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

const numberOptions = (values: number[], current: number, text: (n: number) => string): Option[] =>
  [...new Set([...values, current])].sort((a, b) => a - b).map((n) => ({ id: String(n), text: text(n) }));

const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const moreThan = (n: number) => `More than ${n}`;

const CHOICES: [MayChoice, string][] = [
  ['does', 'Does it'],
  ['asks', 'Asks me'],
  ['leaves', 'Leaves it'],
];
const NEVER = 'It can ask you, but never does it by itself';
// stopping a team is never done by itself, so the row does not offer it
const ASK_OR_LEAVE = CHOICES.filter(([id]) => id !== 'does');

const mayKey = (kind: BoardActionKind): MayKey => (kind === 'due_date' ? 'dueDate' : kind);

/** The kinds that can go back to "Asks me" by themselves, as the note about it names them. */
const MANY: Partial<Record<BoardActionKind, string>> = {
  tag: 'tags',
  link: 'links',
  comment: 'comments',
  priority: 'priorities',
};

/** What a choice means, where its name does not say it. */
function mayNote(kind: BoardActionKind, value: MayChoice): string | null {
  if (value === 'leaves') return 'What waits for your yes now stays. Nothing new of this kind comes.';
  if (value === 'does' && kind === 'priority') return 'Only when the board’s own count shows that it is wrong.';
  return null;
}

/** Does it, Asks me or Leaves it for one kind; the first is locked for a kind it may only ask about. */
function MayRow({
  kind,
  name,
  value,
  off,
  since,
  failed,
  choices = CHOICES,
  onChoose,
}: {
  kind: BoardActionKind;
  name: string;
  value: MayChoice;
  /** The answers the row offers. */
  choices?: [MayChoice, string][];
  /** The person may not change it. */
  off: boolean;
  /** When the kind went back to "Asks me" by itself. */
  since?: string;
  /** The last choice of this row could not be saved. */
  failed: boolean;
  onChoose: (choice: MayChoice) => void;
}) {
  const note = mayNote(kind, value);
  const day = since && new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return (
    <Setting
      name={name}
      more={
        <>
          {note && <p className="bh-name">{note}</p>}
          {failed && (
            <p className="bh-problem" role="alert">
              Couldn&apos;t save this. Nothing was changed.
            </p>
          )}
          {day && (
            <p className="bh-name">
              It asks since {day}: three {MANY[kind]} were undone in 14 days.
            </p>
          )}
        </>
      }
    >
      <fieldset className="bh-seg" disabled={off}>
        <legend className="bh-sr">{name}</legend>
        {choices.map(([id, text]) => {
          const never = id === 'does' && alwaysAsks(kind);
          return (
            <label key={id} title={never ? NEVER : undefined}>
              <input
                type="radio"
                name={`may-${kind}`}
                checked={value === id}
                disabled={never}
                onChange={() => onChoose(id)}
              />
              <span>
                {never ? (
                  <>
                    <LineIcon name="lock" size={13} />
                    <span className="bh-sr">
                      {text}. {NEVER}.
                    </span>
                  </>
                ) : (
                  text
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
    </Setting>
  );
}

/** The settings of the round, as the panel shows them under "Settings". */
export function RoundSettings({
  projectId,
  cfg: saved,
  nextFull,
  canChange,
  onSaved,
  onError,
}: {
  projectId: string;
  cfg: HealthConfig;
  nextFull: string | null;
  /** Whether the person may say what Board AI does. */
  canChange: boolean;
  onSaved: () => Promise<unknown>;
  /** Says why a choice was not saved; `null` takes it back. */
  onError: (message: string | null) => void;
}) {
  // what was chosen shows at once, and goes back when it cannot be saved
  const [chosen, setChosen] = useState<Partial<HealthConfig>>({});
  const cfg = { ...saved, ...chosen };
  const [editing, setEditing] = useState(false);
  const [notSaved, setNotSaved] = useState<BoardActionKind>();
  const roundButton = useRef<HTMLButtonElement>(null);
  const closeRound = () => {
    setEditing(false);
    roundButton.current?.focus();
  };
  // `sent`: what to write, when it is less than what shows
  const save = async (health: Partial<HealthConfig>, sent: object = health, kind?: BoardActionKind) => {
    onError(null);
    setNotSaved(undefined);
    setChosen((before) => ({ ...before, ...health }));
    try {
      await assistApi.updateSettings(projectId, { health: sent });
      await onSaved();
    } catch (e) {
      // a choice of what it may do says so in its own row
      if (kind) setNotSaved(kind);
      else onError(extractError(e));
    } finally {
      setChosen((before) => Object.fromEntries(Object.entries(before).filter(([key]) => !(key in health))));
    }
  };
  const elsewhere = serverTimeText(saved.time, nextFull);
  const round = fullRoundText(cfg.days, cfg.time, cfg.weekend);
  const model = modelText(cfg.model, cfg.effort);
  return (
    <>
      <section className="bh-section" data-testid="may-settings">
        <h3 className="bh-h">How much it may do</h3>
        <p>This is about its rounds. In the chat it does what you ask it to, with your rights.</p>
        {!canChange && <p className="bh-name">{READ_ONLY}</p>}
        <p className="bh-lock">
          <LineIcon name="lock" size={14} /> {NEVER}.
        </p>
        <ul className="bh-rows">
          {KINDS.map(([kind, name]) => {
            const key = mayKey(kind);
            return (
              <MayRow
                key={kind}
                kind={kind}
                name={name}
                value={cfg.may?.[key] ?? 'asks'}
                off={!canChange}
                since={saved.learned?.kind === kind ? saved.learned.at : undefined}
                failed={notSaved === kind}
                onChoose={(choice) =>
                  void save({ may: { ...cfg.may, [key]: choice } }, { may: { [key]: choice } }, kind)
                }
              />
            );
          })}
        </ul>
      </section>
      <section className="bh-section">
        <h3 className="bh-h">How often</h3>
        <ul className="bh-rows">
          <Setting name="Look at the board" what="Counts only. Free, and changes nothing.">
            <ListButton
              name="Look at the board"
              value={everyText(cfg.everyMinutes)}
              current={String(cfg.everyMinutes)}
              options={numberOptions(EVERY, cfg.everyMinutes, everyText)}
              onChoose={(id) => void save({ everyMinutes: Number(id) })}
            />
          </Setting>
          <Setting
            name="Full round"
            what="Tidies, at most 10 changes."
            more={
              <>
                {elsewhere && <p className="bh-muted">{elsewhere}</p>}
                {editing && (
                  <RoundEditor
                    days={cfg.days}
                    time={cfg.time}
                    onCancel={closeRound}
                    onSave={(days, time) => {
                      closeRound();
                      void save({ days, time });
                    }}
                  />
                )}
              </>
            }
          >
            <button
              ref={roundButton}
              type="button"
              className="bh-btn bh-list"
              aria-expanded={editing}
              aria-label={`Full round: ${round}`}
              onClick={() => setEditing((v) => !v)}
            >
              <span>{round}</span>
              <LineIcon name="chevronDown" size={14} />
            </button>
          </Setting>
          <Setting name="On weekends too" what="Saturday and Sunday.">
            <Switch on={cfg.weekend} label="On weekends too" onChange={(weekend) => void save({ weekend })} />
          </Setting>
          <Setting
            name="Let AI help with the round"
            what="Once a day, and when you press “Check the board now”. Only when something is new."
            more={<span className="bh-plan">Uses your Claude plan</span>}
          >
            <Switch on={cfg.ai} label="Let AI help with the round" onChange={(ai) => void save({ ai })} />
          </Setting>
          <Setting name="Model" what="A small one is enough here.">
            <ListButton
              name="Model"
              value={model}
              current={`${cfg.model} ${cfg.effort}`}
              options={MODELS.map(([m, e]) => ({ id: `${m} ${e}`, text: modelText(m, e) }))}
              onChoose={(id) => {
                const [m, e] = id.split(' ');
                void save({ model: m as HealthConfig['model'], effort: e as HealthConfig['effort'] });
              }}
            />
          </Setting>
        </ul>
      </section>
      <section className="bh-section" data-testid="team-settings">
        <h3 className="bh-h">Teams</h3>
        <ul className="bh-rows">
          <Setting
            name="Ask teams that are quiet"
            what="After 25 minutes, one question. Each is one more turn for the team."
            more={<span className="bh-plan">Uses your Claude plan</span>}
          >
            <Switch
              on={cfg.askTeams}
              label="Ask teams that are quiet"
              onChange={(askTeams) => void save({ askTeams })}
            />
          </Setting>
          <MayRow
            kind="restart"
            name={RESTART_ROW}
            value={cfg.may?.restart ?? 'asks'}
            off={!canChange}
            choices={ASK_OR_LEAVE}
            failed={notSaved === 'restart'}
            onChoose={(restart) => void save({ may: { ...cfg.may, restart } }, { may: { restart } }, 'restart')}
          />
        </ul>
      </section>
      <section className="bh-section">
        <h3 className="bh-h">What it looks for</h3>
        <ul className="bh-rows">
          <Setting name="Nothing happened for" what="In progress, without a step or a comment.">
            <ListButton
              name="Nothing happened for"
              value={daysText(cfg.stuckDays)}
              current={String(cfg.stuckDays)}
              options={numberOptions(STUCK, cfg.stuckDays, daysText)}
              onChoose={(id) => void save({ stuckDays: Number(id) })}
            />
          </Setting>
          <Setting name="Too much at once" what="Tickets in progress for one person or team.">
            <ListButton
              name="Too much at once"
              value={moreThan(cfg.wipLimit)}
              current={String(cfg.wipLimit)}
              options={numberOptions(WIP, cfg.wipLimit, moreThan)}
              onChoose={(id) => void save({ wipLimit: Number(id) })}
            />
          </Setting>
          <Setting name="Findings at most" what="The most urgent first.">
            <ListButton
              name="Findings at most"
              value={String(cfg.maxInsights)}
              current={String(cfg.maxInsights)}
              options={numberOptions(MOST, cfg.maxInsights, String)}
              onChoose={(id) => void save({ maxInsights: Number(id) })}
            />
          </Setting>
          <Setting name="A dismissed one comes back only if it gets worse">
            <Switch
              on={cfg.returnIfWorse}
              label="A dismissed one comes back only if it gets worse"
              onChange={(returnIfWorse) => void save({ returnIfWorse })}
            />
          </Setting>
          <Setting name="A number on the sidebar, and a line when something is new">
            <Switch
              on={cfg.badgeToast}
              label="A number on the sidebar, and a line when something is new"
              onChange={(badgeToast) => void save({ badgeToast })}
            />
          </Setting>
        </ul>
      </section>
    </>
  );
}
