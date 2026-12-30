import type { QueryKey } from '@tanstack/react-query';

/**
 * What a server announcement names, and which cached queries depend on it. A run's steps no longer come through
 * here: they are typed SSE events (`ai.step`, `ai.run`) that patch the cache (api/aiRunCache.ts).
 * An announcement with no topic, a topic nobody here knows, or an event of another kind means anything may have
 * changed, and everything is refetched.
 */
// What a ticket reaches in Docs: the pages it names (shown on the ticket), the pages' "Referenced by" and "Work on
// this page", the [[reference]] chips that show a ticket's title and status, a ticket's comments sent from a page
const TICKET_DOCS: QueryKey[] = [
  ['docs', 'ticket'],
  ['docs', 'backlinks'],
  ['docs', 'work'],
  ['docs', 'resolve'],
  ['docs', 'ticket-comments'],
];

const TOPIC_KEYS: Record<string, QueryKey[]> = {
  // The bell, the panel, the page and the feed of toasts (server/services/notifications.py publishes this)
  notifications: [['notifications']],
  // A ticket comment was added, edited, deleted or restored (server/api/tickets.py): the ticket, the lists that show
  // it, its activity, and the Docs pages and ticket links it names
  comments: [['ticket'], ['tickets'], ['wont_do_tickets'], ['project_activities'], ...TICKET_DOCS],
  // A ticket changed (the AI runner wrote a comment, its question, Pending, the work log; an AI moved or edited it):
  // the ticket, the lists that show it, the lane counts and its activity
  tickets: [
    ['ticket'],
    ['tickets'],
    ['wont_do_tickets'],
    ['ticket-lane-counts'],
    ['project_activities'],
    // the last ticket of an AI from outside
    ['ai', 'outside'],
  ],
  // A ticket's text changed (an AI's MCP tool wrote it): the Docs pages it names and the pages' backlinks
  ticket_docs: TICKET_DOCS,
  // Docs pages changed: every Docs query (tree, pages, comments, backlinks, a ticket's pages)
  docs: [['docs']],
  // Shared highlights on a page changed (kb-docs docs_highlights.rs): the pages' highlight lists only
  docs_highlights: [['docs', 'highlights']],
  // An AI from outside asked a question
  outside: [['ai', 'outside']],
  // The check of the log ended, its days changed or old texts were emptied. Not the pages being read.
  log: [
    ['ailog', 'care'],
    ['ailog', 'head'],
    ['ailog', 'entry'],
  ],
};

/** What an SSE message asks to refetch: topic names, or null for everything. */
export function topicsOf(data: string): string[] | null {
  if (!data || data[0] !== '{') return null;
  try {
    const j = JSON.parse(data) as { type?: unknown; topics?: unknown };
    // who a new comment notified (server/api/tickets.py): it comes right after the comment's own announcement
    if (j.type === 'comment_added') return ['comments'];
    // an AI team's suggestions on a page were added, accepted or rejected (kb-docs docs_suggestions.rs)
    if (j.type === 'docs_suggestions') return ['docs'];
    // someone highlighted, recoloured or removed a passage while reading (kb-docs docs_highlights.rs)
    if (j.type === 'docs_highlights') return ['docs_highlights'];
    if (j.type !== 'invalidate' || !Array.isArray(j.topics) || j.topics.length === 0) return null;
    return j.topics.filter((t): t is string => typeof t === 'string');
  } catch {
    return null;
  }
}

/** The query keys to refetch for these topics, or null when everything should be (null in, or an unknown topic). */
export function keysFor(topics: ReadonlySet<string> | null): QueryKey[] | null {
  if (!topics) return null;
  const keys: QueryKey[] = [];
  for (const t of topics) {
    const k = TOPIC_KEYS[t];
    if (!k) return null;
    keys.push(...k);
  }
  return keys;
}
