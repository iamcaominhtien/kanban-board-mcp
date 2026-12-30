/** The text of an answer of Board AI and what the page adds to it: the cut list, where it comes from, the button. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { assistApi, assistKeys, useCheckinLine } from '../../api/assist';
import { SEND_NOW } from '../../api/sendNow';
import type { ChatDetail, ChatMessage } from '../../types/assist';
import type { AnswerOffer } from '../../types/boardAnswer';
import { openLog } from '../aiteam/logLink';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useAssist } from './AssistContext';
import { LIST_SHOWN, clipList, sourceLine } from './boardAnswerText';
import { clockText } from './roundText';
import './boardAnswer.css';

const takeFocus = (el: HTMLElement | null) => el?.focus();

/** "Ask the team" under an answer: what was asked, or why it could not be. */
function AskTeam({ offer, since }: Readonly<{ offer: AnswerOffer; since: string }>) {
  const ticketId = offer.askTeam ?? '';
  const queryClient = useQueryClient();
  const { data: line } = useCheckinLine(offer.refused ? '' : ticketId);
  const ask = useMutation({
    mutationFn: () => assistApi.askTeam(ticketId),
    ...SEND_NOW,
    onSettled: () => queryClient.invalidateQueries({ queryKey: assistKeys.checkin(ticketId) }),
  });
  // asked from here, or from the ticket since this answer was written
  const latest = line?.checkin;
  const asked = latest?.state === 'asked' && Date.parse(latest.askedAt) >= Date.parse(since) ? latest.askedAt : null;
  const askedAt = ask.isSuccess ? ask.submittedAt : asked;

  if (offer.refused) {
    return (
      <>
        <div className="as-offer">
          <button type="button" className="ai-btn" disabled title={offer.refused}>
            Ask the team
          </button>
        </div>
        <p className="as-from">{offer.refused}</p>
      </>
    );
  }
  if (askedAt) {
    return (
      <output className="as-asked" tabIndex={-1} ref={ask.isSuccess ? takeFocus : undefined}>
        Asked at {clockText(new Date(askedAt))}. The answer comes on the ticket.
      </output>
    );
  }
  return (
    <>
      {ask.isError && (
        <p className="as-ask-failed" role="alert">
          Couldn&apos;t ask the team. Nothing was changed.
        </p>
      )}
      <div className="as-offer">
        <button
          type="button"
          className="ai-btn"
          ref={ask.isError ? takeFocus : undefined}
          aria-disabled={ask.isPending}
          onClick={() => {
            if (!ask.isPending) ask.mutate();
          }}
        >
          {ask.isError ? 'Try again' : 'Ask the team'}
        </button>
        <span className="as-plan">Uses your Claude plan</span>
      </div>
    </>
  );
}

/** A finished answer of Board AI's chat. */
export function BoardAnswer({
  msg,
  chat,
  question,
}: Readonly<{
  msg: ChatMessage;
  chat: ChatDetail;
  /** What was asked: the line under the answer is in its language. */
  question: string;
}>) {
  const ctx = useAssist();
  const [open, setOpen] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);
  const clipped = useMemo(() => clipList(msg.text), [msg.text]);
  const sources = msg.context.sources ?? [];
  const offer = msg.context.offer;
  // an answer with a button says what to do next; the line is for one that only reports
  const line = offer ? null : sourceLine(sources, question);
  const counted = sources.find((s) => s.counted);

  // the focus goes to the first key that came in with the rest of the list
  useEffect(() => {
    if (!open) return;
    const lists = [...(textRef.current?.querySelectorAll('ul, ol') ?? [])];
    const first = lists.find((list) => list.children.length > LIST_SHOWN)?.children[LIST_SHOWN];
    (first?.querySelector<HTMLElement>('.is-ticket-text') ?? textRef.current)?.focus();
  }, [open]);

  // where the chat leaves no room for the ticket beside it, it makes way; the chat is there again when it is opened
  const openTicket = (ticketId: string) => {
    if (document.documentElement.style.getPropertyValue('--as-chat-w') === '0px') ctx?.close();
    ctx?.onOpenTicket(ticketId);
  };

  const toLog = (projectId: string, state: Parameters<typeof openLog>[2]) => {
    openLog(projectId, chat.projectId, state);
    ctx?.close();
  };

  return (
    <div className="as-board">
      {/* a passage selected here can be replied to (quoteReplies.tsx) */}
      <div key={open ? 'all' : 'cut'} className="as-quotable" ref={textRef} tabIndex={-1}>
        <MarkdownRenderer untrusted docs={{ projectId: chat.projectId, onOpenTicket: openTicket, ticketsAsText: true }}>
          {clipped && !open ? clipped.text : msg.text}
        </MarkdownRenderer>
      </div>
      {clipped && !open && (
        <button type="button" className="as-say-link" onClick={() => setOpen(true)}>
          Show all {clipped.total}
        </button>
      )}
      {line && <p className="as-from">{line}</p>}
      {counted && (
        <button
          type="button"
          className="as-say-link"
          onClick={() => toLog(chat.projectId, { filters: { since: counted.since ?? undefined }, entry: null })}
        >
          Open them in the log
        </button>
      )}
      {offer?.askTeam && <AskTeam offer={offer} since={msg.createdAt} />}
      {offer?.undo && offer.entryId && (
        <button
          type="button"
          className="as-say-link"
          onClick={() => toLog(offer.projectId, { filters: {}, entry: offer.entryId ?? null })}
        >
          Undo it in the log
        </button>
      )}
    </div>
  );
}
