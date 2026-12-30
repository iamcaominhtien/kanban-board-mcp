/** The text of an answer of Board AI and what the page adds to it: the cut list, where it comes from, the button. */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { LIST_SHOWN, clipList, lineRead, logFilters, sourceLine, withoutMarker } from './boardAnswerText';
import { notAsked, whyOff } from './HowItGoes';
import { clockText } from './roundText';
import { chatCoversThePage } from './dockRoom';
import './boardAnswer.css';
import { FadeAway } from './FadeAway';
import { fadeChat } from './motion';

const takeFocus = (el: HTMLElement | null) => el?.focus();

/** What stands where "Ask the team" was offered. */
interface Asking {
  /** When the team was asked: the sentence that says so takes the place of the button. */
  askedAt: number | string | null;
  /** Why a press put no question to the team, as sentences. */
  unasked: string | null;
  /** The board knows now why the team is quiet: there is nothing to press. */
  known: boolean;
  /** Why the button cannot be pressed now. */
  why: string | null;
}

/** How asking stands, by the press made here and by what the ticket says now. */
function useAsking(offer: AnswerOffer, since: string) {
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
  const pressed = ask.isSuccess && !unasked ? (ask.data?.askedAt ?? ask.submittedAt) : null;
  // what the ticket says now counts, not what held when the answer was written
  const off = line ? whyOff(line, online) : null;
  const state: Asking = {
    askedAt: pressed ?? asked,
    unasked,
    known: !!unasked && ask.data?.reason !== 'not_live' && !!line?.explains,
    why: offer.refused ?? (off && `${off}.`),
  };
  return { ...state, ask };
}

/** "Ask the team" under an answer: what was asked, or why it could not be. */
function AskTeam({
  offer,
  since,
  named,
}: Readonly<{
  offer: AnswerOffer;
  since: string;
  /** The answer speaks of the asked ticket alone, so the note beside the button does not repeat its key. */
  named: boolean;
}>) {
  const { askedAt, unasked, known, why, ask } = useAsking(offer, since);
  const plan = useId();
  const refusal = isAxiosError(ask.error) && ask.error.response?.status === 409 ? extractError(ask.error) : null;

  if (askedAt) {
    return (
      <output className="as-asked" tabIndex={-1} ref={ask.isSuccess ? takeFocus : undefined}>
        Asked at {clockText(new Date(askedAt))}. The answer comes on the ticket.
      </output>
    );
  }
  if (known) {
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
          <button type="button" className="as-btn" disabled title={why}>
            Ask the team
          </button>
        ) : (
          <>
            <button
              type="button"
              className="as-btn"
              ref={ask.isError ? takeFocus : undefined}
              aria-disabled={ask.isPending}
              aria-describedby={plan}
              onClick={() => {
                if (!ask.isPending) ask.mutate();
              }}
            >
              {ask.isError ? 'Try again' : 'Ask the team'}
            </button>
            <span className="as-plan" id={plan}>
              {named ? 'Uses your Claude plan' : `${offer.askTeam} · Uses your Claude plan`}
            </span>
          </>
        )}
      </div>
      {why && <p className="as-from">{why}</p>}
    </>
  );
}

/** Whether the words speak of this ticket and of no other one: then the button needs no key beside it. */
function onlyNames(text: string, ticket: string): boolean {
  const keys = new Set(text.match(/\b[A-Z][A-Z0-9]{0,9}-\d+\b/g));
  return keys.size === 1 && keys.has(ticket);
}

/** A finished answer of Board AI's chat. */
export function BoardAnswer({
  msg,
  chat,
  question,
  drawn,
}: Readonly<{
  msg: ChatMessage;
  chat: ChatDetail;
  /** What was asked: the line under the answer is in its language. */
  question: string;
  /** In the chat about the board: draw it as design/detail/answer.md does. Elsewhere the chat's own styles hold. */
  drawn?: boolean;
}>) {
  const ctx = useAssist();
  const [open, setOpen] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);
  // a turn the person stopped keeps its words as they came, the marked line too
  const said = msg.state === 'stopped' ? withoutMarker(msg.text) : msg.text;
  const clipped = useMemo(() => clipList(said), [said]);
  const sources = msg.context.sources ?? [];
  const offer = msg.context.offer;
  // an answer with a button says what to do next; the line is for one that only reports
  const line = offer ? null : sourceLine(sources, question);
  // "the log" in the line leads to the entries it speaks of
  // the design draws the line of a Vietnamese answer without a link
  const linked = line && !sources.some((s) => s.several) ? /^(From )(the log)(, .*)$/.exec(line) : null;
  const counted = sources.find((s) => s.counted);

  // the focus goes to the first key that came in with the rest of the list
  useEffect(() => {
    const box = textRef.current;
    if (!open || !box) return undefined;
    const go = () => {
      const lists = [...box.querySelectorAll('ul, ol')];
      const first = lists.find((list) => list.children.length > LIST_SHOWN)?.children[LIST_SHOWN];
      const key = first?.querySelector<HTMLElement>('.is-ticket-text');
      key?.focus();
      return !!key;
    };
    if (go()) return undefined;
    // a key is a link only once the board has said it is a ticket: the text waits with the focus until then
    box.focus();
    const linked = new MutationObserver(() => {
      if (document.activeElement !== box || go()) linked.disconnect();
    });
    linked.observe(box, { childList: true, subtree: true });
    return () => linked.disconnect();
  }, [open]);

  // what a key or a link opens leaves the chat open beside it; where there is no room for both, the chat makes way
  // and is there again when it is opened
  const makeWay = () => {
    if (chatCoversThePage() && ctx) fadeChat(ctx.close);
  };
  const openTicket = (ticketId: string) => {
    makeWay();
    ctx?.onOpenTicket(ticketId);
  };

  const toLog = (projectId: string, state: Parameters<typeof openLog>[2]) => {
    openLog(projectId, chat.projectId, state);
    makeWay();
  };
  const showRead = (read: AnswerSource) =>
    toLog(read.projectId ?? chat.projectId, { filters: logFilters(read), entry: null });

  return (
    <div className={drawn ? 'as-board as-drawn' : 'as-board'}>
      {/* a passage selected here can be replied to (quoteReplies.tsx) */}
      <div key={open ? 'all' : 'cut'} className="as-quotable as-words" ref={textRef} tabIndex={-1}>
        <MarkdownRenderer untrusted docs={{ projectId: chat.projectId, onOpenTicket: openTicket, ticketsAsText: true }}>
          {clipped && !open ? clipped.text : said}
        </MarkdownRenderer>
      </div>
      <FadeAway>
        {clipped && !open && (
          <button type="button" className="as-say-link" onClick={() => setOpen(true)}>
            Show all {clipped.total}
          </button>
        )}
      </FadeAway>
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
      {offer?.askTeam && (
        <AskTeam
          offer={offer}
          since={msg.createdAt}
          named={onlyNames(clipped && !open ? clipped.text : said, offer.askTeam)}
        />
      )}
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
