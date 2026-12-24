import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useResolveTickets } from '../../api/docs';
import { useIdeaForTicket } from '../../api/ideas';
import type { Idea } from '../../types/idea';
import { TICKET_DOT, TICKET_KEY_SRC } from '../docs/editor/constants';
import { plural } from '../docs/docsShared';
import { BulbIcon } from './ideaShared';
import './ideas.css';
import { LineIcon } from '../ui/LineIcon';

interface IdeaLinks {
  /** Open the idea's page in the Idea Space, optionally on a tab (page, assumptions, evidence, comments, log, workspace, activity). */
  openIdea: (ideaId: string, tab?: string) => void;
}

const Ctx = createContext<IdeaLinks>({ openIdea: () => undefined });

/** Lets any ticket view open the idea it started as, without knowing how the app switches spaces. */
export const IdeaLinksProvider = Ctx.Provider;

/** The links a ticket view can follow into the Idea Space. */
export function useIdeaLinks(): IdeaLinks {
  return useContext(Ctx);
}

/**
 * The small lightbulb next to a ticket key on cards, list rows and the timeline. Hovering shows where it came
 * from and a link back. Only tickets promoted from an idea carry one.
 * @param props.ticketId - The ticket.
 * @param props.ideaId - The idea it came from (`fromIdeaId`); nothing is drawn without it.
 */
export function IdeaBulb({ ticketId, ideaId }: { ticketId: string; ideaId?: string | null }) {
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { openIdea } = useIdeaLinks();
  const info = useIdeaForTicket(open && ideaId ? ticketId : '');
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  if (!ideaId) return null;
  const idea = info.data?.fromIdea;

  return (
    <span
      className="is-bulb"
      data-testid="idea-bulb"
      aria-label={`Started as idea ${ideaId}`}
      onMouseEnter={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        timer.current = setTimeout(
          () => setOpen({ x: Math.min(window.innerWidth - 300, r.left), y: r.bottom + 6 }),
          200,
        );
      }}
      onMouseLeave={() => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setOpen(null), 150);
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <BulbIcon size={13} />
      {open && (
        <span
          className="is-hovercard"
          role="tooltip"
          style={{ left: open.x, top: open.y }}
          onMouseEnter={() => timer.current && clearTimeout(timer.current)}
          onMouseLeave={() => setOpen(null)}
        >
          <b>Started as an idea</b>
          <div className="is-muted">
            {idea
              ? [
                  idea.demand,
                  idea.assumptionsTotal
                    ? `${idea.assumptionsChecked} of ${idea.assumptionsTotal} assumptions checked`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || idea.title
              : ideaId}
          </div>
          <button
            type="button"
            className="is-link"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(null);
              openIdea(ideaId);
            }}
          >
            Open the idea
          </button>
        </span>
      )}
    </span>
  );
}

/**
 * "Started as an idea": the block of the ticket page that says where the ticket came from, what was already
 * confirmed and what is still to check, with links to the idea's log and activity.
 * @param props.ticketId - The ticket being viewed.
 * @param props.onOpenTicket - Open a test ticket.
 */
export function StartedAsIdea({
  ticketId,
  fromIdeaId,
  onOpenTicket,
}: {
  ticketId: string;
  fromIdeaId?: string | null;
  onOpenTicket: (id: string) => void;
}) {
  const { openIdea } = useIdeaLinks();
  const q = useIdeaForTicket(fromIdeaId ? ticketId : '');
  const idea = q.data?.fromIdea;
  if (!fromIdeaId || !idea) return null;
  return (
    <section
      className="is-root is-from-idea"
      style={{ flex: 'none' }}
      aria-label="Started as an idea"
      data-testid="started-as-idea"
    >
      <div className="is-label">Started as an idea</div>
      <div style={{ marginTop: 3 }}>
        <button type="button" className="is-link is-mono" onClick={() => openIdea(idea.id)}>
          {idea.id}
        </button>{' '}
        <span className="is-muted">
          {[
            idea.demand,
            idea.assumptionsTotal
              ? `${idea.assumptionsChecked} of ${idea.assumptionsTotal} assumptions checked first`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {idea.open.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div className="is-label">To check before closing</div>
          {idea.open.map((a) => (
            <div key={a.id} className="is-check-item">
              <span aria-hidden="true">
                <LineIcon name="square" size={13} />
              </span>
              <span>
                {a.text}
                {a.testTicketId ? (
                  <>
                    {' '}
                    <button type="button" className="is-link is-mono" onClick={() => onOpenTicket(a.testTicketId!)}>
                      test {a.testTicketId}
                    </button>
                  </>
                ) : (
                  <span className="is-muted"> · no test yet</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="is-links">
        <button type="button" className="is-link" onClick={() => openIdea(idea.id)}>
          Open the idea
        </button>
        <button type="button" className="is-link" onClick={() => openIdea(idea.id, 'log')}>
          Idea log ({idea.logCount})
        </button>
        <button type="button" className="is-link" onClick={() => openIdea(idea.id, 'activity')}>
          Idea activity
        </button>
      </div>
      {idea.confirmed.length > 0 && (
        <div className="is-muted" style={{ marginTop: 6 }}>
          {plural(idea.confirmed.length, 'assumption')} confirmed before it was built.
        </div>
      )}
    </section>
  );
}

/**
 * Shown on a ticket that tests an assumption: asks what the test showed when the ticket is closed.
 * @param props.ticketId - The ticket being viewed.
 */
export function TestsAssumption({
  ticketId,
  testsAssumptionId,
  closed,
  onAnswer,
}: {
  ticketId: string;
  testsAssumptionId?: string | null;
  closed: boolean;
  onAnswer: (ideaId: string, assumptionId: string, outcome: 'validated' | 'disproved' | 'unsure') => Promise<void>;
}) {
  const { openIdea } = useIdeaLinks();
  const q = useIdeaForTicket(testsAssumptionId ? ticketId : '');
  const t = q.data?.tests;
  const [done, setDone] = useState<string | null>(null);
  if (!testsAssumptionId || !t) return null;
  const open = t.status === 'untested' || t.status === 'testing';
  return (
    <section
      className="is-root is-from-idea"
      style={{ flex: 'none' }}
      aria-label="Tests an assumption"
      data-testid="tests-assumption"
    >
      <div className="is-label">Tests an assumption of an idea</div>
      <div style={{ margin: '4px 0' }}>“{t.text}”</div>
      <div className="is-muted">
        Impact if wrong: {t.impact} · {done ?? t.status}{' '}
        <button type="button" className="is-link" onClick={() => openIdea(t.ideaId)}>
          Open the idea
        </button>
      </div>
      {closed && open && !done && (
        <div className="is-ask">
          <b>Did the test show that this is true?</b>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {(
              [
                ['validated', 'Yes, validated'],
                ['disproved', 'No, disproved'],
                ['unsure', 'Not sure yet'],
              ] as const
            ).map(([o, label]) => (
              <button
                key={o}
                type="button"
                className="is-btn is-btn-sm"
                onClick={async () => {
                  await onAnswer(t.ideaId, t.assumptionId, o);
                  setDone(o === 'unsure' ? 'not sure yet' : o);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** The most tickets Linked lists before "Show all". */
const RELATED_SHOWN = 6;

/**
 * The ticket keys mentioned in a page's text, each once, in the order they appear. Keys inside code and inside an
 * address are left out, as the page does not draw them as tickets.
 * @param body - The page's Markdown.
 */
export function mentionedTickets(body: string): string[] {
  const text = body
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\bhttps?:\/\/\S+/g, ' ');
  return [...new Set(text.match(new RegExp(`(?<![\\w\\-/])${TICKET_KEY_SRC}\\b(?!-)`, 'g')) ?? [])];
}

/** The tickets mentioned in an idea's page that exist, in the order they appear, without those `leftOut`. */
function useMentionedTickets(body: string, projectOf: (key: string) => string | undefined, leftOut: Set<unknown>) {
  // the server takes a limited number of references at once
  const keys = mentionedTickets(body)
    .filter((k) => !leftOut.has(k))
    .slice(0, 100);
  const groups = [...new Set(keys.map(projectOf))].flatMap((projectId) =>
    projectId ? [{ projectId, keys: keys.filter((k) => projectOf(k) === projectId) }] : [],
  );
  const known = useResolveTickets(groups);
  return [...known].sort((a, b) => keys.indexOf(a.key!) - keys.indexOf(b.key!));
}

/** The keys an idea is linked to by itself: its ticket, its test tickets and the ticket it came from. */
function ownTickets(idea: Idea): string[] {
  const source =
    idea.sourceRef.id && new RegExp(`^${TICKET_KEY_SRC}$`).test(idea.sourceRef.id) ? idea.sourceRef.id : null;
  const keys = [idea.ticket?.id, ...idea.assumptions.map((a) => a.testTicketId), source];
  return [...new Set(keys.filter((k): k is string => !!k))];
}

/**
 * The tickets linked to an idea, each once: its own, then those its page mentions.
 * @param projectOf - The project a ticket key belongs to.
 */
export function useLinkedTickets(idea: Idea, projectOf: (key: string) => string | undefined): string[] {
  const own = ownTickets(idea);
  return [...own, ...useMentionedTickets(idea.body, projectOf, new Set(own)).map((r) => r.key!)];
}

/**
 * The "related" rows of Linked: the tickets mentioned in the idea's page that exist, without the idea's own ticket,
 * its test tickets and the ticket it came from, which have rows of their own.
 * @param props.projectOf - The project a ticket key belongs to: a page may name tickets of other projects.
 */
export function RelatedTickets({
  idea,
  projectOf,
  onOpen,
}: {
  idea: Idea;
  projectOf: (key: string) => string | undefined;
  onOpen: (ticketId: string) => void;
}) {
  const [all, setAll] = useState(false);
  const own = new Set([idea.ticket?.id, idea.sourceRef.id, ...idea.assumptions.map((a) => a.testTicketId)]);
  const found = useMentionedTickets(idea.body, projectOf, own);
  return (
    <>
      {(all ? found : found.slice(0, RELATED_SHOWN)).map((r) => (
        <div key={r.key} className="is-linked-row">
          <button
            type="button"
            className="is-ticket-chip is-chip-btn"
            title={r.title || undefined}
            onClick={() => onOpen(r.key!)}
          >
            <span className="is-dot" style={{ background: TICKET_DOT[r.ticketStatus ?? ''] ?? '#9AA8A0' }} />
            {r.key}
          </button>
          <span className="is-muted">related</span>
        </div>
      ))}
      {!all && found.length > RELATED_SHOWN && (
        <button type="button" className="is-link" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(true)}>
          Show all {found.length} related tickets
        </button>
      )}
    </>
  );
}
