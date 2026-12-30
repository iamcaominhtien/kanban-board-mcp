/** The call as it stands on Home (`design/detail/call.html`): the one in front, its card, those who wait, the lines. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Character } from '../characters/Character';
import type { Entry } from './entries';
import { suggestionOf } from './entries';
import './call.css';
import { APART, placesOf, type Places, type Room } from './place';
import type { CallerView, CallView, CardView, LineView, OptionView, WaiterView } from './view';

export interface CallActions {
  /** An option was clicked, by its key. */
  pick: (id: string, key: string) => void;
  /** Own words were sent. */
  typed: (id: string, text: string) => void;
  later: (id: string) => void;
  retry: (id: string) => void;
  bring: (id: string) => void;
  undo: (id: string) => void;
  openTake: () => void;
  openAll: () => void;
  closePanel: () => void;
  sendAll: () => void;
  again: () => void;
  tryAgain: () => void;
}

/** A list that is open over the call: what "Take all" would send, or everyone who waits. */
export type CallPanel = { kind: 'take'; rows: Entry[]; changed: boolean } | { kind: 'all'; rows: Entry[] } | null;

export interface CallStageProps {
  view: CallView;
  panel: CallPanel;
  room: Room;
  actions: CallActions;
  /** Nothing may be seen: what goes leaves no fading copy behind. */
  quiet?: boolean;
  /** Draws a state as it is, for the page of states. */
  look?: { takeAll?: string; later?: string; waiter?: string; typed?: string; focusField?: boolean };
}

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** How long the one that was called takes to go. */
const AWAY_MS = 420;
/** Past this many lines of an answer they are one box that scrolls. */
const LINES = 3;

const lookOf = (look: string | undefined) => (look ? ` is-${look}` : '');

/**
 * Leaves a copy of the caller behind that goes: to its card when it was put off, else back to the left. Nothing is left
 * while Home stands still or must not show anything.
 */
function useWalkOff(ticket: string | null, hidden: boolean, wasPutOff: WasPutOff) {
  const ref = useRef<HTMLElement>(null);
  const hiddenNow = useRef(hidden);
  hiddenNow.current = hidden;
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      const desk = el?.closest<HTMLElement>('.desk:is(.is-live, .is-calm)');
      if (!el || !desk) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      const card = `[data-key="${CSS.escape(ticket ?? '')}"]`;
      const home = wasPutOff(el.dataset.caller) ? desk.querySelector(card) : null;
      const from = el.getBoundingClientRect();
      const to = home?.getBoundingClientRect();
      const zoom = from.width / (el.offsetWidth || 1) || 1;
      const end = to
        ? `translate(${(to.left - from.left - from.width / 4) / zoom}px, ${(to.top - from.top - from.height / 4) / zoom}px) scale(0.45)`
        : 'translateX(var(--run-x))';
      queueMicrotask(() => {
        if (el.isConnected || hiddenNow.current || !desk.isConnected) return;
        // without the move it came with: that would start over and carry the copy off the screen
        ghost.classList.remove('in-run', 'in-pop');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        desk.appendChild(ghost);
        const gone = ghost.animate?.([{ opacity: 1 }, { opacity: 0, transform: end }], {
          duration: AWAY_MS,
          easing: 'cubic-bezier(0.4, 0, 1, 1)',
        });
        if (!gone) return ghost.remove();
        gone.onfinish = gone.oncancel = () => ghost.remove();
      });
    };
  }, [ticket, wasPutOff]);
  return ref;
}

/** Whether this one was the last put off with "Later". */
type WasPutOff = (id: string | undefined) => boolean;

interface CallerProps {
  caller: CallerView;
  at: Places;
  /** The ticket it asks about: put off, it goes back to that card. */
  ticket: string | null;
  quiet: boolean;
  wasPutOff: WasPutOff;
}

function Caller({ caller, at, ticket, quiet, wasPutOff }: CallerProps) {
  const ref = useWalkOff(ticket, quiet, wasPutOff);
  const [x, y] = at.caller;
  return (
    <figure
      ref={ref}
      className={`call-caller in-${caller.how}`}
      style={{ left: x, top: y }}
      data-caller={caller.id}
      aria-label={caller.who}
    >
      <i className="call-shadow" aria-hidden="true" />
      <Character
        role={caller.role}
        team={caller.team}
        state={caller.state}
        size={460}
        large
        once={caller.state === 'done'}
      />
    </figure>
  );
}

function Option({ option, card, pick }: { option: OptionView; card: CardView; pick: CallActions['pick'] }) {
  return (
    <button
      type="button"
      className={`call-opt call-opt-${option.paint}${lookOf(option.look)}`}
      aria-disabled={card.off || undefined}
      onClick={() => !card.off && !card.busy && pick(card.id, option.key)}
    >
      <b>{option.label}</b>
      {option.cost && <span>{option.cost}</span>}
    </button>
  );
}

interface FieldProps {
  card: CardView;
  typed: CallActions['typed'];
  /** Own words by question: they stay while the field is away, also for an answer that is taken back. */
  drafts: Map<string, string>;
  value?: string;
  focused?: boolean;
}

/** The field of a question without options. It takes the focus only when it is clicked. */
function Field({ card, typed, drafts, value = '', focused }: FieldProps) {
  const [text, setText] = useState(() => drafts.get(card.id) ?? value);
  const keep = (next: string) => {
    drafts.set(card.id, next);
    setText(next);
  };
  const words = text.trim();
  const send = () => {
    if (words && !card.off && !card.busy) typed(card.id, words);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') e.currentTarget.blur();
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!e.repeat) send();
  };
  return (
    <div className="call-field">
      <textarea
        className={focused ? 'field is-focus' : 'field'}
        aria-label="Your answer"
        placeholder="Your answer"
        rows={1}
        value={text}
        onChange={(e) => keep(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <button type="button" className="bt" aria-disabled={!words || undefined} onClick={send}>
        Send
      </button>
    </div>
  );
}

interface CardProps {
  card: CardView;
  at: Places;
  room: Room;
  lines: number;
  actions: CallActions;
  drafts: Map<string, string>;
  look: NonNullable<CallStageProps['look']>;
}

/** Where a card stands. A tall one hangs from the foot and grows upward, never over a line. */
function cardPlace(card: CardView, at: Places, room: Room, lines: number) {
  const [x, y] = at.card;
  if (!card.tall) return { left: x, top: y };
  const under = lines > 0 ? at.line[1] + lines * at.step : 24;
  const max = at.upright ? room.height - 560 : room.height - at.foot - under;
  return { left: x, bottom: at.foot, maxHeight: max };
}

function Note({ note }: { note: NonNullable<CardView['note']> }) {
  if (note.bad) {
    return (
      <p className="call-note call-bad" role="alert">
        {note.text}
      </p>
    );
  }
  return <output className="call-note">{note.text}</output>;
}

/** Whether the text is taller than its place: a count of letters does not tell that of long words or wide scripts. */
function useOverflows(text: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setOver(el.scrollHeight > el.clientHeight + 1);
    measure();
    // a face that loads late makes the words taller
    if (typeof ResizeObserver === 'undefined') return undefined;
    const sizes = new ResizeObserver(measure);
    for (const box of [el, ...el.children]) sizes.observe(box);
    return () => sizes.disconnect();
  }, [text]);
  return [ref, over] as const;
}

function Card({ card, at, room, lines, actions, drafts, look }: CardProps) {
  const stacked = card.options.length > 3;
  const [scroll, over] = useOverflows(card.text);
  const long = card.long || over;
  return (
    <section
      // the focus is in the call while it is in here
      data-call-focus=""
      className={`call-ask ${at.upright ? 'call-ask-top' : ''}`}
      // it has just changed: a click already on its way does nothing for a moment
      aria-busy={card.busy || undefined}
      style={cardPlace(card, at, room, lines)}
      aria-label={`${card.who} asks`}
    >
      <i className="call-point" aria-hidden="true" />
      <div className="call-ask-head">
        <b>{card.who}</b>
        {card.later && (
          <button
            type="button"
            className={`call-later${lookOf(look.later)}`}
            aria-disabled={card.off || undefined}
            onClick={() => !card.off && !card.busy && actions.later(card.id)}
          >
            Later, remind me in 10 min
          </button>
        )}
      </div>
      <p className="call-sub">{card.sub}</p>
      {/* kept while empty: its room is part of the card that is still reading why the question is over */}
      <div
        ref={scroll}
        className="call-scroll"
        // a long question is reached with the keyboard, to be scrolled with the arrows
        {...(long ? { tabIndex: 0, role: 'region', 'aria-label': 'The whole question' } : {})}
      >
        <p className="call-text">{card.text}</p>
      </div>
      {card.note && <Note note={card.note} />}
      {card.field && (
        <Field card={card} typed={actions.typed} drafts={drafts} value={look.typed} focused={look.focusField} />
      )}
      {card.options.length > 0 && (
        <div className={stacked ? 'call-options call-stack' : 'call-options'}>
          {card.options.map((option) => (
            <Option key={option.key} option={option} card={card} pick={actions.pick} />
          ))}
        </div>
      )}
      {card.retry && (
        <div className="call-options">
          <button type="button" className="bt" onClick={() => actions.retry(card.id)}>
            Try again
          </button>
        </div>
      )}
    </section>
  );
}

interface RowProps {
  row: WaiterView[];
  more: number;
  off: boolean;
  at: Places;
  actions: CallActions;
  look?: string;
}

function Row({ row, more, off, at, actions, look }: RowProps) {
  const [x, y] = at.row;
  return (
    <>
      {row.map((waiter, i) => (
        <button
          key={waiter.id}
          type="button"
          className={`call-waiter${i === 0 ? lookOf(look) : ''}`}
          style={{ left: x + i * APART, top: y }}
          aria-label={`${waiter.who}, ${waiter.tag}`}
          aria-disabled={off || undefined}
          onClick={() => !off && actions.bring(waiter.id)}
        >
          <Character role={waiter.role} team={waiter.team} state={waiter.news ? 'done' : 'ask'} size={176} />
          <span className={waiter.news ? 'call-tag call-tag-news' : 'call-tag'}>{waiter.tag}</span>
        </button>
      ))}
      {more > 0 && (
        <button
          type="button"
          className="call-more"
          style={{ left: x + 2 * APART, top: y + 110 }}
          onClick={actions.openAll}
        >
          +{more} more
        </button>
      )}
    </>
  );
}

/** How long a key does nothing on an Undo the focus was just moved to: a second Enter was meant for the answer. */
const SETTLE_MS = 1000;

/** A held key, or a key pressed again right after answering, must not take the answer back. */
const guardUndo = (e: KeyboardEvent<HTMLButtonElement>) => {
  // only what presses a button: Tab and the browser's shortcuts go on
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const given = Number(e.currentTarget.dataset.given);
  if (e.repeat || Date.now() - given < SETTLE_MS) e.preventDefault();
};

function UndoButton({ line, undo, paint }: { line: LineView; undo: CallActions['undo']; paint?: string }) {
  return (
    <button
      type="button"
      className={paint ?? 'bt'}
      data-undo={line.id}
      onKeyDown={guardUndo}
      // Space presses a button when it is let go
      onKeyUp={guardUndo}
      onClick={() => undo(line.id)}
    >
      Undo
    </button>
  );
}

/** "sent in 9 s" is seen counting; who hears it is told once that it is sent. */
function Count({ seconds }: { seconds: number }) {
  return (
    <>
      <span aria-hidden="true">, sent in {seconds} s</span>
      <span className="sr">, sending</span>
    </>
  );
}

/** How high the rows of the box of answers may be while a card stands under it (`design/detail/call.html`, `sending`). */
function sentRoom(at: Places, top: number) {
  return at.upright ? 196 : Math.max(120, Math.min(196, at.card[1] - top - 120));
}

/** The answers on their way, the newest on top, each with its own Undo; from four they are one box that scrolls. */
function Lines({
  lines,
  at,
  head,
  card,
  waitLine,
  actions,
}: {
  lines: LineView[];
  at: Places;
  head: number;
  /** A question stands, or its caller is on the way: the box keeps its rows low. */
  card: boolean;
  waitLine: string | null;
  actions: CallActions;
}) {
  const [x, y] = at.line;
  if (lines.length === 0) return null;
  if (lines.length <= LINES) {
    return (
      <>
        {lines.map((line, i) => (
          <output key={line.id} className="call-toast" style={{ left: x, top: y + i * at.step }}>
            <span>
              {line.failed ? (
                "Couldn't undo. Try again."
              ) : (
                <>
                  <b>
                    {line.who}: {line.words}
                  </b>
                  <Count seconds={line.seconds} />
                </>
              )}
            </span>
            <UndoButton line={line} undo={actions.undo} />
          </output>
        ))}
      </>
    );
  }
  const top = Math.max(24, head - 62);
  return (
    <section
      className="call-panel call-sent"
      style={{ left: at.list[0], top }}
      aria-label={`${lines.length} answers sent`}
    >
      <h2 className="call-title">{lines.length} answers sent</h2>
      {!card && <p className="call-line">Undo within {Math.max(...lines.map((l) => l.seconds))} s</p>}
      <div className="call-rows call-rows-more" style={card ? { maxHeight: sentRoom(at, top) } : undefined}>
        {lines.map((line) => (
          <div key={line.id} className="call-item">
            <p>
              <b>{line.full}</b>
              {line.failed ? "Couldn't undo. Try again." : line.words}
            </p>
            <UndoButton line={line} undo={actions.undo} paint="bt bt-sand" />
          </div>
        ))}
      </div>
      {waitLine && <p className="call-line">{waitLine}</p>}
    </section>
  );
}

function Face({ entry }: { entry: Entry }) {
  return <Character role={entry.person.role} team={entry.person.team} state="ask" size={48} />;
}

/** Tab goes round the buttons of the list and never behind it. */
function keepTab(e: globalThis.KeyboardEvent, list: HTMLElement) {
  const all = [...list.querySelectorAll('button')];
  const step = e.shiftKey ? -1 : 1;
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  const next = at < 0 ? all[0] : all[(at + step + all.length) % all.length];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** A modal list over the call: it takes the focus, because a click opened it, and Esc closes it. */
function Dialog(props: { label: string; top: number; left: number; close: () => void; children: ReactNode }) {
  const { label, top, left, close, children } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const closing = useRef(close);
  closing.current = close;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLButtonElement>('button[data-first]')?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closing.current();
      if (e.key === 'Tab' && ref.current) keepTab(e, ref.current);
    };
    // a click beside the list closes it
    const onClick = (e: MouseEvent) => {
      if (e.target === veil.current) closing.current();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <>
      <div ref={veil} className="call-veil" aria-hidden="true" />
      <dialog
        ref={ref}
        open
        data-call-focus=""
        className="call-panel"
        aria-modal="true"
        aria-label={label}
        style={{ top, left }}
      >
        {children}
      </dialog>
    </>
  );
}

function TakeList({
  rows,
  changed,
  at,
  actions,
}: {
  rows: Entry[];
  changed: boolean;
  at: Places;
  actions: CallActions;
}) {
  const [x, y] = at.list;
  const count = NUMBERS[rows.length - 1] ?? String(rows.length);
  return (
    <Dialog
      label="Take all suggestions"
      left={x}
      top={rows.length > 3 ? Math.max(24, y - 200) : y}
      close={actions.closePanel}
    >
      <h2 className="call-title">These {count} answers go out</h2>
      <div className={rows.length > 5 ? 'call-rows call-rows-more' : 'call-rows'}>
        {rows.map((entry) => (
          <div key={entry.id} className="call-item">
            <Face entry={entry} />
            <p>
              {entry.text}
              <b>{suggestionOf(entry)?.label}</b>
            </p>
          </div>
        ))}
      </div>
      {changed && <output className="call-note">One was answered elsewhere. These {count} go out.</output>}
      <div className="call-buttons">
        <button type="button" className="bt" data-first onClick={actions.sendAll}>
          Send all {rows.length}
        </button>
        <button type="button" className="bt bt-sand" onClick={actions.closePanel}>
          Back
        </button>
      </div>
    </Dialog>
  );
}

function AllList({ rows, at, actions }: { rows: Entry[]; at: Places; actions: CallActions }) {
  const [x, y] = at.list;
  const questions = rows.filter((e) => !e.id.startsWith('news:')).length;
  return (
    <Dialog label="Who waits" left={x} top={Math.max(24, y - 100)} close={actions.closePanel}>
      <div className="call-panel-head">
        <h2 className="call-title">Who waits</h2>
        <button type="button" className="bt bt-sand" onClick={actions.closePanel}>
          Back
        </button>
      </div>
      <p className="call-line">{questions} questions, the one that holds up most tickets first</p>
      <div className="call-rows call-rows-all">
        {rows.map((entry, i) => (
          <button
            key={entry.id}
            type="button"
            className="call-item call-pick"
            data-first={i === 0 || undefined}
            onClick={() => actions.bring(entry.id)}
          >
            <Face entry={entry} />
            <p>
              <b>{entry.person.who}</b>
              {entry.text} {entry.ticket}
            </p>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

/** The line in the middle under the header, below the lines of the answers while there are any. */
function footAt(at: Places, room: Room, lines: number) {
  if (lines > 0) return { left: at.line[0], top: at.line[1] + (lines > LINES ? 0 : lines) * at.step };
  return { left: Math.round(room.width / 2) - 220, top: room.head - (at.upright ? 122 : 62) };
}

/**
 * An answer given with the focus in the call takes its button away: the focus then goes to the Undo of that answer, not
 * to the top of the page. Returns what to call with the questions that are being answered.
 */
function useFocusOnUndo(lines: LineView[]) {
  const owed = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const line = lines.find((l) => owed.current.has(l.id));
    if (!line || document.activeElement !== document.body) return;
    owed.current = new Set();
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('button[data-undo]')];
    const mine = buttons.find((button) => button.dataset.undo === line.id);
    if (!mine) return;
    mine.dataset.given = String(Date.now());
    mine.focus();
  });
  return useCallback((ids: string[]) => {
    const inCall = document.activeElement?.closest('[data-call-focus]') !== null;
    owed.current = new Set(inCall ? ids : []);
  }, []);
}

/** Who asks and about what: the same team asking again is heard again. */
function said(card: CardView): string {
  const about = card.sub ? `: ${card.sub}` : '';
  return `${card.who} asks${about}`;
}

/** Draws the call as it stands, over Home. */
export function CallStage({ view, panel, room, actions, quiet = false, look = {} }: CallStageProps) {
  const at = placesOf(room);
  const { caller, card, lines } = view;
  const ticket = card?.sub.split(',')[0] ?? null;
  const putOff = useRef<string | null>(null);
  const wasPutOff = useCallback((id: string | undefined) => putOff.current === id, []);
  const [drafts] = useState(() => new Map<string, string>());
  const answering = useFocusOnUndo(lines);
  const own: CallActions = {
    ...actions,
    later: (id) => {
      putOff.current = id;
      actions.later(id);
    },
    pick: (id, key) => {
      answering([id]);
      actions.pick(id, key);
    },
    typed: (id, text) => {
      answering([id]);
      actions.typed(id, text);
    },
    sendAll: () => {
      answering(panel?.kind === 'take' ? panel.rows.map((entry) => entry.id) : []);
      actions.sendAll();
    },
  };
  return (
    <>
      {/* Home dims as the caller runs in, before its card is there */}
      {(card || caller) && <div className={view.dim ? 'call-dim' : 'call-dim is-off'} aria-hidden="true" />}
      {caller && (
        <Caller
          key={`caller-${caller.id}`}
          caller={caller}
          at={at}
          ticket={ticket}
          quiet={quiet}
          wasPutOff={wasPutOff}
        />
      )}
      {card && (
        <Card
          key={`card-${card.id}`}
          card={card}
          at={at}
          room={room}
          lines={lines.length}
          actions={own}
          drafts={drafts}
          look={look}
        />
      )}
      <Row row={view.row} more={view.more} off={view.rowOff} at={at} actions={actions} look={look.waiter} />
      {view.takeAll !== null && (
        <button
          type="button"
          className={`call-take${lookOf(look.takeAll)}`}
          style={{ left: at.take[0], top: at.take[1] }}
          onClick={actions.openTake}
        >
          Take all {view.takeAll} suggestions
        </button>
      )}
      <Lines
        lines={lines}
        at={at}
        head={room.head}
        card={card !== null || caller !== null}
        waitLine={view.waitLine}
        actions={actions}
      />
      {view.partly && (
        <output className="call-toast" style={{ left: at.line[0], top: at.line[1] + lines.length * at.step }}>
          <span>{view.partly}</span>
          <button type="button" className="bt" onClick={actions.tryAgain}>
            Try again
          </button>
        </output>
      )}
      {view.waitLine && lines.length <= LINES && (
        // the next line of the column of answers, also while a card is up
        <div
          className="call-foot"
          style={{ left: at.line[0], top: at.line[1] + (lines.length + (view.partly ? 1 : 0)) * at.step }}
        >
          <output className="call-chip">{view.waitLine}</output>
        </div>
      )}
      {view.calm && (
        <div className="call-foot" style={footAt(at, room, lines.length)}>
          <output className="call-chip">{view.calm.text}</output>
          {view.calm.again && (
            <button type="button" className="bt bt-sand" onClick={actions.again}>
              Show again
            </button>
          )}
        </div>
      )}
      {panel?.kind === 'take' && <TakeList rows={panel.rows} changed={panel.changed} at={at} actions={own} />}
      {panel?.kind === 'all' && <AllList rows={panel.rows} at={at} actions={actions} />}
      {/* a call is said to who cannot see it, without moving their place */}
      <p className="sr" aria-live="polite">
        {card ? said(card) : ''}
      </p>
    </>
  );
}
