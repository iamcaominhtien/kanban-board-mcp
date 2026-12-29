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
import { questionsApi } from '../../api/questions';
import type { AnswerBody, Question, QuestionOption } from '../../types/questions';
import { sentLine } from '../../components/ai/questions/words';
import { detailOf } from './detail';
import { useFocusBack } from './useFocusBack';
import { short, when } from './format';
import { SUN_ART } from './shelfArt';
import type { WidgetProps } from './types';
import { Art, Frame, Head } from './Widget';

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
  /** The board's row once the answer went: whether the asker still waits for something. */
  row?: Question;
}

interface Api {
  flow: Flow | null;
  why: string | null;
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
function useWatch(flow: Flow | null, setFlow: Dispatch<SetStateAction<Flow | null>>, gaveUp: (id: string) => void) {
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
        gaveUp(question.id);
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
function useAnswer(held: Question | undefined, onUndone: () => void): Api {
  const [flow, setFlow] = useState<Flow | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const busy = useRef(false);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    if (!why) return undefined;
    const timer = setTimeout(() => setWhy(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [why]);

  const gaveUp = useCallback((id: string) => {
    setWhy('Not sent: the run ended first.');
    setDone((ids) => new Set(ids).add(id));
    setFlow(null);
  }, []);
  useWatch(flow, setFlow, gaveUp);
  // answers this widget has followed: a snapshot a few seconds old still holds one that was taken back
  const followed = useRef(new Set<string>());
  useEffect(() => {
    if (!held || followed.current.has(held.id)) return;
    followed.current.add(held.id);
    const until = Date.now() + (held.undoLeftMs ?? 0);
    setFlow((f) => f ?? { phase: 'sent', question: held, said: saidOf(held), until });
  }, [held]);

  const send = useCallback(async (question: Question, body: AnswerBody, said: string) => {
    if (busy.current) return;
    busy.current = true;
    setWhy(null);
    try {
      followed.current.add(question.id);
      const row = await questionsApi.answer(question.id, body);
      const until = row.undoEndsAt ?? Date.now();
      setFlow({ phase: 'sent', question, said, until });
    } catch (error) {
      setWhy(`Not sent: ${detailOf(error) ?? 'the board did not answer.'}`);
    } finally {
      busy.current = false;
    }
  }, []);

  const undo = useCallback(async () => {
    if (!flow || busy.current) return;
    busy.current = true;
    try {
      await questionsApi.undo(flow.question.id);
      onUndone();
      setFlow(null);
    } catch (error) {
      setWhy(`Not undone: ${detailOf(error) ?? 'the board did not answer.'}`);
    } finally {
      busy.current = false;
    }
  }, [flow, onUndone]);

  const next = useCallback(() => {
    if (flow) setDone((ids) => new Set(ids).add(flow.question.id));
    setFlow(null);
  }, [flow]);

  return { flow, why, send, undo, next, done };
}

/** The open questions, the longest waiting first. */
const waiting = (questions: readonly Question[]) =>
  questions.filter((q) => q.state === 'open').sort((a, b) => Date.parse(a.askedAt) - Date.parse(b.askedAt));

/**
 * The question to draw. While the pointer or the focus is on the widget, it keeps the one it showed: the next one never
 * slides in under a click.
 */
function useShown(open: readonly Question[], flow: Flow | null, done: ReadonlySet<string>) {
  const answering = flow?.question;
  const phase = flow?.phase;
  const [pointer, setPointer] = useState(false);
  const [focus, setFocus] = useState(false);
  const section = useRef<Element | null>(null);
  const last = useRef<Question>();
  const kept = (pointer || focus) && !done.has(last.current?.id ?? '') ? last.current : undefined;
  const shown = answering ?? kept ?? open[0];
  last.current = shown;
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
  return { shown, holds };
}

/** Who asked, as the widget names them. */
export const askerOf = ({ asker }: Question): string =>
  asker?.kind === 'board' ? 'The board' : (asker?.team ?? asker?.label ?? 'The team');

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
  // without a ticket there is nowhere to give a third answer, but the board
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
function TextAnswer({ question, off, send, text, setText }: FieldProps) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const words = text.trim();
    if (words && !off) send(question, { text: words }, 'Your answer');
  };
  return (
    <form className="wg-answer" onSubmit={submit}>
      <input
        className="field wg-over"
        aria-label="Your answer"
        placeholder="Your answer"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <span className="wg-btns">
        <button type="submit" className="an" disabled={off}>
          Send
        </button>
      </span>
    </form>
  );
}

/** Why an answer did not go, for six seconds. */
const Why = ({ words }: { words: string }) => (
  <span className="wg-s t-red" role="alert">
    {words}
  </span>
);

/** The question as the widget draws it, with what stands under it. */
function QuestionBody({ question, more, children }: { question: Question; more: number; children: ReactNode }) {
  return (
    <>
      <Art size="2x2">{SUN_ART}</Art>
      <Head right={more > 0 ? `${short(more)} more` : null}>{askerOf(question)} asks</Head>
      <span className="wg-b b-25 wg-ask">{question.text}</span>
      {children}
    </>
  );
}

/** The field and its button for a question without options. */
function FieldBody(props: FieldProps & { why: string | null }) {
  const { question, why } = props;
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
    button.current?.focus();
  }, []);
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

function Answered({ question, row, why, more, next }: AnsweredProps) {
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
      <span className="wg-b wg-done">{goesOn(question, row)}</span>
      <button ref={button} type="button" className="wg-link wg-over" onClick={next}>
        Show the next question
      </button>
    </>
  );
}

/** Nothing to answer: the next thing to do is what was done today. */
function NothingToAnswer({ done, why }: { done: number; why: string | null }) {
  return (
    <>
      <Head>Next up</Head>
      <span className="wg-grow" />
      {why && <Why words={why} />}
      <span className="wg-n">0</span>
      <span className="wg-b b-17">to answer</span>
      <span className="wg-b wg-b-one b-17">{short(done)} done today</span>
    </>
  );
}

/** The question that has waited longest, answered on Home. */
export function YourTurn(props: WidgetProps) {
  const { snapshot, off, ask } = props;
  // F8: the button that was pressed goes away, so the focus goes to what took its place
  const focusBack = useFocusBack('.wg-btns button', '.wg-hit');
  const answer = useAnswer(snapshot?.answering?.[0], focusBack);
  // F2: what was typed is kept after "Undo"
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const open = waiting(snapshot?.questions ?? []).filter((q) => !answer.done.has(q.id));
  const { flow } = answer;
  const { shown, holds } = useShown(open, flow, answer.done);
  const more = open.filter((q) => q.id !== shown?.id).length;
  const openTicket = () => {
    if (!shown) return;
    if (shown.ticketId) ask({ command: 'open-ticket', project: shown.projectId, ticket: shown.ticketId });
    else ask({ command: 'open-board', project: shown.projectId });
  };
  const empty = !shown;
  const answered = flow?.phase === 'answered';

  let body: ReactNode;
  if (!shown) body = <NothingToAnswer done={snapshot?.doneToday ?? 0} why={answer.why} />;
  else if (flow?.phase === 'answered')
    body = <Answered question={shown} row={flow.row} why={answer.why} more={more} next={answer.next} />;
  else if (flow) {
    body = (
      <QuestionBody question={shown} more={more}>
        <OnItsWay flow={flow} why={answer.why} off={off} undo={answer.undo} />
      </QuestionBody>
    );
  } else if (shown.options.length === 0) {
    const setText = (text: string) => setDrafts((all) => ({ ...all, [shown.id]: text }));
    const field = { question: shown, off, send: answer.send, text: drafts[shown.id] ?? '', setText };
    body = <FieldBody {...field} why={answer.why} />;
  } else {
    body = (
      <QuestionBody question={shown} more={more}>
        {answer.why ? <Why words={answer.why} /> : <Deadline question={shown} now={props.now} />}
        <Choices question={shown} off={off} send={answer.send} openTicket={openTicket} />
      </QuestionBody>
    );
  }

  return (
    <Frame
      {...props}
      id="your_turn"
      name="Your turn"
      tone={answered ? 'paper' : 'orange'}
      what="your questions"
      face={`${shown?.id}/${flow?.phase}`}
      title={shown?.text}
      empty={empty}
      holds={holds}
      onOpen={shown?.ticketId && !flow ? openTicket : undefined}
      openLabel="Open Your turn"
    >
      {body}
    </Frame>
  );
}
