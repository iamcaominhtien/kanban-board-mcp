import { useEffect, useRef, useState } from 'react';
import { chosenActor } from '../../../api/actorHeader';
import { useOnline } from '../../../hooks/useOnline';
import type { AnswerBody, Question, QuestionOption } from '../../../types/questions';
import { hhmm, useNow } from '../aiUi';
import { Answered, Head, Note, OwnWords, Options, Said, Sending, TenSeconds, TryAgain } from './parts';
import css from './questionCard.module.css';
import { ReasonDialog } from './ReasonDialog';
import { focusCard, focusChoice, mayTakeFocus, useSteady } from './steady';
import { useCardActions, type CardActions } from './useCardActions';
import { useEscape } from './useEscape';
import { useReadOnly } from './useReadOnly';
import {
  answeredLine,
  answerWords,
  canChange,
  askerName,
  LOST,
  ON_ITS_WAY,
  OWNER,
  RIGHT,
  saysNothingNew,
  sentLine,
  wentOn,
} from './words';

/** How long "Sent" stays before the card shows the answer as it is read later. */
export const SENT_MS = 3000;
/** The seconds in which an answer can be taken back. */
const UNDO_SECONDS = 10;
const TEAM_GETS_IT = 'The team gets it as a message.';

/** Where a changed suggestion goes. An AI from outside already read the first one and does not ask again. */
function changeLine(q: Question): string | undefined {
  if (q.asker.kind === 'board') return q.action?.result;
  if (q.asker.kind !== 'outside') return TEAM_GETS_IT;
  if (!q.ticketId) return `${askerName(q)} may have gone on already: tell it yourself.`;
  return `It is a comment on ${q.ticketId}. ${askerName(q)} may have gone on: tell it yourself too.`;
}

/** What to do once an answer can no longer be taken back. The ticket chat would start a team of the board. */
export function lateLine(q: Question): string {
  if (q.asker.kind !== 'outside') return 'Already sent. To change it, write in the ticket chat.';
  return `Already sent. To change it, tell ${askerName(q)} itself.`;
}

export interface QuestionCardProps {
  question: Question;
  /** It arrived while the list was open. */
  justNow?: boolean;
  /** Set on a card that was opened by hand in a list: a click on its text folds it again. */
  onFold?: () => void;
  /** Without its heading and its text: what stands above it says them. */
  bare?: boolean;
  /** When the board last answered, shown while offline. A list says it once itself and leaves this out. */
  offlineSince?: string;
  /** Told when the card has something left to say (`true`) and when it has not: a list must not let it go. */
  onHold?: (holds: boolean) => void;
}

/** Why nothing on the card can be pressed; empty: it can. */
function useOff(noRight: boolean) {
  const online = useOnline();
  if (noRight) return RIGHT;
  return online ? '' : LOST;
}

/** Seconds left to take an answer back, from what the board said is left: its clock and this computer's may differ. */
export function useSecondsLeft(question: Question): number {
  const counting = question.state === 'answering';
  const now = useNow(250, counting);
  if (!counting || question.undoEndsAt === undefined) return 0;
  const left = Math.ceil((question.undoEndsAt - now) / 1000);
  return Math.min(UNDO_SECONDS, Math.max(0, left));
}

/** Whether this card saw the ten seconds: then it says "Sent" for a moment once they are over. */
function useWatched(state: Question['state']) {
  const [watched, setWatched] = useState(state === 'answering');
  if (state === 'answering' && !watched) setWatched(true);
  if (state === 'open' && watched) setWatched(false);
  useEffect(() => {
    if (!watched || state !== 'answered') return undefined;
    const timer = window.setTimeout(() => setWatched(false), SENT_MS);
    return () => window.clearTimeout(timer);
  }, [watched, state]);
  return watched;
}

/** Focus the option with this key; without one, the field. Not when the person is busy elsewhere by now. */
function focusOption(card: HTMLElement | null, key: string | undefined) {
  if (!mayTakeFocus(card)) return;
  const options = [...(card?.querySelectorAll<HTMLElement>('[data-option]') ?? [])];
  const at = options.find((o) => o.dataset.option === key) ?? card?.querySelector<HTMLElement>('input');
  focusChoice(at);
}

interface BodyProps {
  question: Question;
  actions: CardActions;
  off: string;
}

/** What the person typed and chose on this card; it outlives the states, so an Undo finds it again. */
function useDraft() {
  const [text, setText] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<QuestionOption | null>(null);
  const [changing, setChanging] = useState(false);
  return { text, setText, reasons, setReasons, asking, setAsking, changing, setChanging };
}

type Draft = ReturnType<typeof useDraft>;

function pick(option: QuestionOption, actions: CardActions, draft: Draft) {
  if (option.needsReason) draft.setAsking(option);
  else void actions.send({ key: option.key });
}

const sendWords = (actions: CardActions, draft: Draft) => () => void actions.send({ text: draft.text.trim() });

function SendFailed({ actions, body }: { actions: CardActions; body: AnswerBody }) {
  return (
    <Note tone="bad" action={<TryAgain sends onClick={() => void actions.send(body)} />}>
      Couldn't send. Nothing went out.
    </Note>
  );
}

/** The line that says what failed or changed, above the options. */
function Before({ question, actions, noRight, offlineSince }: BodyProps & QuestionCardProps & { noRight?: boolean }) {
  const { failure, notice } = actions;
  const online = useOnline();
  if (noRight) return <Note icon="lock">{RIGHT}</Note>;
  if (!online) {
    return offlineSince ? (
      <Note tone="warn">Not connected. This is what the board last said, at {offlineSince}.</Note>
    ) : null;
  }
  if (failure?.kind === 'send') return <SendFailed actions={actions} body={failure.body} />;
  if (failure?.kind === 'joined') return <Note tone="bad">{failure.words}</Note>;
  if (failure?.kind === 'later') return <Note tone="bad">Couldn't set the reminder. Nothing was changed.</Note>;
  if (notice !== 'undone') return null;
  return (
    <Note>
      {wentOn(question)
        ? 'Not sent. It goes on with the suggestion, as before.'
        : 'Not sent. The question is open again.'}
    </Note>
  );
}

/** The last line of an open card: when it goes on, and "Later". */
function Foot({ question, actions, off }: BodyProps) {
  if (wentOn(question)) {
    return (
      <div className={css.foot}>
        <Said icon="play">It went on with the suggestion. You can change it until the ticket is done.</Said>
      </div>
    );
  }
  const goesOn = question.defaultAt ? `At ${hhmm(question.defaultAt)} it goes on with the suggestion.` : '';
  if (question.remindAt) {
    return (
      <div className={css.foot}>
        <Said icon="clock">You are reminded at {hhmm(question.remindAt)}.</Said>
        {goesOn && <span>{goesOn}</span>}
      </div>
    );
  }
  return (
    <div className={css.foot}>
      <Said icon={goesOn ? 'clock' : 'pause'}>{goesOn || 'It waits for your answer.'}</Said>
      {!off && question.asker.kind !== 'outside' && (
        <>
          <span className={css.grow} />
          <button type="button" className={css.link} onClick={() => void actions.later()}>
            Later, remind me in 10 min
          </button>
        </>
      )}
    </div>
  );
}

function OpenBody(props: BodyProps & QuestionCardProps & { draft: Draft; noRight: boolean }) {
  const { question: q, actions, off, draft } = props;
  const failed = actions.failure?.kind === 'send' ? actions.failure.body.key : undefined;
  const taken = wentOn(q) ? q.options.find((o) => o.suggested)?.key : undefined;
  return (
    <>
      <Before {...props} />
      <Options options={q.options} chosen={failed} taken={taken} off={off} onPick={(o) => pick(o, actions, draft)} />
      {q.asker.kind !== 'board' && (
        <OwnWords
          text={draft.text}
          off={off}
          label={q.options.length ? 'Or answer in your own words' : 'Your answer'}
          onText={draft.setText}
          onSend={sendWords(actions, draft)}
        />
      )}
      <Foot question={q} actions={actions} off={off} />
    </>
  );
}

function SendingBody({ question: q, actions, draft }: BodyProps & { draft: Draft }) {
  const { pending } = actions;
  return (
    <>
      <Options options={q.options} chosen={pending?.key} off={ON_ITS_WAY} dim onPick={() => undefined} />
      {pending?.key === undefined && (
        <OwnWords
          text={draft.text}
          off={ON_ITS_WAY}
          label={q.options.length ? 'Or answer in your own words' : 'Your answer'}
          onText={draft.setText}
          onSend={() => undefined}
        />
      )}
      <Sending />
    </>
  );
}

function Counting({ question: q, actions, left }: BodyProps & { left: number }) {
  const words = answerWords(q.answer);
  if (actions.failure?.kind === 'undo' && left > 0) {
    return (
      <>
        <Note tone="bad" action={<TryAgain onClick={() => void actions.undo()} />}>
          Couldn't take it back. It goes out when the ten seconds are over.
        </Note>
        <div className={css.sent}>
          <span className={css.grow}>{words}</span>
        </div>
      </>
    );
  }
  // "Sent" only when the board says so: the seconds here are counted on this computer's clock
  const onItsWay = q.state === 'answering';
  return (
    <TenSeconds
      words={words}
      left={left}
      onItsWay={onItsWay}
      undoing={actions.undoing}
      focus={actions.answeredHere}
      onUndo={() => void actions.undo()}
      line={left > 0 || actions.undoing || onItsWay ? undefined : sentLine(q)}
    />
  );
}

/** The choices of a question that took its suggestion, with what a change means now. */
function changeOptions(q: Question): QuestionOption[] {
  const boards = q.asker.kind === 'board';
  return q.options.map((o) => {
    if (o.key === q.answer?.key) return { ...o, cost: boards ? 'It went on with this.' : 'It went on with this' };
    // the ticket has left the release meanwhile
    if (boards && o.key === 'once') return { ...o, cost: 'It comes back and gets one more try.' };
    return o;
  });
}

/** The line under a suggestion that was taken: what waits for it, or what the board did. */
function defaultedLine(q: Question): string | undefined {
  if (q.asker.kind === 'board') return q.action?.result;
  return q.waitsForOther || q.waitsForCheck ? sentLine(q) : undefined;
}

/** Why the answer a card sent did not count. */
function Refused({ actions }: Readonly<{ actions: CardActions }>) {
  const { failure } = actions;
  if (failure?.kind === 'joined') return <Note tone="bad">{failure.words}</Note>;
  if (failure?.kind === 'send') return <SendFailed actions={actions} body={failure.body} />;
  return null;
}

/** A question that took its suggestion: it can be changed while the work was stopped for it. */
function Defaulted({ question: q, actions, off, draft, keepIt }: BodyProps & { draft: Draft; keepIt: () => void }) {
  const changes = canChange(q);
  if (changes && draft.changing) {
    const current = q.answer?.key;
    return (
      <div className={css.stack}>
        <Refused actions={actions} />
        <Options options={changeOptions(q)} taken={current} off={off} onPick={(o) => pick(o, actions, draft)} />
        {q.asker.kind !== 'board' && (
          <OwnWords
            text={draft.text}
            off={off}
            label="Or answer in your own words"
            onText={draft.setText}
            onSend={sendWords(actions, draft)}
          />
        )}
        <div className={css.foot}>
          <button type="button" className={css.link} onClick={keepIt}>
            Keep it
          </button>
        </div>
      </div>
    );
  }
  const waits = q.waitsForOther || q.waitsForCheck;
  const change = changes && !off && (
    <button type="button" className={css.button} onClick={() => draft.setChanging(true)}>
      Change
    </button>
  );
  return (
    <>
      <Refused actions={actions} />
      {actions.notice === 'undone' && <Note>Not sent. It goes on with the suggestion, as before.</Note>}
      <Answered
        lead={waits ? 'Took the suggestion' : 'Went on with the suggestion'}
        words={answerWords(q.answer)}
        icon="clock"
        action={change}
        line={defaultedLine(q)}
      />
    </>
  );
}

/** Why a question that nobody answered is gone. */
function withdrawnWords(q: Question): string {
  if (q.ticketDeleted) return 'The ticket was deleted.';
  return q.asker.kind === 'board' ? 'No longer needed.' : 'No longer needed. The run was stopped.';
}

/** The card after the answer: the ten seconds, "Sent", or the answer as it is read later. */
function DoneBody(props: BodyProps & { draft: Draft; keepIt: () => void; left: number; watched: boolean }) {
  const { question: q, actions, watched } = props;
  if (q.state === 'withdrawn') {
    return (
      <div className={css.foot}>
        <Said icon="close">{withdrawnWords(q)}</Said>
      </div>
    );
  }
  if (q.state === 'defaulted') return <Defaulted {...props} />;
  const mine = q.answeredBy === (chosenActor() ?? OWNER);
  if (actions.notice === 'late') {
    return (
      <>
        <Note tone="warn">{lateLine(q)}</Note>
        <Answered lead={answeredLine(q, chosenActor() ?? OWNER)} words={answerWords(q.answer)} />
      </>
    );
  }
  if (q.askerGone && q.ticketId) {
    return (
      <Answered
        lead={answeredLine(q, chosenActor() ?? OWNER)}
        words={answerWords(q.answer)}
        line={`${askerName(q)} is gone. Your answer is a comment on ${q.ticketId}.`}
      />
    );
  }
  if (mine && (q.state === 'answering' || watched)) return <Counting {...props} />;
  if (q.changed && !saysNothingNew(q)) {
    return <Answered lead="Changed to" words={answerWords(q.answer)} line={changeLine(q)} />;
  }
  return (
    <Answered lead={answeredLine(q, chosenActor() ?? OWNER)} words={answerWords(q.answer)} line={q.action?.result} />
  );
}

function QuestionText({ text, onFold }: { text: string; onFold?: () => void }) {
  if (!onFold) return <div className={css.text}>{text}</div>;
  return (
    <button type="button" className={css.text} aria-expanded onClick={onFold}>
      {text}
    </button>
  );
}

/** One question of an AI or of the board, the same wherever it stands (design/detail/question.md). */
export function QuestionCard(props: QuestionCardProps) {
  const { question: q, justNow } = props;
  const noRight = useReadOnly(q.projectId);
  const actions = useCardActions(q);
  const { onHold } = props;
  useEffect(() => onHold?.(actions.holds), [actions.holds, onHold]);
  const draft = useDraft();
  const [changed, setChanged] = useState<string | null>(null);
  const off = useOff(noRight);
  const left = useSecondsLeft(q);
  const watched = useWatched(q.state);
  const card = useRef<HTMLElement>(null);
  const done = q.state !== 'open';
  const steady = useSteady(card);

  // the window closes when the question was answered meanwhile
  if (draft.asking && done && !canChange(q)) draft.setAsking(null);
  if (draft.changing && q.state !== 'defaulted') draft.setChanging(false);

  // after "Undo" the focus goes back to what was chosen; "Change" starts on the answer that counts
  const takenBack = useRef<string | undefined>(undefined);
  const undone = actions.notice === 'undone' && q.state !== 'answering';
  const open = q.state === 'open';
  useEffect(() => {
    if (!undone) return;
    if (open) focusOption(card.current, takenBack.current);
    else if (mayTakeFocus(card.current)) focusCard(card.current, { preventScroll: true });
  }, [undone, open]);
  const current = q.answer?.key;
  useEffect(() => {
    if (draft.changing) focusOption(card.current, current);
  }, [draft.changing, current]);
  // the controls of "Change" go: the focus stays on the card
  const keepIt = () => {
    focusCard(card.current, { preventScroll: true });
    draft.setChanging(false);
  };
  useEscape(card, (e) => {
    if (!draft.changing || draft.asking || draft.text) return;
    // or the ticket around the card would close with the same key
    e.preventDefault();
    keepIt();
  });
  const undo = () => {
    takenBack.current = current;
    return actions.undo();
  };

  const later = async () => {
    const set = await actions.later();
    if (set && mayTakeFocus(card.current)) {
      focusChoice(card.current?.querySelector<HTMLElement>('[data-option], input'));
    }
    return set;
  };

  /** Sends an answer, also once more after "Couldn't send"; when the held files changed, their window comes back. */
  const send = async (answer: AnswerBody) => {
    setChanged(null);
    const why = await actions.send(answer);
    if (why) {
      setChanged(why);
      draft.setAsking(q.options.find((option) => option.key === answer.key) ?? null);
    }
    return why;
  };

  const body = () => {
    const common = { ...props, noRight, actions: { ...actions, send, undo, later }, off, draft, keepIt };
    if (actions.pending) return <SendingBody {...common} />;
    if (q.state === 'open') return <OpenBody {...common} />;
    return <DoneBody {...common} left={left} watched={watched} />;
  };

  return (
    <article
      ref={card}
      className={`${css.scope} ${css.card}`}
      aria-label={`${askerName(q)} asks`}
      data-question={q.id}
      {...steady}
    >
      {!props.bare && (
        <>
          <Head question={q} done={done} justNow={justNow} />
          <QuestionText text={q.text} onFold={props.onFold} />
        </>
      )}
      {justNow && !done && (
        <div>
          <span className={`${css.chip} ${css.chipWork}`}>New</span>
        </div>
      )}
      {body()}
      {draft.asking && (
        <ReasonDialog
          question={q}
          option={draft.asking}
          reason={draft.reasons[draft.asking.key] ?? ''}
          changed={changed}
          onReason={(value) => draft.setReasons({ ...draft.reasons, [(draft.asking as QuestionOption).key]: value })}
          onCancel={() => {
            setChanged(null);
            draft.setAsking(null);
          }}
          onSend={(heldMark) => {
            const key = (draft.asking as QuestionOption).key;
            draft.setAsking(null);
            void send({ key, text: (draft.reasons[key] ?? '').trim(), heldMark });
          }}
        />
      )}
    </article>
  );
}
