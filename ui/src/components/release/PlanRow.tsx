/** One ticket of the plan: its number, key, title and chip, and under them what keeps it from being ready. */
import { useEffect, useRef, useState } from 'react';
import type { ReleaseTicket } from '../../types/aiReleases';
import type { Chip } from '../ai/release/releaseLogic';
import { Button, StateChip, TextLink } from '../ai/release/releaseParts';
import { TicketQuestions } from '../ai/questions/TicketQuestions';
import { ANSWERED_WORDS, READY_WORDS, UNREAD_WORDS } from './planLogic';
import { FADE_IN, FRESH, GROW, SETTLED, leave, play, useChange } from './moves';

export interface PlanRowProps {
  ticket: ReleaseTicket;
  number: number;
  chip: Chip;
  projectId: string;
  releaseKey: string;
  /** A run of the plan writes or reads: what is known about the ticket is not said. */
  quiet: boolean;
  /** Whether the person may accept it here: the plan is a draft they can change. */
  canAccept: boolean;
  /** Why "Accept anyway" is off; null when it can be used. */
  off: string | null;
  accepting: boolean;
  /** The goal changed: a ticket that is not ready is changed by the person. */
  byHand: boolean;
  /** "Read again" under the ticket, when it alone was not read; null otherwise. */
  onReadAgain: (() => void) | null;
  /** "Read again" was pressed under this ticket and the reader is on it. */
  readingOnceMore: boolean;
  /** The ticket was just added: its title takes the focus. */
  takeFocus: boolean;
  onOpen: () => void;
  onAccept: () => void;
}

function Missing({ items }: Readonly<{ items: string[] }>) {
  if (!items.length) return null;
  return (
    <ul className="pl-missing">
      {items.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** The team asks the owner: the question opens under the ticket. */
function Asks({ ticket, projectId, releaseKey }: Readonly<Pick<PlanRowProps, 'ticket' | 'projectId' | 'releaseKey'>>) {
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLDivElement>(null);
  // the ticket fades before its question takes its place; closing is at once
  const answer = () => {
    if (open) setOpen(false);
    else leave(own.current?.closest('li') ?? null, () => setOpen(true));
  };
  return (
    <>
      <p>What the team cannot know is asked of you.</p>
      <div className="gl-row" ref={own}>
        <StateChip chip={{ text: 'Waits for your answer', tone: 'warn' }} mark="asks" />
        <Button small onClick={answer}>
          Answer
        </Button>
      </div>
      {open && <TicketQuestions projectId={projectId} ticketId={releaseKey} runId={ticket.ready?.answerRunId} />}
    </>
  );
}

/** What is said under a ticket whose reader or board check has something against it. */
function Lacking(props: Readonly<PlanRowProps>) {
  const { ticket, byHand, canAccept, off, accepting } = props;
  const ready = ticket.ready;
  if (!ready) return null;
  return (
    <>
      {ready.fixing && (
        <output className="gl-working">
          <span className="ck-spin" />
          {'The team is answering in the ticket'}
        </output>
      )}
      <Missing items={ready.missing} />
      {ready.reader.map((question) => (
        <p key={question}>
          <b>The reader asks:</b> {question}
        </p>
      ))}
      {byHand && (
        <>
          <p>Change the ticket yourself, then it is checked again.</p>
          <div className="gl-row">
            <Button small onClick={props.onOpen}>
              Open the ticket
            </Button>
          </div>
        </>
      )}
      {canAccept && !ready.fixing && (
        <div className="gl-row">
          <Button small busy={accepting} why={off} onClick={props.onAccept}>
            Accept anyway
          </Button>
        </div>
      )}
    </>
  );
}

function More(props: Readonly<PlanRowProps>) {
  const { ticket, quiet, onReadAgain } = props;
  const ready = ticket.ready;
  if (!ready) return null;
  if (ready.accepted) return <Missing items={ready.missing} />;
  if (ready.asks) return <Asks {...props} />;
  if (props.readingOnceMore) return <p>The board checks it, then the reader reads it.</p>;
  if (quiet || ready.reading) return null;
  if (ready.missing.length || ready.reader.length) return <Lacking {...props} />;
  if (ready.read) return <p>{ready.answered ? ANSWERED_WORDS : READY_WORDS}</p>;
  return (
    <>
      <p>{UNREAD_WORDS}</p>
      {onReadAgain && (
        <div className="gl-row">
          <TextLink onClick={onReadAgain}>Read again</TextLink>
        </div>
      )}
    </>
  );
}

/** One row of the plan's list. */
export function PlanRow(props: Readonly<PlanRowProps>) {
  const { ticket, number, chip, takeFocus } = props;
  const title = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const accepted = !!ticket.ready?.accepted;
  const row = useRef<HTMLLIElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!takeFocus) return;
    title.current?.focus();
    play(row.current, FRESH);
  }, [takeFocus]);
  // a ticket that was fixed stands out for a moment; one the reader has answered for comes to rest
  useChange(row, chip.text, (before) => (before === 'Not ready' && chip.text === 'Ready' ? FRESH : null));
  useChange(mark, chip.text, (before) => (before === 'Checking' && chip.text === 'Ready' ? SETTLED : null));
  const { fixing, asks, reading, read } = ticket.ready ?? {};
  useChange(more, [fixing, asks, reading, read, accepted].join(), () => (asks ? GROW : FADE_IN));
  useEffect(() => {
    // "Accept anyway" is gone with what it did: the focus stays on its ticket
    if (accepted && pressed.current) title.current?.focus();
  }, [accepted]);
  /** The ticket fades, then it opens. */
  const open = () => leave(row.current, props.onOpen);
  const accept = () => {
    pressed.current = true;
    props.onAccept();
  };
  return (
    <li className="pl-row" data-testid={`plan-row-${ticket.key}`} ref={row}>
      <span className="pl-n">{number}</span>
      <span className="rl-mono rl-muted">{ticket.key}</span>
      <span className="pl-name">
        <button type="button" className="pl-title" ref={title} onClick={open}>
          {ticket.title}
        </button>
      </span>
      <span className="pl-chip" ref={mark}>
        <StateChip chip={chip} mark={chip.text} />
      </span>
      <div className="pl-more" ref={more}>
        <More {...props} onAccept={accept} onOpen={open} />
      </div>
    </li>
  );
}
