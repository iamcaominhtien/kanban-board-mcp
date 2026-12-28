import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from 'react';
import { chosenActor } from '../../../api/actorHeader';
import { useOpenQuestions, useTicketQuestions } from '../../../api/questions';
import { useOnline } from '../../../hooks/useOnline';
import type { Question } from '../../../types/questions';
import { AiAvatar, hhmm, useAiBoardState } from '../aiUi';
import { EMPTY_MEMORY, leave, remember, showHeld, type ListMemory } from './list';
import { QuestionCard, SENT_MS } from './QuestionCard';
import { OutsideAvatar } from '../../outside/OutsideName';
import css from './questionCard.module.css';
import { focusCard, giveFocus } from './steady';
import { askerName, OWNER } from './words';

/** How long a card another person answered stays, so it can be read. */
const OTHERS_MS = 10_000;
const WITHDRAWN_MS = 3000;
const FOLD_MS = 180;
const NEW_MS = 10_000;
/** How many cards stand open; the others are one line each. */
const OPEN_CARDS = 3;

/** After how long a card leaves Needs you; `null`: it stays. */
function leavesAfter(q: Question): number | null {
  if (q.state === 'answered') return q.answeredBy === (chosenActor() ?? OWNER) ? SENT_MS : OTHERS_MS;
  if (q.state === 'withdrawn') return WITHDRAWN_MS;
  // the suggestion was taken, or the ticket of a question that could wait is done
  return q.state === 'defaulted' ? 0 : null;
}

interface ListCardProps {
  projectId: string;
  row: Question;
  /** The server still lists it as open; else its row is read with its ticket. */
  listed: boolean;
  folded: boolean;
  fresh: boolean;
  onLeave: (id: string) => void;
  onToggle: (id: string) => void;
  /** A card the person opened by hand can be folded again. */
  foldable: boolean;
}

/** One place in the list: the card, or its one line while it is folded. */
function ListCard(props: ListCardProps) {
  const { projectId, row, listed, folded, fresh, onLeave, onToggle } = props;
  const { members } = useAiBoardState();
  const ticket = useTicketQuestions(projectId, listed ? null : row.ticketId);
  // With no ticket there is nowhere to read it once it has left the list: what was last seen as going out, went out
  const wentOut = !listed && !row.ticketId && row.state === 'answering';
  const found = (listed ? row : ticket.data?.find((q) => q.id === row.id)) ?? row;
  const question: Question = wentOut ? { ...row, state: 'answered', undoUntil: null } : found;
  // not while it is read again: a ticket opened earlier left a list from before the question was asked
  const read = !ticket.isFetching && !!ticket.data;
  const lost = !listed && ((!row.ticketId && !wentOut) || (read && !ticket.data.some((q) => q.id === row.id)));
  const [held, setHeld] = useState(false);
  let delay = lost ? 0 : leavesAfter(question);
  if (held) delay = null;
  const [folding, setFolding] = useState(false);

  useEffect(() => {
    if (delay === null) {
      setFolding(false);
      return undefined;
    }
    const fade = window.setTimeout(() => setFolding(true), delay);
    const end = window.setTimeout(() => onLeave(row.id), delay + (delay ? FOLD_MS : 0));
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(end);
    };
  }, [delay, onLeave, row.id]);

  const line = folded && question.state === 'open';
  const arrives = fresh ? css.arrives : undefined;
  const moves = folding ? css.leaving : arrives;
  return (
    <>
      {line && (
        <button
          type="button"
          className={`${css.scope} ${css.folded}`}
          aria-expanded={false}
          data-line={row.id}
          onClick={() => onToggle(row.id)}
        >
          <span aria-hidden="true">
            {question.asker.kind === 'outside' ? (
              <OutsideAvatar size={24} />
            ) : (
              <AiAvatar color={members.get(question.asker.memberId ?? '')?.color} size={24} />
            )}
          </span>
          <span className={css.grow}>
            <span className={css.strong}>{askerName(question)}</span>
            <br />
            <span className={css.muted}>{question.text}</span>
          </span>
        </button>
      )}
      {/* kept while folded, so what was typed stays */}
      <div className={moves} hidden={line} data-row={row.id}>
        <QuestionCard
          question={question}
          justNow={fresh}
          onFold={props.foldable ? () => onToggle(row.id) : undefined}
          onHold={setHeld}
        />
      </div>
    </>
  );
}

/** Whether the pointer or the focus is in Needs you: a card that comes would move everything under it. */
function useReading(list: RefObject<HTMLElement | null>, memory: ListMemory, lastRow: MutableRefObject<string | null>) {
  const [pointer, setPointer] = useState(false);
  const [focus, setFocus] = useState(false);
  // a control that leaves the page with the focus tells nobody: look after every change
  useEffect(() => {
    if (focus && !list.current?.contains(document.activeElement)) setFocus(false);
  }, [list, focus, memory]);
  // a click elsewhere on the page leaves the card, though it moves the focus nowhere
  useEffect(() => {
    const elsewhere = (e: PointerEvent) => {
      const row = (e.target as Element).closest?.<HTMLElement>('[data-row]');
      if (row?.dataset.row !== lastRow.current) lastRow.current = null;
    };
    document.addEventListener('pointerdown', elsewhere);
    return () => document.removeEventListener('pointerdown', elsewhere);
  }, [lastRow]);
  return {
    reading: pointer || focus,
    handlers: {
      onPointerEnter: () => setPointer(true),
      onPointerLeave: () => setPointer(false),
      onFocus: (e: React.FocusEvent<HTMLElement>) => {
        setFocus(true);
        lastRow.current = e.target.closest<HTMLElement>('[data-row]')?.dataset.row ?? null;
      },
      onBlur: (e: React.FocusEvent<HTMLElement>) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setFocus(false);
        if (e.relatedTarget) lastRow.current = null;
      },
    },
  };
}

export interface QuestionListProps {
  projectId: string;
  /** What else waits for the person, shown under the questions, and how many there are. */
  children?: ReactNode;
  others?: number;
}

/** Needs you: the open questions in the order of the server, then everything else that waits (question.list). */
export function QuestionList({ projectId, children, others = 0 }: QuestionListProps) {
  const query = useOpenQuestions(projectId);
  const online = useOnline();
  const list = useRef<HTMLElement>(null);
  const [memory, setMemory] = useState(EMPTY_MEMORY);
  // the card that had the focus last: the control that had it may be gone by the time the card leaves
  const lastRow = useRef<string | null>(null);
  const { reading: inside, handlers } = useReading(list, memory, lastRow);
  // where nothing stands yet, nothing can move
  const reading = inside && (memory.shown.length > 0 || others > 0);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const rows = query.data;

  if (rows) {
    const next = remember(memory, rows, reading);
    const settled = !reading && next.held.size ? showHeld(next, rows) : next;
    if (settled !== memory) setMemory(settled);
  }

  useEffect(() => {
    if (!memory.fresh.size) return undefined;
    const timer = window.setTimeout(() => setMemory((m) => ({ ...m, fresh: new Set() })), NEW_MS);
    return () => window.clearTimeout(timer);
  }, [memory.fresh]);

  // the card that takes a free place gets the focus, when the person was on the card that left
  const moved = useRef(false);
  const onLeave = useCallback((id: string) => {
    const card = list.current?.querySelector(`[data-row="${id}"]`);
    const active = document.activeElement;
    moved.current = !!card?.contains(active) || (lastRow.current === id && active === document.body);
    setMemory((m) => leave(m, id));
  }, []);
  const focusRow = useCallback((id: string) => {
    const at = (what: string) => list.current?.querySelector<HTMLElement>(what);
    const line = at(`[data-line="${id}"]`);
    if (line) giveFocus(line);
    else focusCard(at(`[data-row="${id}"] article`));
  }, []);
  // "Show it" gives the card itself the focus, not a choice on it: a space to scroll on must not answer it
  const wanted = useRef<ReadonlySet<string>>(new Set());
  const show = () => {
    wanted.current = memory.held;
    setMemory(showHeld(memory, rows ?? []));
  };
  useLayoutEffect(() => {
    if (!wanted.current.size) return;
    const row = memory.shown.find((q) => wanted.current.has(q.id)) ?? memory.shown[0];
    wanted.current = new Set();
    if (row) focusRow(row.id);
  }, [memory, focusRow]);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const cards = list.current?.querySelectorAll<HTMLElement>('[data-row]:not([hidden])');
    const card = cards?.[Math.min(OPEN_CARDS, cards.length) - 1];
    // the card itself: nobody asked for this move, so whatever key comes next must send nothing
    focusCard(card?.querySelector<HTMLElement>('article'));
  }, [memory.shown]);

  // the line that was pressed is gone once its card is open, and the other way round: the focus stays on the question
  const toggled = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (toggled.current) focusRow(toggled.current);
    toggled.current = null;
  }, [opened, focusRow]);
  const toggle = useCallback((id: string) => {
    toggled.current = id;
    setOpened((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const count = memory.shown.length + memory.held.size + others;
  const listed = new Set(rows?.map((q) => q.id));
  const folded = memory.shown.filter((q, i) => i >= OPEN_CARDS && !opened.has(q.id) && q.state === 'open').length;
  const nothing = !!rows && !count;
  return (
    <section
      ref={list}
      {...handlers}
      data-testid={nothing ? 'at-needs-you-empty' : 'at-needs-you'}
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div className={css.top}>
        <h2 className="at-h">Needs you {count > 0 && <span>· {count}</span>}</h2>
        {memory.held.size > 0 && (
          // beside the heading, where it takes no room: the cards keep their places
          <output className={`${css.scope} ${css.note} ${css.held}`}>
            <span className={css.grow}>
              {memory.held.size} new question{memory.held.size === 1 ? '' : 's'}
            </span>
            <button type="button" className={css.link} onClick={show}>
              {memory.held.size === 1 ? 'Show it' : 'Show them'}
            </button>
          </output>
        )}
      </div>
      {query.isPending && (
        <div className={css.scope} aria-busy="true" aria-label="Loading the questions">
          <div className={css.skeleton}>
            <i />
          </div>
        </div>
      )}
      {query.isError && !rows && (
        <div className={`${css.scope} ${css.note} ${css.bad}`} role="alert">
          <span className={css.grow}>Couldn't load the questions.</span>
          <button type="button" className={css.link} onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      )}
      {!online && memory.shown.length > 0 && (
        <output className={`${css.scope} ${css.note} ${css.warn}`}>
          Not connected. This is what the board last said, at {hhmm(new Date(query.dataUpdatedAt).toISOString())}.
        </output>
      )}
      {memory.shown.length > 0 && (
        <div className={`${css.scope} ${css.stack}`}>
          {memory.shown.map((row, i) => (
            <FoldedHeading key={row.id} show={i === OPEN_CARDS && folded > 0} folded={folded}>
              <ListCard
                projectId={projectId}
                row={row}
                listed={listed.has(row.id)}
                folded={i >= OPEN_CARDS && !opened.has(row.id)}
                foldable={i >= OPEN_CARDS && opened.has(row.id)}
                fresh={memory.fresh.has(row.id)}
                onLeave={onLeave}
                onToggle={toggle}
              />
            </FoldedHeading>
          ))}
        </div>
      )}
      {nothing && <div className="at-plain">Nothing waits for you.</div>}
      {children}
    </section>
  );
}

/** The line over the folded questions, before the first of them. */
function FoldedHeading({ show, folded, children }: { show: boolean; folded: number; children: ReactNode }) {
  return (
    <>
      {show && <span className={css.muted}>{folded} more, in the order of what they hold up</span>}
      {children}
    </>
  );
}
