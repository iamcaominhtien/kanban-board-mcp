/** The rows of Home's settings: a name with its help, and a choice or a switch. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

/** One row: a name, what it does, and its control. */
export function Row({ name, help, children }: { name: string; help: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <span>
        <span className="set-name">{name}</span>
        <span className="set-help">{help}</span>
      </span>
      {children}
    </div>
  );
}

/** An on and off switch. */
export function Switch({ name, on, onTurn }: { name: string; on: boolean; onTurn: (on: boolean) => void }) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={name}
      onClick={() => onTurn(!on)}
    >
      <i />
    </button>
  );
}

export interface Option<T> {
  value: T;
  words: string;
  /** A small picture of what the value looks like. */
  picture?: string;
}

const thumb = (picture: string | undefined) => picture && <img className="sel-thumb" alt="" src={picture} />;

interface ListProps<T> {
  name: string;
  value: T;
  options: Option<T>[];
  onChoose: (value: T) => void;
  onClose: () => void;
  /** The button the list belongs to. */
  anchor: HTMLElement | null;
}

/** The list of a choice over the panel: arrows move, Enter chooses, Escape and Tab close it. */
function List<T extends string | number>({ name, value, options, onChoose, onClose, anchor }: ListProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  // beside its own row, and inside the panel
  useLayoutEffect(() => {
    const list = root.current;
    const panel = list?.offsetParent as HTMLElement | null | undefined;
    if (!list || !anchor) return;
    const scrolled = anchor.closest('.settings-body')?.scrollTop ?? 0;
    const lowest = panel ? panel.clientHeight - list.offsetHeight : Infinity;
    list.style.top = `${Math.max(0, Math.min(anchor.offsetTop - scrolled, lowest))}px`;
  }, [anchor]);
  useEffect(() => {
    const chosen = root.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    (chosen ?? root.current?.querySelector('button'))?.focus();
  }, []);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close.current();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  const onKey = (e: KeyboardEvent) => {
    // the panel's own Escape would close the panel too
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
      return;
    }
    const items = [...(root.current?.querySelectorAll('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items[(to + items.length) % items.length]?.focus();
  };
  return (
    <div
      ref={root}
      className="panel panel-menu panel-choices"
      role="listbox"
      aria-label={name}
      onKeyDown={onKey}
      tabIndex={-1}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="sel"
          role="option"
          aria-selected={option.value === value}
          onClick={() => onChoose(option.value)}
        >
          {thumb(option.picture)}
          <span className="sel-words">{option.words}</span>
          <span aria-hidden="true">{option.value === value ? '✓' : ''}</span>
        </button>
      ))}
    </div>
  );
}

interface ChoiceProps<T> {
  name: string;
  value: T;
  options: Option<T>[];
  /** What the button says for a value the list does not offer. */
  words?: string;
  /** Why the choice cannot be made now; the button then only says what holds. */
  off?: string;
  onChoose: (value: T) => void;
}

/** A button that says the choice and opens its list. */
export function Choice<T extends string | number>({ name, value, options, words, off, onChoose }: ChoiceProps<T>) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const chosen = options.find((o) => o.value === value);
  const shown = chosen?.words ?? words ?? options[0]?.words;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="sel"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${name}: ${shown}`}
        aria-disabled={off ? true : undefined}
        title={off}
        onClick={() => setOpen(!off && !open)}
      >
        {thumb(chosen?.picture)}
        <span className="sel-words">{shown}</span>
        <svg className="i-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M6 9l6 6 6-6" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </button>
      {open && !off && (
        <List
          name={name}
          value={value}
          options={options}
          onChoose={(next) => {
            close();
            onChoose(next);
          }}
          onClose={close}
          anchor={button.current}
        />
      )}
    </>
  );
}
