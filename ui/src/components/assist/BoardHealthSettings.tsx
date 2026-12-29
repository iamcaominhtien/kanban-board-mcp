import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import type { HealthConfig } from '../../types/assist';
import { toggleNumber } from '../../utils/sorted';
import { LineIcon } from '../ui/LineIcon';
import { everyText, fullRoundText, modelText } from './roundText';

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

interface Option {
  id: string;
  text: string;
}

/** A button that opens a list: ↑ and ↓ move in it, Enter chooses, Esc closes it. */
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
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) menu.current?.querySelector('button')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      // the list closes first; the panel and its settings stay
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(menu.current?.querySelectorAll('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <span
      className="bh-pick"
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="bh-btn bh-list"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name}: ${value}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{value}</span>
        <LineIcon name="chevronDown" size={14} />
      </button>
      {open && (
        <div ref={menu} className="bh-menu" role="menu" aria-label={name}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitemradio"
              aria-checked={o.id === current}
              onClick={() => {
                close();
                onChoose(o.id);
              }}
            >
              {o.text}
              {o.id === current && <LineIcon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </span>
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
    <li className="bh-row">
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
  const wrong = !TIME.test(typed.trim());

  useEffect(() => save.current?.focus(), []);

  const submit = () => {
    if (!wrong) onSave(chosen, typed.trim());
  };
  return (
    <div
      className="bh-round"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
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

/** The settings of the round, as the panel shows them under "Settings". */
export function RoundSettings({
  projectId,
  cfg,
  onSaved,
}: {
  projectId: string;
  cfg: HealthConfig;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const roundButton = useRef<HTMLButtonElement>(null);
  const closeRound = () => {
    setEditing(false);
    roundButton.current?.focus();
  };
  const save = async (health: Partial<HealthConfig>) => {
    setError(null);
    try {
      await assistApi.updateSettings(projectId, { health });
      onSaved();
    } catch (e) {
      setError(extractError(e));
    }
  };
  const round = fullRoundText(cfg.days, cfg.time, cfg.weekend);
  const model = modelText(cfg.model, cfg.effort);
  return (
    <>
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
              editing && (
                <RoundEditor
                  days={cfg.days}
                  time={cfg.time}
                  onCancel={closeRound}
                  onSave={(days, time) => {
                    closeRound();
                    void save({ days, time });
                  }}
                />
              )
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
        {error && (
          <p className="bh-wrong" role="alert">
            {error}
          </p>
        )}
      </section>
    </>
  );
}
