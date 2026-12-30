import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { assistApi, assistError, useAssistState, useChat, useChats } from '../../api/assist';
import { extractError } from '../../api/extractError';
import { useDocsTree } from '../../api/docs';
import type { AssistScope, AssistState, Chat } from '../../types/assist';
import { useAssist } from './AssistContext';
import { AnswerBlock } from './AnswerBlock';
import { HeldNote, useHeld } from './askState';
import { FadeAway } from './FadeAway';
import { BoardAiAvatar, dayOrTime } from './assistUi';
import { useResizablePanel } from '../../hooks/useResizablePanel';
import { PanelResizer, panelSizing } from '../PanelResizer';
import './assist.css';
import { fadeChat } from './motion';
import { ContextMeter } from './ContextMeter';
import { LineIcon } from '../ui/LineIcon';
import { ROLE_DIALOG } from '../../utils/openDialogs';
import { ReplyTray, SelectToReply, UserText, composeReplies, useQuoteReplies } from './quoteReplies';

/** `size` is said in the description; `warn` is the one cost that is drawn as an orange chip (design B8). */
const SCOPES: { key: AssistScope; label: string; reads: string; size: string; warn?: boolean }[] = [
  { key: 'ticket', label: 'This ticket', reads: 'Comments, sub-tickets, linked docs', size: '~4k tokens' },
  { key: 'project', label: 'This project', reads: 'Filtered tickets and attached docs', size: '~20k tokens' },
  { key: 'all', label: 'All projects', reads: 'Only projects you belong to · slower', size: '~5× cost', warn: true },
];

const SUGGESTIONS = ['Who’s blocked this week?', 'What changed since Monday?'];
/** The two questions Board AI's chat about the board offers to start with. */
const BOARD_QUESTIONS = ['What did the teams do last night?', 'What should I do first today?'];

/** G1 and A5: Claude Code is missing, so the Board AI cannot answer. The server says why and what to do. */
export function ClaudeCodeMissing({ state }: { state: AssistState }) {
  return (
    <div className="as-tile as-tile-error" data-testid="assist-not-configured">
      <div className="as-tile-title">
        <LineIcon name="warning" size={14} /> {state.boardAi.status?.label ?? 'Claude Code was not found'}
      </div>
      <div className="ai-hint">
        {state.boardAi.status?.detail ||
          'Claude Code was not found on this computer. Install it, or add an AI team in Members.'}
      </div>
    </div>
  );
}

function scopeLabel(c: Chat): string {
  if (c.scope === 'ticket') return c.ticketId ?? 'This ticket';
  if (c.scope === 'all') return 'All projects';
  if (c.scope === 'doc') return 'This page';
  return 'This project';
}

function History({
  projectId,
  onOpen,
  onNew,
  onBack,
  onClose,
}: {
  projectId: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  /** Back to the chat (the same history toggle as in the dock header). */
  onBack: () => void;
  /** Closes the dock, as the dock header's ✕ does. */
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const list = useChats(projectId, q);
  const chats = list.data?.chats ?? [];
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  const groups: [string, Chat[]][] = [
    ['Today', chats.filter((c) => new Date(c.updatedAt).toDateString() === today)],
    ['Yesterday', chats.filter((c) => new Date(c.updatedAt).toDateString() === yesterday)],
    ['Earlier', chats.filter((c) => ![today, yesterday].includes(new Date(c.updatedAt).toDateString()))],
  ];
  return (
    <div className="as-history" data-testid="assist-history">
      {/* B3: the history replaces the dock header */}
      <div className="as-head">
        <BoardAiAvatar size={28} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="as-head-title" style={{ fontSize: 13.5 }}>
            Chat history
          </div>
          <div className="as-head-sub">
            <span className="as-dot" style={{ width: 6, height: 6 }} />
            Only visible to you
          </div>
        </div>
        <button type="button" className="ai-btn ai-btn-primary ai-btn-sm" onClick={onNew}>
          <LineIcon name="plus" size={13} /> New chat
        </button>
        <button
          type="button"
          className="ai-icobtn"
          title="Chat history"
          aria-label="Chat history"
          aria-pressed="true"
          onClick={onBack}
        >
          <LineIcon name="clock" size={15} />
        </button>
        <button type="button" className="ai-icobtn" title="Close" aria-label="Close Board AI" onClick={onClose}>
          <LineIcon name="close" size={14} />
        </button>
      </div>
      <div className="as-body">
        <label className="as-search">
          <input
            placeholder="Search chats…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search chats"
          />
          <LineIcon name="search" size={14} color="#9AA8A0" />
        </label>
        {list.isLoading && <div className="as-skel" style={{ height: 40 }} />}
        {!list.isLoading && !chats.length && <div className="ai-muted">No chats yet.</div>}
        {groups.map(([label, rows]) =>
          rows.length ? (
            <div key={label}>
              <div className="as-label">{label}</div>
              {rows.map((c) => (
                <div
                  key={c.id}
                  className="as-history-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpen(c.id)}
                  onKeyDown={(e) => e.key === 'Enter' && onOpen(c.id)}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.title}
                    </div>
                    <div className="ai-muted">
                      {scopeLabel(c)} · {dayOrTime(c.updatedAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null,
        )}
        <div className="ai-muted" style={{ marginTop: 'auto' }}>
          Chats are private to you. Kept {list.data?.keepDays ?? 30} days, then deleted. A chat that changed things
          keeps only a log line in Activity.
        </div>
      </div>
    </div>
  );
}

/** What an empty chat shows: what can be asked, and a few questions to start with. */
function Welcome({
  scope,
  about,
  docTitle,
  emptyBoard,
  held,
  onAsk,
  onClose,
}: Readonly<{
  scope: AssistScope;
  /** The ticket or the project the chat is about. */
  about: string;
  /** The title of the project's first page, for the chat of a page. */
  docTitle: string | undefined;
  emptyBoard: boolean;
  /** Nothing can be asked now: no question to start with is offered. */
  held: boolean;
  onAsk: (question: string) => void;
  onClose: () => void;
}>) {
  const onBoard = scope === 'project' || scope === 'all';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="assist-welcome">
      <BoardAiAvatar size={38} />
      {onBoard ? (
        <p className="as-welcome-words">Ask what happened, what to do first, or why something changed.</p>
      ) : (
        <>
          <div style={{ fontSize: 17, fontWeight: 700 }}>Ask about {about}</div>
          <div className="ai-hint" style={{ fontSize: 13 }}>
            I read tickets, comments and docs you can see. I do what can be undone at once and tell you what I did; for
            anything hard to undo I ask you a question.
          </div>
        </>
      )}
      {emptyBoard && (
        <div className="as-tile" data-testid="assist-empty-board">
          <div className="as-tile-title">Nothing to analyse yet</div>
          <div className="ai-hint">This project has no tickets. Chat can still help you start.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="ai-btn ai-btn-primary ai-btn-sm"
              disabled={held}
              onClick={() => onAsk('Create a first ticket for this project.')}
            >
              Ask for a first ticket
            </button>
            <button type="button" className="ai-btn ai-btn-sm" onClick={onClose}>
              Skip
            </button>
          </div>
        </div>
      )}
      {/* the board's two questions stand on an empty project too, under its first-run card */}
      {(onBoard || !emptyBoard) && !held && <Starters scope={scope} docTitle={docTitle} onAsk={onAsk} />}
    </div>
  );
}

/** The questions to start with, by what the chat is about. */
function Starters({
  scope,
  docTitle,
  onAsk,
}: Readonly<{ scope: AssistScope; docTitle: string | undefined; onAsk: (question: string) => void }>) {
  let questions = BOARD_QUESTIONS;
  if (scope === 'ticket') {
    questions = ['Summarise this ticket', 'What is left to do here?', 'Who should review this?'];
  } else if (scope === 'doc') {
    const second = docTitle ? `Summarise doc “${docTitle}”` : 'What should I pick up next?';
    questions = [SUGGESTIONS[0], second, SUGGESTIONS[1]];
  }
  // the chat about the board starts as design/detail/answer.md draws it
  if (scope !== 'ticket' && scope !== 'doc') {
    return (
      <div className="as-starts">
        {questions.map((q) => (
          <button key={q} type="button" className="as-btn" onClick={() => onAsk(q)}>
            {q}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="as-label" style={{ margin: 0, fontSize: 10, letterSpacing: '0.08em' }}>
        Try asking
      </div>
      {questions.map((q) => (
        <button key={q} type="button" className="as-suggest" onClick={() => onAsk(q)}>
          <LineIcon name="chat" size={12} color="#2E6F40" strokeWidth={2} />
          {q}
        </button>
      ))}
    </div>
  );
}

/** The narrowest the window beside the chat may be for a ticket to stand in it. */
const TICKET_ROOM = 600;

/** The 420 px Board AI dock on the right (A1, B). The board shrinks; nothing is covered. */
export function AssistDock() {
  const ctx = useAssist();
  const qc = useQueryClient();
  const projectId = ctx?.projectId ?? '';
  const st = useAssistState(projectId);
  const state = st.data;
  const chat = useChat(ctx?.chatId ?? null);
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [scopeHelp, setScopeHelp] = useState(false);
  const [docChip, setDocChip] = useState<string | null>(null);
  const [docPicker, setDocPicker] = useState(false);
  const tree = useDocsTree(projectId);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scope = ctx?.scope ?? 'project';
  const panel = useResizablePanel('board-ai', 420, { min: 340 });
  const quotes = useQuoteReplies();
  const held = useHeld(state);
  const outgoing = composeReplies(quotes.replies, text);
  const clearQuotes = quotes.clear;
  useEffect(() => clearQuotes(), [ctx?.chatId, clearQuotes]); // the passages belong to the chat they were picked in

  /** Sends one message; true once the server has it. */
  const send = async (raw: string, opts?: { sendAll?: boolean }): Promise<boolean> => {
    if (!ctx || !projectId) return false;
    const q = raw.trim();
    if (!q) return false;
    setSending(true);
    setError(null);
    try {
      let id = ctx.chatId;
      if (!id) {
        const created = await assistApi.createChat(projectId, {
          scope,
          ticketId: scope === 'ticket' ? ctx.ticketId : null,
          docId: scope === 'doc' ? ctx.docId : null,
          fresh: ctx.fresh,
        });
        id = created.id;
        ctx.setChatId(id);
      }
      const f = ctx.filters;
      await assistApi.send(id, {
        text: q,
        sendAll: opts?.sendAll,
        docIds: docChip ? [docChip] : [],
        filters: {
          assignee: f.assignee ?? undefined,
          type: f.type ?? undefined,
          priority: f.priority ?? undefined,
          q: f.q ?? undefined,
        },
      });
      setText('');
      await qc.invalidateQueries({ queryKey: ['assist', 'chat', id] });
      return true;
    } catch (e) {
      const body = assistError(e);
      setError(body?.detail ?? extractError(e));
      return false;
    } finally {
      setSending(false);
    }
  };

  /** The composer's message with the passages waiting in the tray; they leave the tray once it is sent. */
  const sendComposed = async () => {
    if (await send(outgoing)) quotes.clear();
  };

  // A request from an entry point ("Ask about this ticket", "Ask this page"…)
  useEffect(() => {
    if (!ctx?.pending) return;
    const p = ctx.consumePending();
    setView('chat');
    if (p?.text) void send(p.text);
    else if (p && !p.fresh && (p.scope === 'doc' || p.scope === 'ticket') && projectId) {
      // "Ask this page" / "Ask about this ticket" pick up the latest chat about it (the server decides)
      void assistApi
        .createChat(projectId, {
          scope: p.scope,
          ticketId: p.scope === 'ticket' ? (p.ticketId ?? ctx.ticketId) : null,
          docId: p.scope === 'doc' ? (p.docId ?? ctx.docId) : null,
        })
        .then((c) => ctx.setChatId(c.id))
        .catch((e: unknown) => setError(extractError(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.pending]);

  const msgCount = chat.data?.messages.length ?? 0;
  const lastLen = msgCount ? (chat.data?.messages[msgCount - 1]?.text.length ?? 0) : 0;
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgCount, lastLen]);

  // The page reads this width and leaves it free (App.tsx), so the board and its header shrink beside the dock
  const dockOpen = !!ctx?.open;
  useEffect(() => {
    if (!dockOpen) return undefined;
    const root = document.documentElement;
    root.style.setProperty('--as-dock-w', `${panel.maximized ? 0 : panel.width}px`);
    // the ticket window stands beside the chat while there is room for both, also after the browser is resized
    const place = () => {
      const beside = !panel.maximized && window.innerWidth - panel.width >= TICKET_ROOM;
      root.style.setProperty('--as-chat-w', `${beside ? panel.width : 0}px`);
    };
    place();
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      root.style.removeProperty('--as-dock-w');
      root.style.removeProperty('--as-chat-w');
    };
  }, [dockOpen, panel.maximized, panel.width]);

  // Esc closes the dock, except while a text field has the focus (a draft is not lost), a dialog is open (Esc is
  // for that dialog) or the dock is maximized (Esc first goes back to the normal size)
  const closeDock = ctx?.close;
  useEffect(() => {
    if (!dockOpen || !closeDock) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || panel.maximized) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector(`${ROLE_DIALOG}, [aria-modal="true"]`)) return;
      closeDock();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dockOpen, closeDock, panel.maximized]);

  if (!ctx || !ctx.open) return null;

  const switchScope = async (s: AssistScope) => {
    ctx.setScope(s);
    if (ctx.chatId) {
      try {
        await assistApi.patchChat(ctx.chatId, {
          scope: s,
          ticketId: s === 'ticket' ? ctx.ticketId : undefined,
        });
        await chat.refetch();
      } catch (e) {
        setError(extractError(e));
      }
    }
  };

  const b = state?.boardAi;
  const notConfigured = b?.state === 'not_configured';
  const chatFeature = state?.features.find((f) => f.key === 'chat');
  const chatOff = chatFeature ? !chatFeature.on : false;
  const messages = chat.data?.messages ?? [];
  // no chat yet, one that has loaded, or one that could not be: nothing said in it is about to show
  const welcomes = !sending && (!ctx.chatId || !!chat.data || chat.isError);
  const placeholder =
    scope === 'ticket'
      ? 'Ask about this ticket…'
      : scope === 'all'
        ? 'Ask about all your projects…'
        : scope === 'doc'
          ? 'Ask about this page…'
          : 'Ask about this project…';
  // how full the CLI session of this chat is, as of the newest answer that says so
  const sessionFill = [...messages].reverse().find((m) => m.role === 'ai' && m.context.contextWindow)
    ?.context.contextWindow;
  const loadFailed = st.isError && !state;
  const disabled = notConfigured || chatOff || loadFailed || !!held;
  const sizing = panelSizing(panel);
  const f = ctx.filters;
  const filterLabel = f.assignee || f.type || f.priority || f.q ? 'Filtered' : 'No filters';

  return (
    <aside
      className={`as-dock ai-root ${sizing.className}`}
      style={sizing.style}
      data-testid="assist-dock"
      aria-label="Board AI"
    >
      <PanelResizer panel={panel} label="Resize Board AI" />
      <div className="as-head" hidden={view === 'history'}>
        <BoardAiAvatar size={34} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="as-head-title">Board AI</div>
          <div className="as-head-sub">
            <span className={`as-dot ${b?.state === 'ready' ? '' : 'as-dot-grey'}`} />
            {!b ? (
              ' '
            ) : b.state === 'ready' ? (
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {b.name ?? 'Board AI'}
                {b.providerLabel ? ` (${b.providerLabel})` : ''} · online
              </span>
            ) : (
              (b.status?.label ?? 'Claude Code was not found')
            )}
          </div>
        </div>
        <button
          type="button"
          className="ai-icobtn"
          title="Chat history"
          aria-label="Chat history"
          onClick={() => setView(view === 'history' ? 'chat' : 'history')}
        >
          <LineIcon name="clock" size={15} />
        </button>
        <button
          type="button"
          className="ai-icobtn"
          title="New chat"
          aria-label="New chat"
          onClick={() => {
            ctx.startFresh();
            setView('chat');
          }}
        >
          <LineIcon name="plus" size={15} />
        </button>
        <button type="button" className="ai-icobtn" title="Close" aria-label="Close Board AI" onClick={ctx.close}>
          <LineIcon name="close" size={14} />
        </button>
      </div>
      {view === 'history' ? (
        <History
          projectId={projectId}
          onBack={() => setView('chat')}
          onClose={ctx.close}
          onOpen={(id) => {
            ctx.setChatId(id);
            setView('chat');
          }}
          onNew={() => {
            ctx.startFresh();
            setView('chat');
          }}
        />
      ) : (
        <>
          <div
            style={{ padding: '12px 16px 0', display: 'flex', flexDirection: 'column', gap: 8, position: 'relative' }}
          >
            {loadFailed && (
              <div className="ai-notice ai-notice-error" data-testid="assist-load-error">
                Board AI could not load: {extractError(st.error)}.
              </div>
            )}
            {scope === 'doc' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b style={{ fontSize: 14 }}>Ask this page</b>
                <button
                  type="button"
                  className="ai-link"
                  style={{ fontSize: 12 }}
                  onClick={() => void switchScope('project')}
                >
                  Ask about the project instead
                </button>
              </div>
            )}
            {scope !== 'doc' && (
              <div className="as-scope" role="tablist" aria-label="Scope">
                {SCOPES.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    role="tab"
                    aria-selected={scope === s.key}
                    className={scope === s.key ? 'as-scope-on' : ''}
                    disabled={s.key === 'ticket' && !ctx.ticketId}
                    title={
                      s.key === 'ticket' && !ctx.ticketId ? 'Open a ticket to ask about it' : `${s.reads} · ${s.size}`
                    }
                    onClick={() => void switchScope(s.key)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setScopeHelp(true);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span className="as-ctx-chip">
                <span>
                  <LineIcon name="folder" size={13} /> {scope === 'all' ? 'All projects' : ctx.projectName}
                </span>
              </span>
              {scope === 'ticket' && ctx.ticketId && (
                <span className="as-ctx-chip">
                  <span>
                    <LineIcon name="page" size={13} /> {ctx.ticketId}
                  </span>
                </span>
              )}
              {scope === 'project' && (
                <span className="as-ctx-chip" title="The board's active filters are sent with the question">
                  <span>
                    <LineIcon name="settings" size={13} /> {filterLabel}
                  </span>
                </span>
              )}
              {scope === 'doc' ? (
                <span className="as-ctx-chip">
                  <span>
                    <LineIcon name="page" size={13} /> This page
                  </span>
                </span>
              ) : (
                <span className="as-ctx-chip" style={{ position: 'relative' }}>
                  <button
                    type="button"
                    style={{ color: '#1E2A22', fontSize: 11.5, fontWeight: 600, fontFamily: 'inherit' }}
                    onClick={() => setDocPicker((v) => !v)}
                    data-testid="assist-doc-chip"
                  >
                    <LineIcon name="page" size={13} />{' '}
                    {docChip ? (tree.data?.find((n) => n.id === docChip)?.title ?? 'Doc') : 'No doc selected'}
                  </button>
                  {docChip && (
                    <button type="button" aria-label="Remove doc" onClick={() => setDocChip(null)}>
                      <LineIcon name="close" size={14} />
                    </button>
                  )}
                  {docPicker && (
                    <div className="as-menu" style={{ top: 26, left: 0, maxHeight: 220, overflowY: 'auto' }}>
                      {(tree.data ?? []).length === 0 && (
                        <div className="ai-muted" style={{ padding: 8 }}>
                          No docs yet
                        </div>
                      )}
                      {(tree.data ?? []).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setDocChip(n.id);
                            setDocPicker(false);
                          }}
                        >
                          <LineIcon name="page" size={13} /> {n.title}
                        </button>
                      ))}
                    </div>
                  )}
                </span>
              )}
              <button
                type="button"
                className="ai-icobtn"
                style={{ width: 22, height: 22, fontSize: 12 }}
                title="What the Board AI may read"
                aria-label="What the Board AI may read"
                onClick={() => setScopeHelp((v) => !v)}
              >
                <LineIcon name="info" size={14} />
              </button>
            </div>
            {scopeHelp && (
              <div className="as-popover" style={{ top: 50, left: 16, right: 16 }} data-testid="assist-scope-help">
                <div className="as-label" style={{ marginTop: 2 }}>
                  Scope · what the Board AI may read
                </div>
                <div role="radiogroup" aria-label="Scope" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {SCOPES.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      role="radio"
                      aria-checked={scope === s.key}
                      className={`as-radio-row ${scope === s.key ? 'as-radio-on' : ''}`}
                      disabled={s.key === 'ticket' && !ctx.ticketId}
                      onClick={() => {
                        setScopeHelp(false);
                        void switchScope(s.key);
                      }}
                    >
                      <span className="as-radio" aria-hidden />
                      <span style={{ flex: 1 }}>
                        <span style={{ display: 'block', fontWeight: 700, fontSize: 12.5 }}>{s.label}</span>
                        <span style={{ display: 'block', fontSize: 11, color: '#5B6B60' }}>
                          {s.warn ? s.reads : `${s.reads} · ${s.size}`}
                        </span>
                      </span>
                      {s.warn && (
                        <span className="ai-chip" style={{ background: '#FDF3E3', color: '#B4571F' }}>
                          {s.size}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="as-body" ref={bodyRef}>
            {notConfigured && state && <ClaudeCodeMissing state={state} />}
            {!notConfigured && chatOff && (
              <div className="as-tile" data-testid="assist-feature-off">
                <div className="as-tile-title">Chat is turned off for this board</div>
                <div className="ai-hint">
                  Turned off in Settings → AI. Header button and {`⌘J`} are hidden; other features keep working.
                </div>
                <button
                  type="button"
                  className="ai-btn ai-btn-sm"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={ctx.onOpenSettings}
                >
                  Open Settings → AI
                </button>
              </div>
            )}
            <FadeAway>
              {/* not while a chat loads or a question is on its way: it would leave again over what was said */}
              {!messages.length && welcomes && !notConfigured && !chatOff && !loadFailed && (
                <Welcome
                  scope={scope}
                  about={scope === 'ticket' && ctx.ticketId ? ctx.ticketId : ctx.projectName}
                  docTitle={tree.data?.[0]?.title}
                  emptyBoard={state?.ticketCount === 0}
                  held={!!held}
                  onAsk={(q) => void send(q)}
                  onClose={ctx.close}
                />
              )}
            </FadeAway>
            {(chat.data?.compactions ?? 0) > 0 && (
              <div className="ai-muted" style={{ textAlign: 'center' }} data-testid="assist-summarised">
                Earlier messages summarised
              </div>
            )}
            {chat.data &&
              messages.map((m) =>
                m.role === 'note' ? (
                  <div
                    key={m.id}
                    className="ai-muted"
                    style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                    data-testid="assist-divider"
                  >
                    <span style={{ flex: 1, height: 1, background: '#E3E8E5' }} />
                    <span>{m.text}</span>
                    <span style={{ flex: 1, height: 1, background: '#E3E8E5' }} />
                  </div>
                ) : m.role === 'user' ? (
                  <div key={m.id} className="as-user">
                    <UserText text={m.text} />
                  </div>
                ) : (
                  <AnswerBlock key={m.id} msg={m} chat={chat.data!} />
                ),
              )}
          </div>
          <SelectToReply containerRef={bodyRef} onReply={quotes.add} disabled={disabled} />
          <div className="as-composer">
            <FadeAway>
              {held && (
                <HeldNote held={held} onOpenToday={() => ctx.setHealthOpen(true)} onLeave={() => fadeChat(ctx.close)} />
              )}
            </FadeAway>
            <ReplyTray
              replies={quotes.replies}
              focusId={quotes.focusId}
              onChange={quotes.update}
              onRemove={quotes.remove}
              onDone={() => inputRef.current?.focus()}
            />
            <div className="as-composer-box">
              <textarea
                ref={inputRef}
                rows={1}
                value={text}
                placeholder={held?.field ?? (quotes.replies.length ? 'Anything else? (optional)' : placeholder)}
                disabled={disabled}
                aria-label="Ask the Board AI"
                data-testid="assist-input"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendComposed();
                  }
                }}
              />
              <button
                type="button"
                className="as-send"
                disabled={disabled || sending || !outgoing.trim()}
                aria-label="Send"
                onClick={() => void sendComposed()}
              >
                <LineIcon name="send" size={16} />
              </button>
            </div>
            {error && (
              <div className="ai-error-text" style={{ marginTop: 6 }}>
                {error}
              </div>
            )}
            <div className="as-foot">
              <LineIcon name="shield" size={13} />{' '}
              {scope === 'doc'
                ? 'Only this page and linked tickets are sent.'
                : 'Changes it can undo are made at once and listed. Answers can be wrong.'}
              {sessionFill && <ContextMeter used={sessionFill.used} size={sessionFill.size} />}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
