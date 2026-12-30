/**
 * "Your turn": the oldest open question and its answers. An answer goes to the board at once; the board holds it for ten
 * seconds, in which "Undo" takes it back.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { client } from '../../api/client';
import { AsksOnTop } from '../characters/standing';
import { questionsApi } from '../../api/questions';
import type { AnswerBody, Question, QuestionOption } from '../../types/questions';
import { sentLine } from '../../components/ai/questions/words';
import { detailOf } from './detail';
import { useFocusBack } from './useFocusBack';
import { opener } from './open';
import { short, when } from './format';
import { SUN_SMALL, SUN_WIDE } from './moreArt';
import { SUN_ART } from './shelfArt';
import { Drawn } from '../paint/drawings';
import type { WidgetProps } from './types';
import { Art, Frame, Head, Why } from './Widget';

/** How long why something did not happen stays. */
export const WHY_MS = 6000;
/** How long after the ten seconds the board is asked again whether the answer went. */
const AGAIN_MS = 2000;

/** Where an answer given here stands. */
interface Flow {
  phase: 'sent' | 'sending' | 'answered';
  question: Question;
  /** What was answered, as the line says it. */
  said: string;
  /** When the board stops taking it back, on this computer's clock. */
  until: number;
  /** Found held when Home was opened: nothing was pressed here, so the focus stays where it is. */
  adopted?: boolean;
  /** The board's row once the answer went: whether the asker still waits for something. */
  row?: Question;
}

/** Why something did not happen, and to which question. */
interface Failure {
  words: string;
  question: Question;
}

interface Api {
  flow: Flow | null;
  why: Failure | null;
  /** The question whose answer was just taken back: a snapshot may not list it again yet. */
  restored: Question | null;
  /** The question whose answer is under way: the board may stop listing it before the reply is here. */
  posting: Question | null;
  /** A snapshot has listed the restored question: from here on the snapshot says whether it is open. */
  forget: () => void;
  send: (question: Question, body: AnswerBody, said: string) => void;
  undo: () => void;
  next: () => void;
  /** The questions answered here: a snapshot a few seconds old may still hold one. */
  done: ReadonlySet<string>;
}

/**
 * The board's row of an answered question: it may still hold the answer, have taken it, or have given the question up.
 * `null` when the board does not list it any more.
 */
async function rowOf(question: Question): Promise<Question | null> {
  // a question without a ticket is listed only while it is open or its answer is on its way
  const params = question.ticketId ? { ticket: question.ticketId } : {};
  const { data } = await client.get<Question[]>(`/projects/${question.projectId}/questions`, { params });
  return data.find((q) => q.id === question.id) ?? null;
}

/** Once the board stops taking the answer back, asks it until it says what became of the answer. */
function useWatch(flow: Flow | null, setFlow: Dispatch<SetStateAction<Flow | null>>, gaveUp: (q: Question) => void) {
  const watched = flow && flow.phase !== 'answered' ? flow : null;
  const question = watched?.question;
  const until = watched?.until;
  useEffect(() => {
    if (!question || until === undefined) return undefined;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      setFlow((f) => f && { ...f, phase: 'sending' });
      let row: Question | null | undefined;
      try {
        row = await rowOf(question);
      } catch {
        // no answer: asked again below
      }
      if (!live) return;
      if (row?.state === 'withdrawn') {
        gaveUp(question);
        return;
      }
      if (row?.state === 'open') return setFlow(null);
      if (row === null || row?.state === 'answered' || row?.state === 'defaulted') {
        return setFlow((f) => f && { ...f, phase: 'answered', row: row ?? undefined });
      }
      timer = setTimeout(() => void look(), AGAIN_MS);
    };
    timer = setTimeout(() => void look(), Math.max(0, until - Date.now()));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [question, until, setFlow, gaveUp]);
}

/** What an answer says in the line under its question. */
const saidOf = ({ answer }: Question) => answer?.label ?? 'Your answer';

/** Sends an answer, takes it back, and follows it until it went; also one the board already holds when Home opens. */
function useAnswer(held: Question | undefined, onUndone: (question: Question) => void): Api {
  const [flow, setFlow] = useState<Flow | null>(null);
  const [why, setWhy] = useState<Failure | null>(null);
  const [restored, setRestored] = useState<Question | null>(null);
  const [posting, setPosting] = useState<Question | null>(null);
  const busy = useRef(false);
  const pressed = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (posting) return;
    if (document.activeElement === document.body && pressed.current?.isConnected) pressed.current.focus();
    pressed.current = null;
  }, [posting]);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    if (!why) return undefined;
    const timer = setTimeout(() => setWhy(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [why]);

  useEffect(() => {
    if (!restored) return undefined;
    const timer = setTimeout(() => setRestored(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [restored]);

  const gaveUp = useCallback((question: Question) => {
    setWhy({ words: 'Not sent: the run ended first.', question });
    setDone((ids) => new Set(ids).add(question.id));
    setFlow(null);
  }, []);
  useWatch(flow, setFlow, gaveUp);
  // answers this widget has followed: a snapshot a few seconds old still holds one that was taken back
  const followed = useRef(new Set<string>());
  useEffect(() => {
    if (!held || followed.current.has(held.id)) return;
    followed.current.add(held.id);
    const until = Date.now() + (held.undoLeftMs ?? 0);
    setFlow((f) => f ?? { phase: 'sent', question: held, said: saidOf(held), until, adopted: true });
  }, [held]);

  const send = useCallback(async (question: Question, body: AnswerBody, said: string) => {
    if (busy.current) return;
    busy.current = true;
    setWhy(null);
    // a second "Undo" is compared with its own snapshot, not the first one's
    setRestored(null);
    // the buttons are off while it goes, which takes the focus from the pressed one
    pressed.current = document.activeElement as HTMLElement | null;
    setPosting(question);
    try {
      followed.current.add(question.id);
      const row = await questionsApi.answer(question.id, body);
      const until = row.undoEndsAt ?? Date.now();
      setFlow({ phase: 'sent', question, said, until });
    } catch (error) {
      setWhy({ words: `Not sent: ${detailOf(error) ?? 'the board did not answer.'}`, question });
    } finally {
      busy.current = false;
      setPosting(null);
    }
  }, []);

  const undo = useCallback(async () => {
    if (!flow || busy.current) return;
    busy.current = true;
    try {
      await questionsApi.undo(flow.question.id);
      onUndone(flow.question);
      setRestored({ ...flow.question, state: 'open' });
      setFlow(null);
    } catch (error) {
      setWhy({ words: `Not undone: ${detailOf(error) ?? 'the board did not answer.'}`, question: flow.question });
    } finally {
      busy.current = false;
    }
  }, [flow, onUndone]);

  const next = useCallback(() => {
    if (flow) setDone((ids) => new Set(ids).add(flow.question.id));
    setFlow(null);
  }, [flow]);

  const forget = useCallback(() => setRestored(null), []);
  return { flow, why, restored, posting, forget, send, undo, next, done };
}

/** How long after a question left by itself a click on an answer is taken for one that was meant for it. */
const SWAP_MS = 500;

const NONE: ReadonlySet<string> = new Set();

/** The open questions, the longest waiting first; those put off come last, so the others stay within reach. */
const waiting = (questions: readonly Question[], putOff: ReadonlySet<string> = NONE) =>
  questions
    .filter((q) => q.state === 'open')
    .sort(
      (a, b) => Number(putOff.has(a.id)) - Number(putOff.has(b.id)) || Date.parse(a.askedAt) - Date.parse(b.askedAt),
    );

/**
 * The question to draw. While the pointer or the focus is on the widget, it keeps the one it showed: the next one never
 * slides in under a click.
 */
function useShown(open: readonly Question[], flow: Flow | null, posting: Question | null) {
  const answering = flow?.question;
  const phase = flow?.phase;
  const [pointer, setPointer] = useState(false);
  const [focus, setFocus] = useState(false);
  const section = useRef<Element | null>(null);
  const last = useRef<Question>();
  const kept = pointer || focus ? open.find((q) => q.id === last.current?.id) : undefined;
  const shown = answering ?? posting ?? kept ?? open[0];
  // one that was answered somewhere else leaves at once: what takes its place must not get a click that was on its way
  const swappedAt = useRef(0);
  const acted = useRef(false);
  const before = last.current;
  const unasked = !acted.current || !flow;
  if (before && before.id !== shown?.id && unasked && !open.some((q) => q.id === before.id)) {
    swappedAt.current = Date.now();
  }
  acted.current = Boolean(answering ?? posting);
  last.current = shown;
  const justSwapped = () => Date.now() - swappedAt.current < SWAP_MS;
  // a button that goes away with the focus on it tells nobody: looked for when the widget draws something else
  const drawn = `${shown?.id}/${phase}`;
  useLayoutEffect(() => {
    if (focus && !section.current?.contains(document.activeElement)) setFocus(false);
  }, [focus, drawn]);
  const holds = {
    onPointerEnter: () => setPointer(true),
    onPointerLeave: () => setPointer(false),
    onFocus: (e: FocusEvent) => {
      section.current = e.currentTarget;
      setFocus(true);
    },
    onBlur: (e: FocusEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
    },
  };
  return { shown, holds, justSwapped };
}

/** Who asked, as the widget names them. */
export const askerOf = ({ asker }: Question): string =>
  asker?.kind === 'board' ? 'The board' : (asker?.team ?? asker?.label ?? 'The team');

/** "At 14:40: In the URL", the same in the heading of the widget of 3 × 1. */
function headDeadline({ defaultAt, options }: Question, now: number): string | null {
  const suggested = options.find((o) => o.suggested);
  return defaultAt && suggested ? `At ${when(defaultAt, now)}: ${suggested.label}` : null;
}

/** "At 14:40 it goes on with “In the URL”.", for a question that takes its suggestion by itself. */
function Deadline({ question, now }: { question: Question; now: number }) {
  const suggested = question.options.find((o) => o.suggested);
  if (!question.defaultAt || !suggested) return null;
  return (
    <span className="wg-s wg-one" title={suggested.label}>
      At {when(question.defaultAt, now)} it goes on with “{suggested.label}”.
    </span>
  );
}

interface ChoicesProps {
  question: Question;
  off: boolean;
  send: Api['send'];
  openTicket: () => void;
}

/** A button for an option: navy for the first, butter for the second. */
function Choice({ label, soft, off, onClick }: { label: string; soft: boolean; off: boolean; onClick: () => void }) {
  return (
    <button type="button" className={soft ? 'an an-soft' : 'an'} title={label} disabled={off} onClick={onClick}>
      <span>{label}</span>
    </button>
  );
}

/** Two answers. A third and more, and one that needs a reason, are given on the ticket. */
function Choices({ question, off, send, openTicket }: ChoicesProps) {
  const ordered = [...question.options].sort((a, b) => Number(b.suggested) - Number(a.suggested));
  const many = ordered.length > 2;
  const choose = (option: QuestionOption) =>
    option.needsReason ? openTicket() : send(question, { key: option.key }, option.label);
  return (
    <span className="wg-btns">
      {ordered.slice(0, many ? 1 : 2).map((o, i) => (
        <Choice key={o.key} label={o.label} soft={i > 0} off={off} onClick={() => choose(o)} />
      ))}
      {many && <Choice label="Other answers" soft off={off} onClick={openTicket} />}
    </span>
  );
}

interface FieldProps extends Omit<ChoicesProps, 'openTicket'> {
  /** What was typed so far. */
  text: string;
  setText: (text: string) => void;
}

/** A question without options: a field that takes the focus only when clicked, and "Send". */
function TextAnswer({ question, off, send, text, setText, row }: FieldProps & { row?: boolean }) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const words = text.trim();
    if (words && !off) send(question, { text: words }, 'Your answer');
  };
  return (
    <form className={row ? 'field-row' : 'wg-answer'} onSubmit={submit}>
      <input
        className="field wg-over"
        aria-label="Your answer"
        placeholder="Your answer"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <span className="wg-btns">
        {/* the press leaves the focus in the field: a call that waits for the typing stays out until it is sent */}
        <button type="submit" className="an" disabled={off} onMouseDown={(e) => e.preventDefault()}>
          Send
        </button>
      </span>
    </form>
  );
}

interface QuestionBodyProps {
  question: Question;
  more: number;
  /** Said in the heading instead of how many more wait. */
  right?: string | null;
  /** The widget of 3 × 1. */
  wide: boolean;
  /** At 3 × 1, why something did not happen: it takes the heading's place. */
  why?: string | null;
  children: ReactNode;
}

/** The question as the widget draws it, with what stands under it. */
function QuestionBody({ question, more, right, wide, why, children }: QuestionBodyProps) {
  const rest = more > 0 ? `${short(more)} more` : null;
  return (
    <>
      <Art size={wide ? '3x1' : '2x2'}>
        <Drawn
          own={wide ? SUN_WIDE : SUN_ART}
          paint={(d) => (wide ? d.big(404, 66, 71, 'warm') : d.big(238, 58, 64, 'warm'))}
        />
      </Art>
      {why ? <Why words={why} className="wg-one" /> : <Head right={right ?? rest}>{askerOf(question)} asks</Head>}
      <span className={wide ? 'wg-b b-17 up-5' : 'wg-b b-25 wg-ask'}>{question.text}</span>
      {children}
    </>
  );
}

/** The field and its button for a question without options. */
function FieldBody(props: FieldProps & { why: string | null; wide: boolean }) {
  const { question, why, wide } = props;
  if (wide) {
    return (
      <>
        <Head right={question.ticketId}>{askerOf(question)} asks</Head>
        {why ? <Why words={why} /> : <span className="wg-b wg-b-one up-5">{question.text}</span>}
        <TextAnswer key={question.id} {...props} row />
      </>
    );
  }
  return (
    <>
      <Head right={question.ticketId}>{askerOf(question)} asks</Head>
      <span className="wg-grow" />
      <span className="wg-b">{question.text}</span>
      {why && <Why words={why} />}
      <TextAnswer key={question.id} {...props} />
    </>
  );
}

/** The line under a question whose answer is on its way. */
function OnItsWay({ flow, why, off, undo }: { flow: Flow; why: string | null; off: boolean; undo: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!flow.adopted) button.current?.focus();
  }, [flow.adopted]);
  if (flow.phase === 'sending') {
    return (
      <>
        <output className="wg-s">{flow.said}: sending</output>
        {why && <Why words={why} />}
      </>
    );
  }
  return (
    <>
      <output className="wg-s">{flow.said}: sent in 10 s</output>
      {why && <Why words={why} />}
      <button ref={button} type="button" className="wg-link wg-over" disabled={off} onClick={undo}>
        Undo
      </button>
    </>
  );
}

/** What happens now, as far as the board says: the asker may still wait for something else. */
function goesOn(question: Question, row: Question | undefined): string {
  if (row && (row.waitsForOther || row.waitsForCheck)) return `Answered. ${sentLine(row)}`;
  // without a ticket the board cannot be asked whether the asker is still there
  return question.ticketId ? `Answered. ${askerOf(question)} goes on.` : 'Answered.';
}

interface AnsweredProps {
  question: Question;
  row?: Question;
  why: string | null;
  more: number;
  next: () => void;
}

function Answered({ question, row, why, more, next, wide }: AnsweredProps & { wide: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  // the focus comes along only when nobody took it elsewhere meanwhile
  useEffect(() => {
    const at = document.activeElement;
    if (at === document.body || button.current?.closest('section')?.contains(at)) button.current?.focus();
  }, []);
  return (
    <>
      <Head right={more > 0 ? `${short(more)} more` : null}>Your turn</Head>
      <span className="wg-grow" />
      {why && <Why words={why} />}
      <span className={`wg-b${wide ? '' : ' wg-done'}`}>{goesOn(question, row)}</span>
      <button ref={button} type="button" className="wg-link wg-over" onClick={next}>
        Show the next question
      </button>
    </>
  );
}

/** Nothing to answer: the next thing to do is what was done today. */
function NothingToAnswer({ done, why, wide }: { done: number; why: string | null; wide: boolean }) {
  return (
    <>
      <Head>Next up</Head>
      <span className="wg-grow" />
      {why && <Why words={why} />}
      {!wide && (
        <>
          <span className="wg-n">0</span>
          <span className="wg-b b-17">to answer</span>
        </>
      )}
      <span className="wg-b wg-b-one b-17">{short(done)} done today</span>
    </>
  );
}

/** How many questions wait, at 1 × 1: a click opens the one that has waited longest. */
function ToAnswer(props: WidgetProps) {
  const open = waiting(props.snapshot?.questions ?? [], props.later);
  const [first] = open;
  const long = open.length >= 1000;
  return (
    <Frame
      {...props}
      id="your_turn"
      name="Your turn"
      tone="orange"
      what="your questions"
      title={props.called ? undefined : first?.text}
      empty={!first}
      onOpen={first?.ticketId ? opener(props, first.ticketId) : undefined}
      openLabel="Open Your turn"
    >
      {first && !long && (
        <Art size="1x1">
          <Drawn own={SUN_SMALL} paint={(d) => d.big(112, 30, 46, 'warm')} />
        </Art>
      )}
      <span className={long ? 'wg-n n-42' : 'wg-n'}>{short(open.length)}</span>
      <span className="wg-b b-17 low">to answer</span>
    </Frame>
  );
}

/** How many questions wait, while a character asks the first of them beside this widget. */
function Counted({ open, ...props }: WidgetProps & { open: readonly Question[] }) {
  const [first] = open;
  return (
    <Frame
      {...props}
      id="your_turn"
      name="Your turn"
      tone="cream"
      what="your questions"
      empty={false}
      onOpen={first?.ticketId ? opener(props, first.ticketId) : undefined}
      openLabel="Open Your turn"
    >
      <span className="wg-n">{short(open.length)}</span>
      <span className="wg-b b-25 low">waiting for your answer</span>
    </Frame>
  );
}

/** The board's questions, with the one just taken back while the snapshot does not list it again. */
function useListed(snapshot: WidgetProps['snapshot'], restored: Question | null, forget: () => void): Question[] {
  // the snapshot the answer was taken back under is older than "Undo": only a later one is taken at its word
  const undoneUnder = useRef<WidgetProps['snapshot']>(null);
  useEffect(() => {
    if (!restored) undoneUnder.current = null;
    else if (!undoneUnder.current) undoneUnder.current = snapshot;
    else if (snapshot !== undoneUnder.current && snapshot?.questions?.some((q) => q.id === restored.id)) forget();
  }, [snapshot, restored, forget]);
  const listed = snapshot?.questions ?? [];
  return restored && !listed.some((q) => q.id === restored.id) ? [...listed, restored] : listed;
}

/** Why something did not happen, as said under `shown`: under another question it names the one it is about. */
function reasonUnder(failed: Failure | null, shown: Question | undefined): string | null {
  if (!failed) return null;
  if (failed.question.id === shown?.id) return failed.words;
  return `${failed.question.ticketId ?? 'The last question'}: ${failed.words}`;
}

/** The question that has waited longest, answered on Home. */
export function YourTurn(props: WidgetProps) {
  return props.size === '1x1' ? <ToAnswer {...props} /> : <Turn {...props} />;
}

interface TurnView {
  props: WidgetProps;
  shown: Question | undefined;
  flow: Flow | null;
  why: string | null;
  wide: boolean;
  more: number;
  sending: boolean;
  drafts: Record<string, string>;
  setText: (id: string, text: string) => void;
  send: Api['send'];
  openTicket: () => void;
  next: () => void;
  undo: () => void;
}

/** The question with its answers to pick from. */
function choicesBody(view: TurnView, shown: Question): ReactNode {
  const { props, why, wide, more, sending, send, openTicket } = view;
  // a question that can wait has no time to run out: it says so, with how many there are
  const calm = !wide && shown.level === 'can_wait' && !shown.defaultAt;
  // at 3 × 1 the time of the suggestion stands in the heading, and why nothing went in the line under it
  let under: ReactNode = null;
  if (calm) under = <span className="wg-s">It can wait. {more + 1} in all.</span>;
  else if (!wide) under = <Deadline question={shown} now={props.now} />;
  return (
    <QuestionBody
      question={shown}
      more={calm ? 0 : more}
      wide={wide}
      right={wide ? headDeadline(shown, props.now) : null}
      why={wide ? why : null}
    >
      {why && !wide ? <Why words={why} /> : under}
      <Choices question={shown} off={props.off || sending} send={send} openTicket={openTicket} />
    </QuestionBody>
  );
}

/** What "Your turn" shows: nothing to answer, an answer on its way or gone, or the question to answer. */
function bodyOf(view: TurnView): ReactNode {
  const { props, shown, flow, why, wide, more, sending, drafts, setText, send, next, undo } = view;
  const { snapshot, off } = props;
  let body: ReactNode;
  if (!shown) body = <NothingToAnswer done={snapshot?.doneToday ?? 0} why={why} wide={wide} />;
  else if (flow?.phase === 'answered')
    body = <Answered question={shown} row={flow.row} why={why} more={more} next={next} wide={wide} />;
  else if (flow) {
    body = (
      <QuestionBody question={shown} more={more} wide={wide} why={wide ? why : null}>
        <OnItsWay flow={flow} why={wide ? null : why} off={off} undo={undo} />
      </QuestionBody>
    );
  } else if (shown.options.length === 0) {
    const type = (text: string) => setText(shown.id, text);
    const field = { question: shown, off: off || sending, send, text: drafts[shown.id] ?? '', setText: type };
    body = <FieldBody {...field} why={why} wide={wide} />;
  } else {
    body = choicesBody(view, shown);
  }
  return body;
}

/** What was typed for each question: kept after "Undo"; after a reload only the board's held answer still has it. */
function useDrafts(focusBack: () => void) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const setText = (id: string, text: string) => setDrafts((all) => ({ ...all, [id]: text }));
  const takenBack = useCallback(
    (question: Question) => {
      focusBack();
      const text = question.answer?.text;
      if (text) setDrafts((all) => (all[question.id] ? all : { ...all, [question.id]: text }));
    },
    [focusBack],
  );
  return { drafts, setText, takenBack };
}

/** Where a click on a question leads: its ticket, or the board when it has none. */
function placeOf({ projectId, ticketId }: Question) {
  return ticketId
    ? ({ command: 'open-ticket', project: projectId, ticket: ticketId } as const)
    : ({ command: 'open-board', project: projectId } as const);
}

/** "Your turn" with its answers, at 2 × 2 and at 3 × 1. */
function Turn(props: WidgetProps) {
  const { snapshot, ask } = props;
  // F8: the button that was pressed goes away, so the focus goes to what took its place
  const focusBack = useFocusBack('.wg-btns button:not(:disabled)', 'input:not(:disabled)', '.wg-hit');
  // only the first answer of the board that Home reads: a later one was given somewhere else, and the next question
  // is what shows then
  const [first, setFirst] = useState<{ held?: Question } | null>(null);
  if (snapshot && !first) setFirst({ held: snapshot.answering?.[0] });
  const { drafts, setText, takenBack } = useDrafts(focusBack);
  const answer = useAnswer(first?.held, takenBack);
  const listed = useListed(snapshot, answer.restored, answer.forget);
  const open = waiting(listed, props.later).filter((q) => !answer.done.has(q.id));
  const { flow } = answer;
  const { shown, holds, justSwapped } = useShown(open, flow, answer.posting);
  const more = open.filter((q) => q.id !== shown?.id).length;
  const why = reasonUnder(answer.why, shown);
  const send: Api['send'] = (question, body, said) => {
    if (!justSwapped()) answer.send(question, body, said);
  };
  const sending = answer.posting !== null;
  const openTicket = () => shown && ask(placeOf(shown));
  const empty = !shown;
  const wide = props.size === '3x1';
  const answered = flow?.phase === 'answered';

  const body = bodyOf({
    props,
    shown,
    flow,
    why,
    wide,
    more,
    sending,
    drafts,
    setText,
    send,
    openTicket,
    next: answer.next,
    undo: answer.undo,
  });

  // the question already has its buttons on the card of the one who asks
  if (props.called && !flow && open.length > 0) return <Counted {...props} open={open} />;

  return (
    <>
      <Frame
        {...props}
        id="your_turn"
        name="Your turn"
        tone={answered ? 'paper' : 'orange'}
        what="your questions"
        face={`${shown?.id}/${flow?.phase}`}
        // once answered, the tooltip holds what happens now: the line may be cut
        title={shown && answered ? goesOn(shown, flow.row) : shown?.text}
        empty={empty}
        holds={holds}
        onOpen={shown?.ticketId && !flow ? openTicket : undefined}
        openLabel="Open Your turn"
      >
        {body}
      </Frame>
      {!wide && (
        <AsksOnTop
          question={!flow && props.state === 'ready' ? (shown ?? null) : null}
          snapshot={snapshot}
          off={props.off}
          onOpen={shown?.ticketId ? openTicket : undefined}
        />
      )}
    </>
  );
}
