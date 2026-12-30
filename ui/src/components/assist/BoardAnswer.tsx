/** The text of an answer of Board AI and what the page adds to it: the cut list, where it comes from, the button. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { assistApi, assistKeys, useCheckinLine } from '../../api/assist';
import { extractError } from '../../api/extractError';
import { SEND_NOW } from '../../api/sendNow';
import { useOnline } from '../../hooks/useOnline';
import type { ChatDetail, ChatMessage } from '../../types/assist';
import type { AnswerOffer, AnswerSource } from '../../types/boardAnswer';
import { openLog } from '../aiteam/logLink';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useAssist } from './AssistContext';
import { LIST_SHOWN, clipList, lineRead, logFilters, sourceLine } from './boardAnswerText';
import { notAsked, whyOff } from './HowItGoes';
import { clockText } from './roundText';
import './boardAnswer.css';

const takeFocus = (el: HTMLElement | null) => el?.focus();

/** "Ask the team" under an answer: what was asked, or why it could not be. */
function AskTeam({ offer, since }: Readonly<{ offer: AnswerOffer; since: string }>) {
  const ticketId = offer.askTeam ?? '';
  const online = useOnline();
  const queryClient = useQueryClient();
  const { data: line } = useCheckinLine(offer.refused ? '' : ticketId);
  const ask = useMutation({
    mutationFn: () => assistApi.askTeam(ticketId),
    ...SEND_NOW,
    onSettled: () => queryClient.invalidateQueries({ queryKey: assistKeys.checkin(ticketId) }),
  });
  // a press that succeeded may still have asked nobody: the board knew already, or the question did not get there
  const unasked = ask.isSuccess && ask.data ? notAsked(ask.data, line, new Date()) : null;
  // asked from here, or from the ticket since this answer was written
  const latest = line?.checkin;
  const asked = latest?.state === 'asked' && Date.parse(latest.askedAt) >= Date.parse(since) ? latest.askedAt : null;
  const askedAt = ask.isSuccess && !unasked ? ask.submittedAt : asked;
  const lost = ask.data?.reason === 'not_live';
  // what the ticket says now counts, not what held when the answer was written
  const off = line ? whyOff(line, online) : null;
  const why = offer.refused ?? (off && `${off}.`);
  const refusal = isAxiosError(ask.error) && ask.error.response?.status === 409 ? extractError(ask.error) : null;

  if (askedAt) {
    return (
      <output className="as-asked" tabIndex={-1} ref={ask.isSuccess ? takeFocus : undefined}>
        Asked at {clockText(new Date(askedAt))}. The answer comes on the ticket.
      </output>
    );
  }
  if (unasked && !lost) {
    return (
      <output className="as-asked" tabIndex={-1} ref={takeFocus}>
        {unasked}
      </output>
    );
  }
  return (
    <>
      {ask.isError && (
        <p className="as-ask-failed" role="alert">
          Couldn&apos;t ask the team. Nothing was changed.{refusal && ` ${refusal}`}
        </p>
      )}
      {unasked && <output className="as-ask-failed">{unasked}</output>}
      <div className="as-offer">
        {why ? (
          <button type="button" className="ai-btn" disabled title={why}>
            Ask the team
          </button>
        ) : (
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
        )}
        {!why && <span className="as-plan">{ticketId} · Uses your Claude plan</span>}
      </div>
      {why && <p className="as-from">{why}</p>}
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
  // "the log" in the line leads to the entries it speaks of
  const linked = line?.match(/^(From |Từ )(the log|nhật ký)(, .*)$/);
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
  const showRead = (read: AnswerSource) =>
    toLog(read.projectId ?? chat.projectId, { filters: logFilters(read), entry: null });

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
      {line && !linked && <p className="as-from">{line}</p>}
      {linked && (
        <p className="as-from">
          {linked[1]}
          <button
            type="button"
            className="as-say-link as-in-line"
            onClick={() => {
              const read = lineRead(sources);
              if (read) showRead(read);
            }}
          >
            {linked[2]}
          </button>
          {linked[3]}
        </p>
      )}
      {counted && (
        <button type="button" className="as-say-link" onClick={() => showRead(counted)}>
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
