import { useEffect, useMemo, useRef, useState } from 'react';
import type { DocsCommentItem, DocsCommentsResult, DocsCommentThread } from '../../../types/docs';
import { relativeTime, absoluteTime } from '../../../utils/relativeTime';
import { Icon } from '../Icon';
import { CommentBox } from './CommentBox';
import { CommentText } from './CommentText';
import { ideaPlace } from '../../ideas/ideaSource';
import { personOf, threadLink, type CommentPerson } from './people';
import { useThreadAiActions, type useCommentActions } from '../../../api/docsComments';
import { useCommentStream } from '../../../api/commentStreams';
import { AiWaiting } from '../../workspace/AiWaiting';
import type { SuggestMember } from '../RefSuggester';
import { aiCostLabel, aiReplyKind, canSummarise, thinking } from '../../../utils/docsThreadAiRules';
import { LineIcon } from '../../ui/LineIcon';
import { ThreadSendButton } from './SendToAi';
import type { ThreadPlace } from './blockAnchor';
import { isAnchorLine, isBoardLine, spoken } from './boardLines';
import { revealWhere, slugWords, whereTarget } from './whereItWas';

type Actions = ReturnType<typeof useCommentActions>;

interface Props {
  thread: DocsCommentThread;
  projectId: string;
  data: DocsCommentsResult;
  actions: Actions;
  active: boolean;
  /** Published version, shown on orphaned threads. */
  version: number;
  /** Page comments have no highlight, number or resolve button. */
  page?: boolean;
  reattaching: boolean;
  onActivate: (id: string) => void;
  onReattach: (id: string | null) => void;
  /** Members offered after `@` (people, and AI members while Docs AI is on). */
  suggestMembers: SuggestMember[];
  /** Where the thread stands on a rich page (quote edited, block deleted) and what its block is called. */
  place?: ThreadPlace;
  /** The phone's full-screen thread (History3 frame 27): the reply field is a bar docked at the bottom with @ and send. */
  dockedReply?: boolean;
}

const FOLD_AFTER = 4;

/**
 * The @ list of a thread's reply box: an AI that answered here from a ticket (or was sent the thread) is offered once
 * per conversation, "Dev · RES-1" (its conversation on the ticket, which remembers the work) next to "Dev · this page".
 */
export function threadMembers(thread: DocsCommentThread, base: SuggestMember[]): SuggestMember[] {
  const onTickets = new Map<string, string[]>();
  for (const c of thread.comments) {
    const kind = c.ai?.kind;
    if ((kind === 'sent' || kind === 'ticket') && c.ai?.memberId && c.ai.ticketId) {
      const list = onTickets.get(c.ai.memberId) ?? [];
      if (!list.includes(c.ai.ticketId)) list.push(c.ai.ticketId);
      onTickets.set(c.ai.memberId, list);
    }
  }
  if (onTickets.size === 0) return base;
  return base.flatMap((m) => {
    const tickets = onTickets.get(m.id);
    const ai = m.ai;
    if (!tickets || !ai) return [m];
    return [
      ...tickets.map((t) => ({
        ...m,
        name: `${m.name} · ${t}`,
        label: `${m.name} · ${t}`,
        ai: { ...ai, sub: `Its conversation on ${t}: remembers the work there` },
      })),
      {
        ...m,
        name: `${m.name} · this page`,
        label: `${m.name} · this page`,
        ai: { ...ai, sub: 'Its conversation on this page' },
      },
    ];
  });
}

/** Where an AI's reply comes from: its conversation on a ticket, or its own one on this page. */
export function aiWhere(c: DocsCommentItem): { label: string; title: string } {
  if (c.ai?.kind === 'ticket' && c.ai.ticketId)
    return {
      label: ` · ${c.ai.ticketId}`,
      title: `Answered from its conversation on ${c.ai.ticketId}: it remembers the work there`,
    };
  if (c.ai?.jobId)
    return {
      label: ' · this page',
      title: 'Answered from its conversation on this page: it does not remember its ticket work',
    };
  return { label: '', title: '' };
}

/** Replies only between AIs (ai-story-flow P): an AI member's reply whose mentions are all AI members. */
export function aiToAiReply(c: DocsCommentItem, members: DocsCommentsResult['members'], me: string): boolean {
  if (c.ai?.kind) return false; // a note or an error speaks to the person
  if (!personOf(c.author, members, me).ai || c.mentions.length === 0) return false;
  return c.mentions.every((m) => members.some((x) => x.id === m.id && x.kind === 'ai'));
}

/** Runs of two or more replies between AIs in a thread (never its first comment), as lists of comment ids. */
export function aiReplyRuns(
  comments: DocsCommentItem[],
  members: DocsCommentsResult['members'],
  me: string,
): string[][] {
  const runs: string[][] = [];
  let cur: string[] = [];
  for (const c of comments.slice(1)) {
    if (aiToAiReply(c, members, me)) cur.push(c.id);
    else {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}

const TO_CHIP: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  height: 18,
  padding: '0 7px',
  borderRadius: 999,
  background: '#F1F5F2',
  color: '#3A4A3E',
  fontSize: 10.5,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};
const AI_RUN_FOLD: React.CSSProperties = {
  alignSelf: 'stretch',
  border: '1px dashed #C7D2CB',
  borderRadius: 8,
  padding: '6px 10px',
  color: '#1E2A22',
  fontSize: 12.5,
  fontWeight: 700,
};

function Avatar({ p, size = 24 }: { p: CommentPerson; size?: number }) {
  return (
    <span
      className="dc-avatar"
      title={p.name}
      style={{
        width: size,
        height: size,
        background: p.bg,
        color: p.color,
        fontSize: size < 24 ? 9 : size < 26 ? 10 : 11,
        borderRadius: p.ai ? Math.round(size / 4) : undefined,
      }}
    >
      {p.initials}
    </span>
  );
}

/** The small picture of a commented block's kind: an image, a table, an embed. */
function blockThumb(kind: string): { icon: string; cls: string } {
  const k = kind.toLowerCase();
  if (k.startsWith('table')) return { icon: 'i52', cls: 'is-table' };
  if (k.startsWith('image') || k.startsWith('picture')) return { icon: 'i54', cls: 'is-image' };
  return { icon: 'i53', cls: 'is-embed' };
}

/** What a whole-block comment is on: a small picture of the block, its kind in bold and where ("Image · Float right"). */
function BlockLabel({ label }: { label: string }) {
  const at = label.indexOf(' · ');
  const kind = at < 0 ? label : label.slice(0, at);
  const rest = at < 0 ? '' : label.slice(at);
  const t = blockThumb(kind);
  return (
    <div className="dc-block" data-testid="thread-block">
      <span className={`dc-block-thumb ${t.cls}`} aria-hidden="true">
        <Icon name={t.icon} size={14} strokeWidth={2} />
      </span>
      <span className="dc-block-label">
        <b>{kind}</b>
        {rest && <span>{rest}</span>}
      </span>
    </div>
  );
}

/**
 * One thread card: header (number or state), quoted text, comments, reply box and the states from the design
 * (menu, editing, delete confirmation, resolved, orphaned, long thread, read-only).
 * @param props.thread - Thread to show.
 * @param props.projectId - Project used by the suggestion menu.
 * @param props.data - The page's comments result (members, your role).
 * @param props.actions - Comment mutations.
 * @param props.active - Emphasise the card (its highlight is selected).
 * @param props.version - Published version, shown on orphaned threads.
 * @param props.page - Show as a page comment (no highlight, number or resolve).
 * @param props.reattaching - Waiting for a new selection to attach this thread to.
 * @param props.onActivate - Called with the thread id when the card is clicked.
 * @param props.onReattach - Start (id) or cancel (null) re-attaching to a new selection.
 * @param props.suggestMembers - Members offered after `@`.
 * @param props.place - On a rich page: the thread's state against the page ("quote edited", "block deleted") and the
 *   name of the block a whole-block comment is on.
 */
export function ThreadCard({
  thread,
  projectId,
  data,
  actions,
  active,
  version,
  page,
  reattaching,
  onActivate,
  onReattach,
  suggestMembers,
  place,
  dockedReply,
}: Props) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  // runs of replies between AIs are folded into one line until shown (by the first reply's id)
  const [shownAiRuns, setShownAiRuns] = useState<Set<string>>(() => new Set());
  // the board's lines ("Text rewritten in v4") do not make a thread long
  const folded = !expanded && spoken(thread.comments).length > FOLD_AFTER;
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);
  const { me, members } = data;
  const docsAi = !!data.docsAi;
  const ai = useThreadAiActions(thread.pageId);
  const replyMembers = useMemo(() => threadMembers(thread, suggestMembers), [thread, suggestMembers]);
  const working = thinking(thread);
  const { data: stream } = useCommentStream('doc', thread.pageId);
  const blockGone = place?.state === 'blockDeleted';
  const quoteEdited = place?.state === 'quoteEdited';
  const orphaned = thread.anchor?.state === 'orphaned' || blockGone;
  const resolved = thread.status === 'resolved';
  const section = thread.anchor?.section ?? null;
  const sectionName = orphaned ? (place?.sectionTitle ?? (section ? slugWords(section) : null)) : null;
  const canShowWhere = orphaned && !!(place?.whereBlockId || section);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);

  useEffect(() => {
    if (!menuFor) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-cmenu]')) setMenuFor(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuFor]);

  const run = async (p: Promise<unknown>) => {
    setError(null);
    try {
      await p;
    } catch (e) {
      const data = (e as { response?: { data?: { detail?: { message?: string } | string } } }).response?.data;
      const detail = data?.detail;
      setError((typeof detail === 'string' ? detail : detail?.message) ?? 'Something went wrong. Try again.');
    }
  };

  function renderAiExtras(c: DocsCommentItem) {
    const kind = aiReplyKind(c);
    if (!kind || !c.ai) return null;
    if (kind !== 'answer') return null;
    return (
      <div className="dc-ai-chips">
        {(c.ai.sources ?? []).map((src) => (
          <span key={src.pageId + (src.heading ?? '')} className="dc-ai-chip" title="Read for this answer">
            <Icon name="page" size={12} strokeWidth={1.8} /> {src.title}
            {src.heading ? ` › ${src.heading}` : ''}
          </span>
        ))}
        <span className="dc-ai-cost">{aiCostLabel(c.ai.cost)}</span>
        <span style={{ flex: 1 }} />
      </div>
    );
  }

  function renderComment(c: DocsCommentItem, first: boolean) {
    const p = personOf(c.author, members, me);
    if (isAnchorLine(c)) {
      // a publish changed the text the thread is on: one quiet line, with the text it was on before
      const change = c.ai?.change;
      const was = c.ai?.quote && change !== 'back' ? c.ai.quote : '';
      return (
        <div key={c.id} className="dc-board-note dc-anchor-line" data-testid="anchor-line" data-change={change}>
          <LineIcon name={change === 'removed' ? 'trash' : change === 'back' ? 'undo' : 'edit'} size={12} />
          <span className="dc-board-note-text">
            {c.body}
            {was && (
              <span className="dc-anchor-was" title={was}>
                {' '}
                · was “{was.length > 60 ? `${was.slice(0, 59).trimEnd()}…` : was}”
              </span>
            )}{' '}
            <span className="dc-board-note-meta" title={absoluteTime(c.createdAt)}>
              by {p.name} · {relativeTime(c.createdAt)}
            </span>
          </span>
        </div>
      );
    }
    if (c.ai?.kind === 'sent') {
      // the board's line, not a comment: where the thread went, and who sent it
      return (
        <div key={c.id} className="dc-board-note" data-testid="board-note">
          <Icon name="send" size={12} strokeWidth={1.9} />
          <span className="dc-board-note-text">
            {c.body}{' '}
            <span className="dc-board-note-meta" title={absoluteTime(c.createdAt)}>
              by {p.name} · {relativeTime(c.createdAt)}
            </span>
          </span>
        </div>
      );
    }
    if (editing === c.id) {
      return (
        <div key={c.id} className="dc-comment" data-testid="comment-editing">
          <Avatar p={p} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dc-meta">
              <b>{p.name}</b>
              <span>{relativeTime(c.createdAt)}</span>
            </div>
            <CommentBox
              projectId={projectId}
              members={suggestMembers}
              initial={c.body}
              submitLabel="Save"
              autoFocus
              testId="comment-edit-input"
              onCancel={() => setEditing(null)}
              onSubmit={async (text) => {
                await actions.edit.mutateAsync({ commentId: c.id, body: text });
                setEditing(null);
              }}
            />
          </div>
        </div>
      );
    }
    return (
      <div
        key={c.id}
        className={`dc-comment${c.ai && !['answer', 'ticket'].includes(aiReplyKind(c) ?? '') ? ' dc-ai-note' : ''}`}
        data-testid="comment-item"
      >
        <Avatar p={p} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="dc-meta">
            <b>{p.name}</b>
            {(c.ai || p.ai) && (
              <span className="dc-ai-badge" data-testid="ai-badge" title={aiWhere(c).title}>
                <LineIcon name="sparkle" size={11} /> AI{aiWhere(c).label}
              </span>
            )}
            {aiToAiReply(c, members, me) && (
              <span data-testid="comment-to" style={TO_CHIP}>
                to {c.mentions.map((m) => m.name).join(' and ')}
              </span>
            )}
            <span title={absoluteTime(c.createdAt)}>{relativeTime(c.createdAt)}</span>
            {c.editedAt && (
              <span className="dc-edited" title={absoluteTime(c.editedAt)} data-testid="comment-edited">
                edited
              </span>
            )}
            <span style={{ flex: 1 }} />
            {
              <span className="dc-actions" data-cmenu>
                {thread.canReply && first && !resolved && (
                  <button
                    type="button"
                    className="dc-icon"
                    aria-label="Reply"
                    title="Reply"
                    onClick={() => {
                      onActivate(thread.id);
                      const f = document.getElementById(`dc-reply-${thread.id}`)?.querySelector('input,textarea');
                      (f as HTMLElement | null)?.focus();
                    }}
                  >
                    <Icon name="reply" size={14} strokeWidth={1.8} />
                  </button>
                )}
                <button
                  type="button"
                  className="dc-icon"
                  aria-label="Comment actions"
                  aria-expanded={menuFor === c.id}
                  data-testid="comment-menu"
                  onClick={() => setMenuFor(menuFor === c.id ? null : c.id)}
                >
                  <Icon name="more" size={15} strokeWidth={1.8} />
                </button>
                {menuFor === c.id && (
                  <div className="dc-menu" role="menu">
                    {c.canEdit && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="comment-edit"
                        onClick={() => {
                          setMenuFor(null);
                          setEditing(c.id);
                        }}
                      >
                        <Icon name="i15" size={14} strokeWidth={1.8} /> Edit
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="comment-copy-link"
                      onClick={() => {
                        setMenuFor(null);
                        void navigator.clipboard?.writeText(threadLink(thread.id));
                      }}
                    >
                      <Icon name="link" size={14} strokeWidth={1.8} /> Copy link
                    </button>
                    {c.canDelete && (
                      <>
                        <hr />
                        <button
                          type="button"
                          role="menuitem"
                          className="is-danger"
                          data-testid="comment-delete"
                          onClick={() => {
                            setMenuFor(null);
                            setDeleting(c.id);
                          }}
                        >
                          <Icon name="i12" size={14} strokeWidth={1.8} /> Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </span>
            }
          </div>
          <CommentText text={c.body} mentions={c.mentions} projectId={projectId} />
          {renderAiExtras(c)}
          {deleting === c.id && renderDelete(c, first)}
        </div>
      </div>
    );
  }

  function renderDelete(c: DocsCommentItem, first: boolean) {
    const wholeThread = first;
    const replies = thread.comments.length - 1;
    return (
      <div className="dc-confirm" role="alertdialog" aria-label="Delete this comment?" data-testid="delete-confirm">
        <b>Delete this comment?</b>
        <p>
          {wholeThread
            ? replies > 0
              ? `It has ${replies} ${replies === 1 ? 'reply' : 'replies'}. Deleting the first comment removes the whole thread${page ? '' : ' and its highlight'}. Replies stay if you delete a reply only.`
              : `This removes the thread${page ? '' : ' and its highlight'}.`
            : 'Only this reply is removed.'}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="dc-plain dc-bordered" onClick={() => setDeleting(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="dc-danger"
            data-testid="delete-confirm-yes"
            onClick={() => {
              setDeleting(null);
              void run(actions.remove.mutateAsync(c.id));
            }}
          >
            <Icon name="i12" size={13} strokeWidth={2} /> {wholeThread ? 'Delete thread' : 'Delete reply'}
          </button>
        </div>
      </div>
    );
  }

  const list = thread.comments;
  // folded: the last comment someone wrote, and the board's lines after it
  let lastSpoken = list.length - 1;
  while (lastSpoken > 0 && isBoardLine(list[lastSpoken])) lastSpoken--;
  const tail = folded ? list.slice(Math.max(lastSpoken, 0)) : list;
  const hidden = folded ? spoken(list.slice(0, Math.max(lastSpoken, 0))).length : 0;
  const aiRuns = folded ? [] : aiReplyRuns(list, members, me);
  const runOf = new Map<string, string[]>();
  for (const r of aiRuns) for (const id of r) runOf.set(id, r);

  function renderList(items: DocsCommentItem[]) {
    const out: React.ReactNode[] = [];
    for (const c of items) {
      const run = runOf.get(c.id);
      if (!run) {
        out.push(renderComment(c, c.id === list[0].id));
        continue;
      }
      const key = run[0];
      const shown = shownAiRuns.has(key);
      if (c.id === key) {
        const authors = [...new Set(run.map((id) => list.find((x) => x.id === id)?.author ?? ''))].filter(Boolean);
        out.push(
          <button
            key={`ai-run-${key}`}
            type="button"
            className="dc-fold"
            style={AI_RUN_FOLD}
            aria-expanded={shown}
            data-testid="ai-replies-fold"
            onClick={(e) => {
              e.stopPropagation();
              setShownAiRuns((o) => {
                const next = new Set(o);
                if (shown) next.delete(key);
                else next.add(key);
                return next;
              });
            }}
          >
            <span style={{ display: 'inline-flex' }} aria-hidden="true">
              {authors.slice(0, 3).map((a, i) => (
                <span key={a} style={{ marginLeft: i ? -6 : 0, display: 'inline-flex' }}>
                  <Avatar p={personOf(a, members, me)} size={20} />
                </span>
              ))}
            </span>
            <span style={{ flex: 1, textAlign: 'left' }}>{run.length} replies between AIs</span>
            <span style={{ display: 'inline-flex', transform: shown ? 'rotate(180deg)' : undefined }}>
              <Icon name="chevronDown" size={12} strokeWidth={2.2} />
            </span>
          </button>,
        );
      }
      if (shown) out.push(renderComment(c, false));
    }
    return out;
  }

  return (
    <section
      ref={ref}
      id={`comment-${thread.id}`}
      className={`dc-card${active ? ' is-active' : ''}${resolved ? ' is-resolved' : ''}${orphaned ? ' is-orphaned' : ''}`}
      data-testid="thread-card"
      data-thread={thread.id}
      {...ideaPlace({
        source: 'comment',
        id: thread.pageId,
        label: '',
        projectId,
        place: 'doc',
        anchor: `comment-${thread.id}`,
        panel: !page,
      })}
      data-state={blockGone ? 'blockDeleted' : orphaned ? 'orphaned' : quoteEdited ? 'quoteEdited' : thread.status}
      onClick={() => onActivate(thread.id)}
    >
      {!page && (
        <header className="dc-card-head">
          {orphaned && !resolved ? (
            <span className="dc-chip dc-chip-amber">{blockGone ? 'Block deleted' : 'Text removed'}</span>
          ) : (
            <span className="dc-num" data-testid="thread-number">
              {thread.number ?? '·'}
            </span>
          )}
          {quoteEdited && !resolved && <span className="dc-chip dc-chip-amber">Quote edited</span>}
          {thread.unread && <span className="dc-unread" data-testid="unread-dot" title="Unread" />}
          {/* what the thread is on sits in the head, beside its number (design D 18, 22) */}
          <div className="dc-head-what">
            {place?.label ? (
              <BlockLabel label={place.label} />
            ) : (
              thread.anchor?.quote && (
                <div className={`dc-quote${quoteEdited ? ' is-edited' : ''}`} data-testid="thread-quote">
                  <Icon name="comment" size={12} strokeWidth={2} />
                  <span>“{thread.anchor.quote}”</span>
                </div>
              )
            )}
          </div>
          {resolved && thread.canResolve && (
            <button
              type="button"
              className="dc-plain dc-bordered"
              data-testid="thread-reopen"
              onClick={(e) => {
                e.stopPropagation();
                void run(actions.setStatus.mutateAsync({ threadId: thread.id, status: 'open' }));
              }}
            >
              Reopen
            </button>
          )}
          {!resolved && !orphaned && thread.canResolve && (
            <button
              type="button"
              className="dc-resolve"
              aria-label="Resolve thread"
              title="Resolve"
              data-testid="thread-resolve"
              onClick={(e) => {
                e.stopPropagation();
                void run(actions.setStatus.mutateAsync({ threadId: thread.id, status: 'resolved' }));
              }}
            >
              <Icon name="check" size={14} strokeWidth={2} />
            </button>
          )}
        </header>
      )}
      {quoteEdited && !resolved && (
        <div className="dc-state-note" data-testid="thread-quote-edited">
          <Icon name="i28" size={13} strokeWidth={2} />
          <span>The text changed since. The thread follows its block and keeps the words it was written on.</span>
        </div>
      )}
      {thread.aiSummary && (
        <div className="dc-ai-summary" data-testid="ai-thread-summary">
          <div className="dc-ai-summary-head">Summary of {thread.aiSummary.count} comments</div>
          <p>{thread.aiSummary.text}</p>
          <div className="dc-ai-summary-foot">
            {aiCostLabel(thread.aiSummary.cost)} · read all {thread.aiSummary.count} comments · it does not resolve the
            thread
          </div>
        </div>
      )}
      {(canSummarise(thread, docsAi) || (thread.aiJobs ?? []).some((j) => j.kind === 'thread_summary')) && (
        <button
          type="button"
          className="dc-fold"
          data-testid="ai-summarise"
          disabled={(thread.aiJobs ?? []).some((j) => j.kind === 'thread_summary') || ai.summarise.isPending}
          onClick={(e) => {
            e.stopPropagation();
            void run(ai.summarise.mutateAsync(thread.id));
          }}
        >
          <LineIcon name="sparkle" size={12} />{' '}
          {(thread.aiJobs ?? []).some((j) => j.kind === 'thread_summary')
            ? 'Summarising…'
            : thread.aiSummary
              ? 'Summarise again'
              : 'Summarise this thread'}
        </button>
      )}
      {hidden > 0 && (
        <button
          type="button"
          className="dc-fold"
          data-testid="thread-unfold"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(true);
          }}
        >
          <Icon name="chevronDown" size={12} strokeWidth={2.2} /> Show {hidden} earlier{' '}
          {hidden === 1 ? 'reply' : 'replies'}
        </button>
      )}
      {folded ? tail.map((c) => renderComment(c, c.id === list[0].id)) : renderList(list)}
      {working.map((w) => (
        <div key={w.name + w.kind} className="dc-comment dc-ai-thinking" data-testid="ai-thinking" aria-live="polite">
          <Avatar p={{ name: w.name, initials: '✦', bg: '#F1ECFB', color: '#6B4FBB', ai: true }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dc-meta">
              <b>{w.name}</b>
              <span className="dc-ai-badge">
                <LineIcon name="sparkle" size={11} /> AI
              </span>
            </div>
            <div className="dc-ai-dots">
              {w.step ?? 'Reading the page and the thread'}
              <span>…</span>
            </div>
          </div>
        </div>
      ))}
      {!resolved && <AiWaiting stream={stream} threadId={thread.id} testId="doc-ai-waiting" />}
      {orphaned && !resolved && (
        <div className="dc-orphan" data-testid="orphan-notice">
          <p data-testid={blockGone ? 'thread-block-deleted' : undefined}>
            {blockGone ? 'The block was removed' : 'The text this comment was attached to was edited or deleted'}
            {version > 0 ? (
              <>
                {' '}
                in <b>v{version}</b>
              </>
            ) : null}
            . The thread is kept here, not in the page.
          </p>
          {sectionName && (
            <p className="dc-where-section" data-testid="thread-section">
              It was in <b>{sectionName}</b>.
            </p>
          )}
          {reattaching ? (
            <div className="dc-reattach" data-testid="reattach-hint">
              Select the new text on the page…
              <button type="button" className="dc-plain" onClick={() => onReattach(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {canShowWhere && (
                <button
                  type="button"
                  className="dc-plain dc-bordered"
                  data-testid="thread-show-where"
                  onClick={(e) => {
                    e.stopPropagation();
                    const el = whereTarget(thread, place);
                    if (el) revealWhere(el);
                    else setError('That spot is not on the page any more.');
                  }}
                >
                  Show where it was
                </button>
              )}
              {thread.canResolve && (
                <button
                  type="button"
                  className="dc-plain dc-bordered"
                  data-testid="thread-reattach"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReattach(thread.id);
                  }}
                >
                  Re-attach to selection
                </button>
              )}
              {thread.canResolve && (
                <button
                  type="button"
                  className="dc-plain dc-bordered"
                  data-testid="thread-resolve"
                  onClick={(e) => {
                    e.stopPropagation();
                    void run(actions.setStatus.mutateAsync({ threadId: thread.id, status: 'resolved' }));
                  }}
                >
                  Resolve
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {resolved && thread.resolvedBy && (
        <div className="dc-resolved-by" data-testid="resolved-by">
          Resolved by {personOf(thread.resolvedBy, members, me).name}
          {thread.resolvedAt && <> · {relativeTime(thread.resolvedAt)}</>}
        </div>
      )}
      {error && (
        <div className="dc-failed" role="alert" data-testid="thread-error">
          {error}
        </div>
      )}
      {!resolved && thread.canReply && <ThreadSendButton pageId={thread.pageId} threadId={thread.id} />}
      {!resolved && (
        <div
          id={`dc-reply-${thread.id}`}
          className={dockedReply ? 'dc-reply dc-reply-docked' : 'dc-reply'}
          onClick={(e) => e.stopPropagation()}
        >
          {thread.canReply ? (
            <>
              <Avatar p={personOf(me, members, me)} size={22} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <CommentBox
                  projectId={projectId}
                  members={replyMembers}
                  compact
                  docked={dockedReply}
                  placeholder="Reply…"
                  submitLabel="Reply"
                  testId="reply-input"
                  onSubmit={async (text) => {
                    await actions.reply.mutateAsync({ threadId: thread.id, body: text });
                  }}
                />
              </div>
            </>
          ) : (
            <div className="dc-readonly" data-testid="read-only-note">
              <Icon name="lock" size={14} strokeWidth={1.8} />
              Viewers can read comments but cannot add them. Ask a project member for access.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
