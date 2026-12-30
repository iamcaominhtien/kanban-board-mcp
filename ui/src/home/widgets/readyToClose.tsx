/** "Ready to close": a finished ticket that is still open. A click asks, then sets it to Done. */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { client } from '../../api/client';
import type { ReadyTicket } from '../types';
import { detailOf } from './detail';
import { useFocusBack } from './useFocusBack';
import { TICKS_ART } from './shelfArt';
import type { WidgetProps } from './types';
import { Art, Frame, Head } from './Widget';
import { WHY_MS } from './yourTurn';

interface Read {
  status: string;
  acceptanceCriteria?: { done: boolean }[];
}

/** Whether the board shows the ticket as Done: the reply to a change can be lost after the change was made. */
async function isDone(key: string): Promise<boolean> {
  try {
    const { data } = await client.get<Read>(`/tickets/${key}`);
    return data.status === 'done';
  } catch {
    return false;
  }
}

/**
 * Sets the ticket to Done, after reading it again: the list is a few seconds old, and a criterion added since keeps it
 * open.
 * @returns Why it stayed open, or `null`.
 */
async function close({ key, criteriaTotal }: ReadyTicket): Promise<string | null> {
  try {
    const { data } = await client.get<Read>(`/tickets/${key}`);
    if (data.status === 'done') return 'it is done already.';
    const criteria = data.acceptanceCriteria ?? [];
    if (criteria.length === 0 || criteria.some((c) => !c.done)) {
      return criteria.length > criteriaTotal ? 'a criterion was added.' : 'not every criterion is ticked.';
    }
    await client.patch(`/tickets/${key}/status`, { status: 'done' });
    return null;
  } catch (error) {
    if (await isDone(key)) return null;
    return detailOf(error) ?? 'the board did not answer.';
  }
}

/** What happens to the widget after its click: it asks, then it says what came of it. */
function useClosing(list: readonly ReadyTicket[]) {
  const [asked, setAsked] = useState<ReadyTicket | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [why, setWhy] = useState<{ words: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const still = useRef(false);

  useEffect(() => {
    if (!why) return undefined;
    const timer = setTimeout(() => setWhy(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [why]);

  // "closed" stays while nothing else is ready; with another ticket waiting it goes after a while
  const others = closed ? list.filter((t) => t.key !== closed).length : 0;
  useEffect(() => {
    if (!closed || !others) return undefined;
    const timer = setTimeout(() => setClosed(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [closed, others]);

  // a question about a ticket that is not ready any more is not asked further
  const gone = asked && !busy && !list.some((t) => t.key === asked.key);
  const focusBack = useFocusBack('.wg-hit');
  useEffect(() => {
    if (!gone || !asked) return;
    focusBack();
    setAsked(null);
    setWhy({ words: 'It is not ready to close any more.', key: asked.key });
  }, [gone, asked, focusBack]);

  const confirm = async (ticket: ReadyTicket) => {
    if (still.current) return;
    still.current = true;
    // the question goes away with the focus on it
    focusBack();
    setBusy(true);
    const failed = await close(ticket);
    still.current = false;
    setBusy(false);
    setAsked(null);
    if (failed) setWhy({ words: `Not closed: ${failed}`, key: ticket.key });
    else setClosed(ticket.key);
  };
  const ask = (ticket: ReadyTicket) => {
    setClosed(null);
    setWhy(null);
    setAsked(ticket);
  };

  const keep = () => {
    focusBack();
    setAsked(null);
  };
  return { asked, closed, why, busy, others, ask, keep, confirm };
}

interface ConfirmProps {
  ticket: ReadyTicket;
  off: boolean;
  onClose: () => void;
  onKeep: () => void;
}

function Confirm({ ticket, off, onClose, onKeep }: ConfirmProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
  }, []);
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    onKeep();
  };
  return (
    <>
      <Head>Close {ticket.key}?</Head>
      <span className="wg-s">It moves to Done and leaves this widget.</span>
      <span className="wg-grow" />
      <span className="wg-btns">
        <button ref={button} type="button" className="an" disabled={off} onClick={onClose} onKeyDown={escape}>
          Close
        </button>
        <button type="button" className="an an-soft" disabled={off} onClick={onKeep} onKeyDown={escape}>
          Keep
        </button>
      </span>
    </>
  );
}

const moreWait = (count: number) => (count === 1 ? '1 more waits.' : `${count} more wait.`);

function Closed({ ticket, others }: { ticket: string; others: number }) {
  const line = useRef<HTMLOutputElement>(null);
  // the buttons are gone and there may be nothing else to press: the words that say so take the focus they left
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    line.current?.setAttribute('tabindex', '-1');
    line.current?.focus();
  }, []);
  return (
    <>
      <Head>Ready to close</Head>
      <span className="wg-grow" />
      <output ref={line} className="wg-b">
        {ticket} is closed.
      </output>
      <span className="wg-s">{others ? moreWait(others) : 'No other ticket is waiting.'}</span>
    </>
  );
}

function Ready({ ticket, why }: { ticket: ReadyTicket; why: string | null }) {
  const tests = ticket.testsPass ? ', tests pass' : '';
  return (
    <>
      <Art size="2x1">{TICKS_ART}</Art>
      <Head>Ready to close</Head>
      <span className="wg-b up-8 w-180">{ticket.title}</span>
      {why ? (
        <span className="wg-s t-red w-180" role="alert">
          {why}
        </span>
      ) : (
        <span className="wg-s low">
          {ticket.criteriaDone} of {ticket.criteriaTotal} criteria{tests}
        </span>
      )}
    </>
  );
}

/** The first finished ticket that is still open, and closing it after a question. */
export function ReadyToClose(props: WidgetProps) {
  const list = props.snapshot?.readyToClose ?? [];
  const closing = useClosing(list);
  const { asked, closed } = closing;
  const next = list.find((t) => t.key !== closed);
  // the ticket after a closed one comes down into its place
  const [after, setAfter] = useState<string | null>(null);
  if (closed && after !== closed) setAfter(closed);
  const done = closed !== null;
  const empty = !asked && !next && !done;
  const ask = (ticket: ReadyTicket) => {
    setAfter(null);
    closing.ask(ticket);
  };
  const open = !asked && !done && next ? () => ask(next) : undefined;

  // under another ticket the reason says which one it is about
  const failed = closing.why;
  const why = failed && failed.key !== next?.key ? `${failed.key}: ${failed.words}` : (failed?.words ?? null);

  let body;
  if (asked) {
    const confirm = () => void closing.confirm(asked);
    body = <Confirm ticket={asked} off={props.off || closing.busy} onClose={confirm} onKeep={closing.keep} />;
  } else if (closed) body = <Closed ticket={closed} others={closing.others} />;
  else if (next) body = <Ready ticket={next} why={why} />;
  else {
    body = (
      <>
        <Head>Ready to close</Head>
        <span className="wg-grow" />
        {why && (
          <span className="wg-s t-red" role="alert">
            {why}
          </span>
        )}
        <span className="wg-s">No ticket is finished and still open.</span>
      </>
    );
  }

  return (
    <Frame
      {...props}
      id="ready_to_close"
      name="Ready to close"
      tone="green"
      what="finished tickets"
      face={`${asked?.key}/${closed}/${next?.key}`}
      title={asked || done ? undefined : next?.title}
      arrives={!done && !asked && after !== null && !closing.why}
      empty={empty}
      onOpen={open}
      openLabel="Close the ticket"
    >
      {body}
    </Frame>
  );
}
