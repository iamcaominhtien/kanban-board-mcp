import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OutsideAvatar, OutsideBadge, OutsideName } from './outside/OutsideName';
import type { Comment, Member } from '../types/ticket';
import { useToast } from './Toast';
import { MarkdownRenderer } from './MarkdownRenderer';
import { Composer } from './comments/Composer';
import { AiAvatar, useAiBoardState } from './ai/aiUi';
import { useTicketRuns } from '../api/ai';
import { ASK_AI_EVENT } from './ai/AiTicketContext';
import type { SendOpts } from './ai/ComposerAi';
import { useAiSuggest } from './ai/useMentionList';
import { useAnswerFocus } from './ai/answerFocus';
import { ThreadQuestion, isCardedNote } from './ai/questions/ThreadQuestion';
import { useTicketCards } from './ai/questions/TicketQuestions';
import { AnswerTransitions, ThreadChip, AiBadge, RoleChip, RunWorkingRow, type ThreadState } from './ai/AiThread';
import type { AiRun } from '../types/ai';
import type { Question } from '../types/questions';

const AI_KIND: Record<string, string> = {
  summary: 'AI summary',
  failed: 'Run failed',
  chat_answer: 'From chat',
};
import { Icon } from './docs/Icon';
import type { SuggestMember } from './docs/RefSuggester';
import { getAvatarColors } from './MemberAvatar';
import {
  UNDO_MS,
  exactTime,
  personFor,
  draftKey,
  queueKey,
  readJson,
  relative,
  unsentKey,
  writeJson,
  type Person,
  type QueuedComment,
} from './comments/commentUtils';
import { CollapsedComposer } from './comments/CollapsedComposer';
import { LineIcon } from './ui/LineIcon';
import { ideaPlace } from './ideas/ideaSource';
import { extractError } from '../api/extractError';

interface CommentsSectionProps {
  ticketId: string;
  projectId: string;
  comments: Comment[];
  members?: Member[];
  currentMember?: Member | null;
  reporterId?: string | null;
  assigneeId?: string | null;
  /** First load of the ticket still running. */
  isLoading?: boolean;
  /** A comment to scroll to and tint (from Activity "View comment" or a #comment-id link). */
  focusCommentId?: string | null;
  onFocusHandled?: () => void;
  /** Resolve with the saved comment id, reject when the server could not be reached. */
  onAdd: (text: string, opts?: SendOpts) => Promise<unknown>;
  onEdit: (id: string, text: string) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onRestore: (id: string) => Promise<unknown>;
  /** One more action for the bar of a comment, given its author's name ("Use as evidence" on a ticket of an idea). */
  extraAction?: (c: Comment, author: string) => React.ReactNode;
}

interface Ghost {
  comment: Comment;
  index: number;
}
interface Failed {
  id: string;
  text: string;
  at: string;
  opts?: SendOpts;
  /** The comments the thread had when this was sent. */
  known?: string[];
  /** Another unsent comment has had the same words: a comment with them in the thread may be either one. */
  twin?: boolean;
  /** What the server answered; unset when nothing came back. */
  why?: string;
}

/** The run shown as working in the thread: one that asks shows its cards instead. */
function workingRun(active: AiRun | undefined, questions: Question[]): AiRun | undefined {
  const asks = active?.state === 'needs_input' && questions.some((q) => q.runId === active.id);
  return asks ? undefined : active;
}

/** `text` without the full stops and white space it ends with. */
function withoutStops(text: string): string {
  let end = text.length;
  while (end > 0 && /[.\s]/.test(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

/** The line under a comment that was not sent: the server's own words when it answered, else that it did not. */
function whyNotSent(why?: string): string {
  return why
    ? `Not saved: ${withoutStops(why)}. Your text is kept; nothing was lost.`
    : "Couldn't reach the server. Your text is kept; nothing was lost.";
}

const COLLAPSE_CHARS = 1200;
const COLLAPSE_LINES = 8;
const THREAD_COLLAPSE_OVER = 6;
const TAIL = 4;

const STYLE = `
.cm-bar { opacity: 0; transition: opacity .12s; }
.cm-row:hover .cm-bar, .cm-row:focus-within .cm-bar, .cm-bar.cm-bar-on { opacity: 1; }
.cm-time { border-bottom: 1px dotted #9AA8A0; cursor: default; position: relative; }
.cm-time .cm-tt { display: none; position: absolute; left: 0; bottom: calc(100% + 6px); background: #1E2A22; color: #fff; font-size: 12px; font-weight: 500; padding: 6px 10px; border-radius: 6px; white-space: nowrap; z-index: 20; box-shadow: 0 4px 14px rgba(30,42,34,.28); }
.cm-time:hover .cm-tt { display: block; }
.cm-tint { animation: cm-tint 2.2s ease-out; }
@keyframes cm-tint { 0%, 70% { background: #E4F1E8; } 100% { background: transparent; } }
.mc-bar { animation: cm-load 1.1s ease-in-out infinite alternate; }
@keyframes cm-load { from { width: 25%; } to { width: 85%; } }
.cm-sk { background: linear-gradient(90deg,#EEF3EF,#F6FAF7,#EEF3EF); background-size: 200% 100%; animation: cm-sk 1.2s linear infinite; border-radius: 6px; }
@keyframes cm-sk { to { background-position: -200% 0; } }
.cm-sort-btn:hover { background: #F6FAF7; border-color: #C7D2CB; color: #1E2A22; }
`;

/** The face beside a comment: an outside AI's, a team AI's, or the person's. */
function CommentAvatar({
  outside,
  ai,
  person,
}: {
  outside: boolean;
  ai?: { color?: string; name: string };
  person: Person;
}) {
  if (outside) return <OutsideAvatar size={24} />;
  if (ai) return <AiAvatar color={ai.color} size={28} title={ai.name} />;
  return <Avatar person={person} />;
}

function Avatar({ person, dashed }: { person: Person; dashed?: boolean }) {
  return (
    <div
      title={person.name}
      style={{
        width: 28,
        height: 28,
        borderRadius: '50%',
        background: person.bg,
        color: person.color,
        fontSize: 11,
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        userSelect: 'none',
        opacity: dashed ? 0.7 : 1,
      }}
    >
      {person.initials}
    </div>
  );
}

function Collapsible({ text, report }: { text: string; report?: boolean }) {
  // a team's closing report shows whole (its usage line is the last line): only a very long one folds
  const long = report
    ? text.length > 3000 || text.split('\n').length > 60
    : text.length > COLLAPSE_CHARS || text.split('\n').length > COLLAPSE_LINES;
  const [open, setOpen] = useState(false);
  if (!long) return <MarkdownRenderer>{text}</MarkdownRenderer>;
  return (
    <div>
      <div style={{ position: 'relative', maxHeight: open ? undefined : 190, overflow: 'hidden' }}>
        <MarkdownRenderer>{text}</MarkdownRenderer>
        {!open && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 48,
              background: 'linear-gradient(rgba(255,255,255,0),#FFFFFF)',
            }}
          />
        )}
      </div>
      <button
        type="button"
        data-testid="comment-show-more"
        onClick={() => setOpen((o) => !o)}
        style={{
          border: 'none',
          background: 'none',
          padding: '4px 0 0',
          cursor: 'pointer',
          color: '#2E6F40',
          fontWeight: 700,
          fontSize: 12.5,
          fontFamily: 'inherit',
        }}
      >
        {open ? 'Show less' : 'Show more'}
      </button>
    </div>
  );
}

const barBtn = (danger?: boolean, on?: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 9px',
  border: 'none',
  borderRadius: 6,
  cursor: 'pointer',
  background: on ? '#FBE7E4' : 'none',
  color: danger ? '#C4432A' : '#3A4A3E',
  fontFamily: 'inherit',
  fontSize: 12.5,
  fontWeight: 600,
});

/**
 * Comment thread with composer, mentions, edit, delete and undo.
 * @param props.currentMember - Member the new comments are written as.
 * @param props.reporterId - Ticket reporter member id, used for author badges.
 * @param props.assigneeId - Ticket assignee member id, used for author badges.
 * @param props.isLoading - First load of the ticket is still running.
 * @param props.focusCommentId - Comment to scroll to and tint (from "View comment" or a `#comment-id` link).
 * @param props.onFocusHandled - Called once the focused comment has been scrolled to.
 * @param props.onAdd - Called with the text; resolves when saved, rejects if the server could not be reached.
 * @param props.onEdit - Called with the comment id and new text; same promise contract as `onAdd`.
 * @param props.onDelete - Called with the comment id to delete (undoable via `onRestore`).
 * @param props.onRestore - Called with the id of a deleted comment to restore.
 */
export function CommentsSection({
  ticketId,
  projectId,
  comments,
  members = [],
  currentMember,
  reporterId,
  assigneeId,
  isLoading = false,
  focusCommentId,
  onFocusHandled,
  onAdd,
  onEdit,
  onDelete,
  onRestore,
  extraAction,
}: CommentsSectionProps) {
  const toast = useToast();
  const { members: aiMembers } = useAiBoardState();
  const aiRunsData = useTicketRuns(ticketId).data;
  const aiRuns: AiRun[] = useMemo(() => aiRunsData ?? [], [aiRunsData]);
  // the team at work on this ticket, shown in the thread while its run is queued, working or asking
  const activeRun = aiRuns.find((r) => ['queued', 'starting', 'running', 'needs_input'].includes(r.state));
  const { query: questionsQuery, rows: questions } = useTicketCards(projectId, ticketId);
  const working = workingRun(activeRun, questions);
  const askRef = useRef<HTMLDivElement>(null);
  const firstOpen = questions.find((q) => q.state === 'open' && q.level === 'stops');
  useAnswerFocus(firstOpen ? ticketId : null, askRef);
  const rootRef = useRef<HTMLDivElement>(null);
  const [composing, setComposing] = useState(false);
  // the text of an unsent comment, or a mention from a hover card, put below what the open box holds
  const [added, setAdded] = useState<{ n: number; text: string }>();
  // the team an unsent comment was being sent to, offered again when its words are taken back into the box
  const [editAsk, setEditAsk] = useState<string>();
  // how often words were put into the open box: a send that ends after that must not close it
  const putIn = useRef(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  // sent and never confirmed: kept in the browser, or a reload would lose the words
  const [failed, setFailed] = useState<Failed[]>(() => readJson<Failed[]>(unsentKey(ticketId), []));
  const [queue, setQueue] = useState<QueuedComment[]>(() => readJson<QueuedComment[]>(queueKey(ticketId), []));
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [expandedMiddle, setExpandedMiddle] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>(() => {
    try {
      const saved = localStorage.getItem('kanban.comments.sortOrder');
      if (saved === 'oldest' || saved === 'newest') return saved;
    } catch {
      // ignore
    }
    // Newest first by default: wave 3 put it back as a feature kept (the design draws oldest first; the toggle switches)
    return 'newest';
  });

  const me = useMemo<Person>(
    () =>
      currentMember
        ? personFor(currentMember.name, members.length ? members : [currentMember])
        : { name: 'You', initials: 'ME', bg: '#DCEEE1', color: '#2E6F40' },
    [currentMember, members],
  );
  const isMine = (c: Comment) =>
    c.author === 'user' || (!!currentMember && (c.author === currentMember.name || c.author === currentMember.id));
  const author = currentMember?.name ?? 'user';

  const aiRows = useAiSuggest();
  const aiAssignee = assigneeId && aiMembers.get(assigneeId)?.kind === 'ai' ? assigneeId : null;
  const suggestMembers = useMemo<SuggestMember[]>(() => {
    const people = members.filter((m) => (m.kind ?? 'human') === 'human');
    const onTicket = new Map<string, string>();
    if (assigneeId) onTicket.set(assigneeId, 'Assignee');
    if (reporterId && !onTicket.has(reporterId)) onTicket.set(reporterId, 'Reporter');
    for (const c of comments) {
      const m = people.find((x) => x.id === c.author || x.name.toLowerCase() === c.author.toLowerCase());
      if (m && !onTicket.has(m.id)) onTicket.set(m.id, 'Commented');
    }
    const row = (m: Member, group: string, note: string): SuggestMember => ({
      id: m.id,
      name: m.name,
      group,
      note,
      ...getAvatarColors(m.color),
    });
    // With AI members in the project the list reads People / AI; without, the people keep their own groups
    const withAi = aiRows.length > 0;
    const first = [...onTicket.entries()].flatMap(([id, note]) => {
      const m = people.find((x) => x.id === id);
      return m ? [row(m, withAi ? 'People' : 'On this ticket', note)] : [];
    });
    const rest = people
      .filter((m) => !onTicket.has(m.id))
      .map((m) => row(m, withAi ? 'People' : 'Everyone else', m.id === currentMember?.id ? 'You' : ''));
    return [...first, ...rest, ...aiRows];
  }, [members, comments, assigneeId, reporterId, currentMember, aiRows]);

  // ---- offline queue -----------------------------------------------------
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  const saveQueue = useCallback(
    (q: QueuedComment[]) => {
      setQueue(q);
      writeJson(queueKey(ticketId), q);
    },
    [ticketId],
  );
  const flushing = useRef(false);
  useEffect(() => {
    if (!online || queue.length === 0 || flushing.current) return;
    flushing.current = true;
    void (async () => {
      let rest = [...queue];
      for (const item of queue) {
        try {
          await onAdd(item.text);
          rest = rest.filter((q) => q.id !== item.id);
          saveQueue(rest);
        } catch {
          break;
        }
      }
      flushing.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, queue.length]);

  // ---- sending -----------------------------------------------------------
  /** "Edit" on an unsent comment: its words go into the box, below what is already typed there. */
  function takeIntoBox(text: string) {
    if (composing) {
      putIn.current += 1;
      setAdded((a) => ({ n: (a?.n ?? 0) + 1, text }));
      return;
    }
    const box = readJson<string>(draftKey(ticketId), '');
    writeJson(draftKey(ticketId), !box.trim() || box.trim() === text.trim() ? text : `${box}\n\n${text}`);
    setComposing(true);
  }
  async function send(text: string, opts?: SendOpts, retryId?: string) {
    if (!retryId) setEditAsk(undefined);
    if (!online) {
      saveQueue([...queue, { id: `q-${Date.now()}`, text, author, at: new Date().toISOString() }]);
      closeComposer();
      return;
    }
    const known = comments.map((c) => c.id);
    const id = retryId ?? `f-${Date.now()}`;
    const same = (f: Failed) => f.id !== id && f.text.trim() === text.trim();
    const twin = failed.some(same) || failed.some((f) => f.id === id && f.twin);
    const item: Failed = { id, text, at: new Date().toISOString(), opts, known, twin };
    // two sends of the same words cannot be told apart in the thread: from now on only the person forgets them
    const mark = (list: Failed[]) => list.map((f) => (same(f) ? { ...f, twin: true } : f));
    setFailed(mark);
    storeUnsent((f) => [...mark(f.filter((x) => x.id !== id)), item]);
    const box = putIn.current;
    const closeSentBox = () => {
      if (box === putIn.current) closeComposer();
    };
    try {
      await onAdd(text, opts);
      dropFailed(item.id);
      closeSentBox();
    } catch (err) {
      closeSentBox();
      // an answer from the server says why: only a send that got none may say the server could not be reached
      const answered = !!(err as { response?: unknown } | null)?.response;
      const kept = answered ? { ...item, why: extractError(err) } : item;
      storeUnsent((f) => [...f.filter((x) => x.id !== kept.id), kept]);
      setFailed((f) => [...f.filter((x) => x.id !== kept.id), kept]);
    }
  }
  function storeUnsent(change: (stored: Failed[]) => Failed[]) {
    writeJson(unsentKey(ticketId), change(readJson<Failed[]>(unsentKey(ticketId), [])));
  }
  function dropFailed(id: string) {
    setFailed((f) => f.filter((x) => x.id !== id));
    storeUnsent((f) => f.filter((x) => x.id !== id));
  }
  // a send whose answer was lost may have arrived: the thread then holds a new comment of mine with these words
  const arrived = (f: Failed) =>
    !f.twin && comments.some((c) => !f.known?.includes(c.id) && c.text.trim() === f.text.trim() && isMine(c));
  const notSent = failed.filter((f) => !arrived(f));
  // and it is forgotten, or editing that comment later would bring "Not sent" back
  const delivered = failed
    .filter(arrived)
    .map((f) => f.id)
    .join(' ');
  useEffect(() => {
    delivered.split(' ').filter(Boolean).forEach(dropFailed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delivered]);
  function closeComposer() {
    setComposing(false);
  }
  // Ask on an AI's hover card: open the box with its mention in it
  useEffect(() => {
    const onAsk = (e: Event) => {
      const d = (e as CustomEvent<{ ticketId: string; memberId: string }>).detail;
      const ai = d && d.ticketId === ticketId ? aiMembers.get(d.memberId) : undefined;
      if (!ai) return;
      const mention = `@[${ai.name}](member:${ai.id}) `;
      // the box keeps the mention as it is shown (@PM), a draft from elsewhere as it is stored
      const box = readJson<string>(draftKey(ticketId), '');
      // the whole name: "@PM2" in the draft is not a mention of PM
      const name = ai.name.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
      if (box.includes(mention.trim()) || new RegExp(String.raw`@${name}(?![\p{L}\p{N}_])`, 'u').test(box))
        setComposing(true);
      else takeIntoBox(mention);
      requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    };
    window.addEventListener(ASK_AI_EVENT, onAsk);
    return () => window.removeEventListener(ASK_AI_EVENT, onAsk);
  }, [ticketId, aiMembers, composing]);
  const composerAi = {
    defaultAskId: editAsk ?? aiAssignee,
  };

  // ---- delete with 10 s undo ---------------------------------------------
  async function remove(c: Comment, index: number) {
    setConfirmId(null);
    setGhosts((g) => [...g, { comment: c, index }]);
    try {
      await onDelete(c.id);
    } catch {
      setGhosts((g) => g.filter((x) => x.comment.id !== c.id));
      toast.error("Couldn't delete the comment");
      return;
    }
    let done = false;
    const drop = () => setGhosts((g) => g.filter((x) => x.comment.id !== c.id));
    const undo = async () => {
      if (done) return;
      done = true;
      drop();
      try {
        await onRestore(c.id);
      } catch {
        toast.error("Couldn't restore the comment");
      }
    };
    setUndoFns((m) => ({ ...m, [c.id]: undo }));
    toast.success('Comment deleted', `Your comment on ${ticketId} was removed.`, UNDO_MS, {
      label: 'Undo',
      onClick: () => void undo(),
    });
    setTimeout(() => {
      done = true;
      drop();
    }, UNDO_MS);
  }
  const [undoFns, setUndoFns] = useState<Record<string, () => void>>({});

  // ---- deep link / focus ---------------------------------------------------
  useEffect(() => {
    const hashId = window.location.hash.startsWith('#comment-') ? window.location.hash.slice(9) : null;
    const id = focusCommentId ?? hashId;
    if (!id) return;
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(id)}"]`);
    if (!el) {
      // one of the folded older comments: unfold them, then this runs again
      if (comments.some((c) => c.id === id) && !expandedMiddle) {
        setExpandedMiddle(true);
        return;
      }
      if (focusCommentId) toast.info('That comment was deleted');
      onFocusHandled?.();
      return;
    }
    setExpandedMiddle(true);
    requestAnimationFrame(() => {
      const target = rootRef.current?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(id)}"]`);
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target?.classList.remove('cm-tint');
      void target?.offsetWidth;
      target?.classList.add('cm-tint');
      setTimeout(() => target?.classList.remove('cm-tint'), 2300);
    });
    onFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusCommentId, comments.length, expandedMiddle]);

  function copyLink(c: Comment) {
    const url = `${window.location.origin}${window.location.pathname}?ticket=${ticketId}#comment-${c.id}`;
    void navigator.clipboard?.writeText(url);
    toast.success('Link copied');
  }

  // ---- layout of the thread --------------------------------------------------
  const visible = useMemo(() => {
    const live: ({ kind: 'c'; c: Comment; i: number } | { kind: 'g'; g: Ghost })[] = comments.map((c, i) => ({
      kind: 'c',
      c,
      i,
    }));
    for (const g of [...ghosts].sort((a, b) => a.index - b.index))
      live.splice(Math.min(g.index, live.length), 0, { kind: 'g', g });
    if (sortOrder === 'newest') {
      live.reverse();
    }
    return live;
  }, [comments, ghosts, sortOrder]);
  const collapseMiddle = !expandedMiddle && comments.length > THREAD_COLLAPSE_OVER;
  const hiddenCount = collapseMiddle ? comments.length - 1 - TAIL : 0;

  function renderComment(c: Comment, index: number) {
    const p = personFor(c.author, members);
    const authorMember = members.find((m) => m.id === p.id);
    // an AI's comment keeps the AI look even when several members share its name
    const aiAuthor =
      (authorMember ? aiMembers.get(authorMember.id) : undefined) ??
      (c.ai ? [...aiMembers.values()].find((a) => a.name === c.author) : undefined);
    // written over MCP by an AI the board did not start: its own name, whatever it signed as
    const outside = c.ai ? undefined : c.clientLabel;
    const mine = isMine(c);
    // where this comment stands in a thread: an answer to the lead's question
    const threadState: { state: ThreadState; label?: string } | null = c.answerToRun ? { state: 'answer' } : null;
    if (editingId === c.id) {
      return (
        <div key={c.id} data-comment-id={c.id} style={{ padding: '6px 0' }}>
          <Composer
            ticketId={ticketId}
            projectId={projectId}
            me={p}
            members={suggestMembers}
            initial={c.text}
            editing
            onCancel={() => setEditingId(null)}
            onSubmit={(t) => {
              setEditingId(null);
              if (t !== c.text) void onEdit(c.id, t).catch(() => toast.error("Couldn't save the comment"));
            }}
          />
        </div>
      );
    }
    return (
      <div
        key={c.id}
        className="cm-row"
        data-comment-id={c.id}
        data-testid="comment"
        {...ideaPlace({ source: 'comment', id: ticketId, label: ticketId, projectId, anchor: `comment-${c.id}` })}
        style={{
          position: 'relative',
          display: 'flex',
          gap: 12,
          alignItems: 'flex-start',
          padding: '8px 12px',
          margin: '0 -12px',
          borderRadius: 10,
        }}
      >
        <CommentAvatar outside={!!outside} ai={aiAuthor} person={p} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            {outside ? (
              <>
                <OutsideName label={outside} />
                <span style={{ alignSelf: 'center', display: 'inline-flex' }}>
                  <OutsideBadge />
                </span>
              </>
            ) : (
              <span style={{ fontSize: 13, fontWeight: 700, color: '#1E2A22' }}>{p.name}</span>
            )}
            {!outside && (aiAuthor || c.ai) && (
              <span style={{ alignSelf: 'center', display: 'inline-flex' }}>
                <AiBadge />
              </span>
            )}
            {c.role && (aiAuthor || c.ai || c.role) && <RoleChip role={c.role} />}
            {c.ai && AI_KIND[c.ai.kind] && (
              <span
                className="ai-chip"
                style={{
                  height: 18,
                  background: c.ai.kind === 'failed' ? '#FBEEEA' : '#F1F8F3',
                  color: c.ai.kind === 'failed' ? '#C4432A' : '#2E6F40',
                  alignSelf: 'center',
                }}
              >
                {AI_KIND[c.ai.kind]}
              </span>
            )}
            {threadState && (
              <span style={{ marginLeft: 'auto', alignSelf: 'center' }}>
                <ThreadChip state={threadState.state} label={threadState.label} />
              </span>
            )}
            {c.boardNote && (
              <span
                className="ai-chip"
                style={{ height: 18, background: '#EEF1EE', color: '#5B6B60', alignSelf: 'center' }}
              >
                Board
              </span>
            )}
            <span
              className="cm-time"
              style={{ fontSize: 12, color: '#6B7A70', marginLeft: threadState ? 0 : undefined }}
            >
              {relative(c.at)}
              <span className="cm-tt">{exactTime(c.at)}</span>
            </span>
            {c.editedAt && (
              <span data-testid="comment-edited" style={{ fontSize: 12, color: '#6B7A70' }}>
                · edited
              </span>
            )}
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.65, color: '#3A4A3E' }}>
            <Collapsible text={c.text} report={c.ai?.kind === 'summary'} />
          </div>
          {c.answerToRun && <AnswerTransitions run={aiRuns.find((r) => r.id === c.answerToRun)} />}
          {/* the report's own usage line ("Run #3 · 12,300 tokens · sonnet") already says which run */}
          {c.ai?.runNumber && !new RegExp(`Run #${c.ai.runNumber} ·`).test(c.text) && (
            <div
              className="ai-muted"
              style={{ display: 'flex', gap: 8, alignItems: 'center' }}
              data-testid="ai-comment-meta"
            >
              <span>Run #{c.ai.runNumber}</span>
            </div>
          )}
          {confirmId === c.id && (
            <div
              data-testid="comment-delete-confirm"
              style={{
                marginTop: 8,
                border: '1px solid #F0C4B8',
                background: '#FDF3F0',
                borderRadius: 8,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: '#A5321E' }}>Delete this comment?</div>
              <div style={{ fontSize: 12.5, lineHeight: 1.5, color: '#5B6B60' }}>
                It disappears for everyone on this ticket. You get 10 seconds to undo it. Mentions already sent stay
                sent.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="st-btn st-btn-sm" onClick={() => setConfirmId(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="st-btn st-btn-danger st-btn-sm"
                  data-testid="comment-delete-confirm-yes"
                  onClick={() => void remove(c, index)}
                >
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>
        <div
          className={`cm-bar${confirmId === c.id ? ' cm-bar-on' : ''}`}
          style={{
            position: 'absolute',
            right: 8,
            top: -14,
            display: 'flex',
            gap: 2,
            background: '#FFFFFF',
            border: '1px solid #E3E8E5',
            borderRadius: 8,
            padding: 3,
            boxShadow: '0 4px 14px rgba(30,42,34,0.12)',
            zIndex: 2,
          }}
        >
          {extraAction?.(c, p.name)}
          {mine && (
            <>
              <button
                type="button"
                data-testid="comment-edit"
                style={barBtn()}
                onClick={() => {
                  setEditingId(c.id);
                  setConfirmId(null);
                }}
              >
                <Icon name="i26" size={13} strokeWidth={1.9} />
                Edit
              </button>
              <button
                type="button"
                data-testid="comment-delete"
                style={barBtn(true, confirmId === c.id)}
                onClick={() => setConfirmId(confirmId === c.id ? null : c.id)}
              >
                <Icon name="i12" size={13} strokeWidth={1.9} />
                Delete
              </button>
            </>
          )}
          <button type="button" data-testid="comment-copy-link" style={barBtn()} onClick={() => copyLink(c)}>
            <Icon name="link" size={13} strokeWidth={1.9} />
            Copy link
          </button>
        </div>
      </div>
    );
  }

  const rows: React.ReactNode[] = [];
  let shownDivider = false;
  const newest = sortOrder === 'newest';
  const waitingCards = newest ? [...questions].reverse() : [...questions];
  // each question is an entry of its own, among the comments by the time it was asked
  const placeQuestions = (before?: string) => {
    while (waitingCards.length) {
      const next = waitingCards[0];
      const goesHere = !before || (newest ? next.askedAt > before : next.askedAt < before);
      if (!goesHere) return;
      waitingCards.shift();
      rows.push(
        <div key={`q-${next.id}`} ref={next.id === firstOpen?.id ? askRef : undefined}>
          <ThreadQuestion question={next} readAt={questionsQuery.dataUpdatedAt} />
        </div>,
      );
    }
  };
  visible.forEach((it, idx) => {
    if (it.kind === 'g') {
      rows.push(
        <div
          key={`g-${it.g.comment.id}`}
          data-testid="comment-deleted-rule"
          style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#9AA8A0', fontSize: 12.5 }}
        >
          <span style={{ flex: 1, height: 1, background: '#E3E8E5' }} />
          Comment deleted ·
          <button
            type="button"
            data-testid="comment-undo"
            onClick={() => undoFns[it.g.comment.id]?.()}
            style={{
              border: 'none',
              background: 'none',
              padding: 0,
              cursor: 'pointer',
              color: '#2E6F40',
              fontWeight: 700,
              fontFamily: 'inherit',
              fontSize: 12.5,
            }}
          >
            Undo
          </button>
          <span style={{ flex: 1, height: 1, background: '#E3E8E5' }} />
        </div>,
      );
      return;
    }
    const { c, i } = it;
    placeQuestions(c.at);
    if (isCardedNote(c, questions)) return;
    const isCollapsed =
      collapseMiddle &&
      (sortOrder === 'newest' ? idx >= TAIL && idx < visible.length - 1 : idx > 0 && idx < visible.length - TAIL);

    if (isCollapsed) {
      if (!shownDivider) {
        shownDivider = true;
        rows.push(
          <button
            key="more"
            type="button"
            data-testid="comments-show-older"
            onClick={() => setExpandedMiddle(true)}
            style={{
              alignSelf: 'flex-start',
              border: '1px dashed #C7D2CB',
              background: '#FBFCFB',
              borderRadius: 8,
              padding: '7px 14px',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 12.5,
              fontWeight: 600,
              color: '#2E6F40',
            }}
          >
            Show {hiddenCount} older comments
          </button>,
        );
      }
      return;
    }
    rows.push(renderComment(c, i));
  });
  placeQuestions();

  return (
    <div
      ref={rootRef}
      data-testid="comments"
      {...ideaPlace({ source: 'comment', id: ticketId, label: ticketId, projectId })}
      id="comments"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        paddingTop: 4, // the one divider and 4 px, as every section of the ticket (TicketDetail › Main column)
        paddingBottom: 28,
        borderTop: '1px solid #EEF3EF',
      }}
    >
      <style>{STYLE}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.08em',
            color: '#8A998F',
            textTransform: 'uppercase',
          }}
        >
          Comments
        </span>
        <span
          data-testid="comments-count"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 20,
            height: 20,
            boxSizing: 'border-box',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 11,
            fontWeight: 700,
            color: '#3A4A3E',
            background: '#EEF3EF',
            borderRadius: 999,
            padding: '0 7px',
          }}
        >
          {isLoading ? '…' : comments.length}
        </span>
        <button
          type="button"
          data-testid="comments-sort-order"
          onClick={() => {
            const next = sortOrder === 'newest' ? 'oldest' : 'newest';
            setSortOrder(next);
            try {
              localStorage.setItem('kanban.comments.sortOrder', next);
            } catch {
              // ignore
            }
          }}
          className="cm-sort-btn"
          style={{
            marginLeft: 'auto',
            border: 'none',
            background: 'none',
            borderRadius: 6,
            padding: '3px 8px',
            fontSize: 12,
            fontWeight: 400,
            color: '#6B7A70',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontFamily: 'inherit',
            transition: 'all 0.15s ease',
          }}
          title={`Currently ${sortOrder === 'newest' ? 'newest first' : 'oldest first'}. Click to toggle.`}
        >
          <span style={{ fontSize: 13, lineHeight: 1 }}>
            <LineIcon name="sort" size={13} />
          </span>
          <span>{sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}</span>
        </button>
      </div>

      {isLoading ? (
        <div data-testid="comments-loading" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[1, 2].map((n) => (
            <div key={n} style={{ display: 'flex', gap: 12 }}>
              <div className="cm-sk" style={{ width: 28, height: 28, borderRadius: '50%' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                <div className="cm-sk" style={{ width: 140, height: 12 }} />
                <div className="cm-sk" style={{ width: `${60 + n * 12}%`, height: 12 }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {!online && (
            <div
              data-testid="comments-offline"
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                background: '#FEF6E7',
                border: '1px solid #F0DBA8',
                borderRadius: 8,
                padding: '8px 12px',
                fontSize: 12.5,
                color: '#7A4F08',
              }}
            >
              <b>You are offline.</b> Comments are saved here and sent when the connection returns.
            </div>
          )}

          {sortOrder === 'newest' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {composing ? (
                <Composer
                  ticketId={ticketId}
                  projectId={projectId}
                  me={me}
                  members={suggestMembers}
                  onCancel={closeComposer}
                  onSubmit={(t, o) => void send(t, o)}
                  added={added}
                  {...composerAi}
                />
              ) : (
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <Avatar person={me} />
                  <CollapsedComposer
                    ticketId={ticketId}
                    onOpen={() => setComposing(true)}
                    style={{
                      flex: 1,
                      textAlign: 'left',
                      border: '1px solid #E3E8E5',
                      borderRadius: 8,
                      background: '#FFFFFF',
                      padding: '9px 12px',
                      fontFamily: 'inherit',
                      fontSize: 13.5,
                      color: '#6B7A70',
                      cursor: 'text',
                    }}
                  />
                </div>
              )}
              {queue.map((q) => (
                <div
                  key={q.id}
                  data-testid="comment-queued"
                  style={{
                    display: 'flex',
                    gap: 12,
                    border: '1px dashed #C7D2CB',
                    borderRadius: 10,
                    padding: '8px 12px',
                    margin: '0 -2px',
                    background: '#FBFCFB',
                  }}
                >
                  <Avatar person={me} dashed />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{me.name}</span>
                      <span style={{ fontSize: 12, color: '#9AA8A0' }}>Queued</span>
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.65, color: '#3A4A3E' }}>
                      <MarkdownRenderer>{q.text}</MarkdownRenderer>
                    </div>
                    <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                      <button
                        type="button"
                        onClick={() => {
                          saveQueue(queue.filter((x) => x.id !== q.id));
                          takeIntoBox(q.text);
                        }}
                        style={{
                          border: 'none',
                          background: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          color: '#2E6F40',
                          fontWeight: 700,
                          fontSize: 12.5,
                          fontFamily: 'inherit',
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        data-testid="comment-cancel-send"
                        onClick={() => saveQueue(queue.filter((x) => x.id !== q.id))}
                        style={{
                          border: 'none',
                          background: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          color: '#C4432A',
                          fontWeight: 700,
                          fontSize: 12.5,
                          fontFamily: 'inherit',
                        }}
                      >
                        Cancel send
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {notSent.map((f) => (
                <div
                  key={f.id}
                  data-testid="comment-failed"
                  style={{
                    display: 'flex',
                    gap: 12,
                    border: '1px solid #F0C4B8',
                    borderRadius: 10,
                    padding: '8px 12px',
                    background: '#FDF3F0',
                  }}
                >
                  <Avatar person={me} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{me.name}</span>
                      <span style={{ fontSize: 12, color: '#C4432A', fontWeight: 600 }}>Not sent</span>
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.65, color: '#3A4A3E' }}>
                      <MarkdownRenderer>{f.text}</MarkdownRenderer>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#A5321E' }}>{whyNotSent(f.why)}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="st-btn st-btn-primary st-btn-sm"
                        data-testid="comment-retry"
                        onClick={() => void send(f.text, f.opts, f.id)}
                      >
                        Retry
                      </button>
                      <button
                        type="button"
                        className="st-btn st-btn-sm"
                        onClick={() => {
                          dropFailed(f.id);
                          setEditAsk(f.opts?.askMemberId);
                          takeIntoBox(f.text);
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="st-btn st-btn-sm" onClick={() => dropFailed(f.id)}>
                        Discard
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {comments.length === 0 &&
            !questions.length &&
            ghosts.length === 0 &&
            queue.length === 0 &&
            notSent.length === 0 && (
              <div
                data-testid="comments-empty"
                style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 0 4px' }}
              >
                <span style={{ fontSize: 14, fontWeight: 700, color: '#1E2A22' }}>No comments yet</span>
                <span style={{ fontSize: 13, color: '#5B6B60' }}>
                  Start the conversation. Type @ to mention a teammate or [[ to link a doc.
                </span>
              </div>
            )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {working && sortOrder === 'newest' && <RunWorkingRow run={working} />}
            {rows}
            {working && sortOrder === 'oldest' && <RunWorkingRow run={working} />}
            {sortOrder === 'oldest' && (
              <>
                {queue.map((q) => (
                  <div
                    key={q.id}
                    data-testid="comment-queued"
                    style={{
                      display: 'flex',
                      gap: 12,
                      border: '1px dashed #C7D2CB',
                      borderRadius: 10,
                      padding: '8px 12px',
                      margin: '0 -2px',
                      background: '#FBFCFB',
                    }}
                  >
                    <Avatar person={me} dashed />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                        <span style={{ fontSize: 14, fontWeight: 700 }}>{me.name}</span>
                        <span style={{ fontSize: 12, color: '#9AA8A0' }}>Queued</span>
                      </div>
                      <div style={{ fontSize: 14, lineHeight: 1.65, color: '#3A4A3E' }}>
                        <MarkdownRenderer>{q.text}</MarkdownRenderer>
                      </div>
                      <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            saveQueue(queue.filter((x) => x.id !== q.id));
                            takeIntoBox(q.text);
                          }}
                          style={{
                            border: 'none',
                            background: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            color: '#2E6F40',
                            fontWeight: 700,
                            fontSize: 12.5,
                            fontFamily: 'inherit',
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          data-testid="comment-cancel-send"
                          onClick={() => saveQueue(queue.filter((x) => x.id !== q.id))}
                          style={{
                            border: 'none',
                            background: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            color: '#C4432A',
                            fontWeight: 700,
                            fontSize: 12.5,
                            fontFamily: 'inherit',
                          }}
                        >
                          Cancel send
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {notSent.map((f) => (
                  <div
                    key={f.id}
                    data-testid="comment-failed"
                    style={{
                      display: 'flex',
                      gap: 12,
                      border: '1px solid #F0C4B8',
                      borderRadius: 10,
                      padding: '8px 12px',
                      background: '#FDF3F0',
                    }}
                  >
                    <Avatar person={me} />
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                        <span style={{ fontSize: 14, fontWeight: 700 }}>{me.name}</span>
                        <span style={{ fontSize: 12, color: '#C4432A', fontWeight: 600 }}>Not sent</span>
                      </div>
                      <div style={{ fontSize: 14, lineHeight: 1.65, color: '#3A4A3E' }}>
                        <MarkdownRenderer>{f.text}</MarkdownRenderer>
                      </div>
                      <div style={{ fontSize: 12.5, color: '#A5321E' }}>{whyNotSent(f.why)}</div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="st-btn st-btn-primary st-btn-sm"
                          data-testid="comment-retry"
                          onClick={() => void send(f.text, f.opts, f.id)}
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          className="st-btn st-btn-sm"
                          onClick={() => {
                            dropFailed(f.id);
                            takeIntoBox(f.text);
                          }}
                        >
                          Edit
                        </button>
                        <button type="button" className="st-btn st-btn-sm" onClick={() => dropFailed(f.id)}>
                          Discard
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>

          {sortOrder === 'oldest' &&
            (composing ? (
              <Composer
                ticketId={ticketId}
                projectId={projectId}
                me={me}
                members={suggestMembers}
                onCancel={closeComposer}
                onSubmit={(t, o) => void send(t, o)}
                added={added}
                {...composerAi}
              />
            ) : (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Avatar person={me} />
                <CollapsedComposer
                  ticketId={ticketId}
                  onOpen={() => setComposing(true)}
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    border: '1px solid #E3E8E5',
                    borderRadius: 8,
                    background: '#FFFFFF',
                    padding: '9px 14px',
                    fontFamily: 'inherit',
                    fontSize: 14,
                    color: '#6B7A70',
                    cursor: 'text',
                  }}
                />
              </div>
            ))}
        </>
      )}
    </div>
  );
}
