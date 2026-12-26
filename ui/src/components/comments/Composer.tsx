import { useEffect, useMemo, useRef, useState } from 'react';
import { uploadAnyFile } from '../../api/tickets';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { RefSuggester, type SuggestMember } from '../docs/RefSuggester';
import { Icon } from '../docs/Icon';
import { DiagramIcon } from '../diagrams/DiagramIcon';
import { useDiagramStarter } from '../diagrams/useDiagramStarter';
import { SketchIcon } from '../sketch/SketchIcon';
import { useSketchStarter } from '../sketch/useSketchStarter';
import { CanvasIcon } from '../canvas/CanvasIcon';
import { useCanvasStarter } from '../canvas/useCanvasStarter';
import { firstDiagramFile } from '../diagrams/diagramFile';
import { aiAvailability } from '../ai/aiAvailability';
import { useAiBoardState } from '../ai/aiUi';
import { AskSplit, mentionedAi, type SendOpts } from '../ai/ComposerAi';
import { EditorAiSelectionBar, useEditorAi } from '../ai/editor/useEditorAi';
import { textareaAdapter } from '../ai/editor/adapters';
import { mentionRefs, toFriendly, toStored } from '../../utils/mentionText';
import { COUNTER_FROM, MAX_COMMENT_CHARS, draftKey, readJson, writeJson, type Person } from './commentUtils';
import { LineIcon } from '../ui/LineIcon';

interface Chip {
  id: string;
  name: string;
  size?: number;
  status: 'uploading' | 'done' | 'error';
  markdown?: string;
  isImage: boolean;
}

interface Props {
  ticketId: string;
  projectId: string;
  me: Person;
  members: SuggestMember[];
  /** Edit in place: starts with this text, label "EDITING" and a Save button. */
  initial?: string;
  editing?: boolean;
  autoFocus?: boolean;
  /** Called with the comment text, and how to send it when the person chose (the Ask button). */
  onSubmit: (text: string, opts?: SendOpts) => void;
  onCancel: () => void;
  /** Text to put below what is in the box ("Edit" on an unsent comment, Ask on a hover card); a new `n` adds it once. */
  added?: { n: number; text: string };
  /** The team the Send to button offers first (the ticket's AI assignee). */
  defaultAskId?: string | null;
}

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';

function Avatar({ person }: { person: Person }) {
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
      }}
    >
      {person.initials}
    </div>
  );
}

const kb = {
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
  padding: '1px 6px',
  borderRadius: 4,
  border: '1px solid #DCE6DF',
  background: '#F6FAF7',
  color: '#5B6B60',
} as const;

/**
 * The comment box: Write / Preview, markdown toolbar, attachments, draft kept on this device.
 * @param props.ticketId - Ticket the comment belongs to; also keys the saved draft and attachment uploads.
 * @param props.projectId - Project used for `[[` doc references.
 * @param props.me - Author shown next to the box.
 * @param props.members - Members offered for @mentions.
 * @param props.initial - Starting text; used with `editing` to edit a comment in place.
 * @param props.editing - Edit mode: label "EDITING" and a Save button, no draft kept.
 * @param props.autoFocus - Focus the box on mount.
 * @param props.onSubmit - Called with the comment text and, when chosen, how to send it (the Ask button).
 * @param props.onCancel - Called when the box is dismissed.
 * @param props.defaultAskId - AI member the Ask button asks first.
 */
export function Composer({
  ticketId,
  projectId,
  me,
  members,
  initial = '',
  editing = false,
  autoFocus = true,
  onSubmit,
  onCancel,
  added,
  defaultAskId,
}: Props) {
  // the box shows a mention as @PM; the comment is saved with the member's id (`stored`)
  const [start] = useState(() => (editing ? initial : readJson<string>(draftKey(ticketId), '')));
  const [text, setText] = useState(() => toFriendly(start));
  const people = useMemo(
    () => [...members, ...mentionRefs(start), ...mentionRefs(added?.text ?? '')],
    [members, start, added],
  );
  const stored = useMemo(() => toStored(text, people), [text, people]);
  const { members: aiMap } = useAiBoardState();
  const mentioned = useMemo(() => mentionedAi(stored, aiMap), [stored, aiMap]);
  // AI teams that can take a message now (the Send to split button), the ticket's assignee first
  const askable = useMemo(
    () =>
      [...aiMap.values()]
        .filter((m) => m.kind === 'ai' && aiAvailability(m).usable)
        .sort((a, b) => Number(b.id === defaultAskId) - Number(a.id === defaultAskId)),
    [aiMap, defaultAskId],
  );
  const [askId, setAskId] = useState<string | null>(null);
  const asking = askable.find((m) => m.id === askId) ?? askable[0];
  const [menu, setMenu] = useState<null | 'ask'>(null);
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [chips, setChips] = useState<Chip[]>([]);
  const [saved, setSaved] = useState(!editing && !!readJson<string>(draftKey(ticketId), ''));
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // AI in the comment box: /ai or Ctrl+J, and a selection bar (design/screens/ai-where-you-work.md, D)
  const adapter = useMemo(() => textareaAdapter(() => ta.current), []);
  const ai = useEditorAi({ surface: 'comment', projectId, ticketId, adapter, enabled: tab === 'write' });

  useEffect(() => {
    if (autoFocus) ta.current?.focus();
    const el = ta.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // only what is asked for while the box is open: what was asked before it opened is already in its draft
  const taken = useRef(added?.n);
  // Text already sent: the box stays open while the comment is posted, and a save still waiting must not put
  // that text back as the draft (it came back the next time the box was opened)
  const sentText = useRef<string | null>(null);
  // what the last Send took with it: it stays in the box until that comment arrives. `text` is null once the box no
  // longer starts with it, which is the person writing something else.
  const onItsWay = useRef<{ text: string | null; chips: string[] } | null>(null);
  useEffect(() => {
    if (!added || added.n === taken.current) return;
    taken.current = added.n;
    const more = toFriendly(added.text);
    // what the box still shows of a comment on its way is not draft: that comment is kept as unsent until it arrives
    const sent = onItsWay.current;
    onItsWay.current = null;
    sentText.current = null;
    if (sent) setChips((all) => all.filter((c) => !sent.chips.includes(c.id)));
    setText((now) => {
      const took = sent?.text;
      const gone = !!took && now.startsWith(took) && /^(\s|$)/.test(now.slice(took.length));
      const box = gone ? now.slice(took.length).trim() : now;
      const next = !box.trim() || box.trim() === more.trim() ? more : `${box}\n\n${more}`;
      // written here too: a text equal to what the box held changes nothing, and the send cleared the draft
      if (!editing) writeJson(draftKey(ticketId), next.trim() ? next : null);
      return next;
    });
    setTab('write');
    ta.current?.focus();
  }, [added, editing, ticketId]);

  // the draft is kept per ticket on this device while typing
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (editing) return;
    const took = onItsWay.current?.text;
    if (took && !text.startsWith(took)) onItsWay.current!.text = null;
    if (sentText.current !== null && text === sentText.current) return;
    sentText.current = null;
    // stored at once: a reload can come before any pause
    writeJson(draftKey(ticketId), text.trim() ? text : null);
    const t = setTimeout(() => {
      draftTimer.current = null;
      setSaved(!!text.trim());
    }, 400);
    draftTimer.current = t;
    return () => clearTimeout(t);
  }, [text, ticketId, editing]);

  const uploading = chips.some((c) => c.status === 'uploading');
  const tooLong = stored.length > MAX_COMMENT_CHARS;
  const hasContent = !!text.trim() || chips.some((c) => c.status === 'done');
  const canSend = hasContent && !uploading && !tooLong;

  function wrap(before: string, after = before, placeholder = '') {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const picked = value.slice(a, b) || placeholder;
    const next = value.slice(0, a) + before + picked + after + value.slice(b);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + picked.length);
    });
  }
  function prefixLines(prefix: string) {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const start = value.lastIndexOf('\n', a - 1) + 1;
    const block = value
      .slice(start, b)
      .split('\n')
      .map((l) => prefix + l)
      .join('\n');
    setText(value.slice(0, start) + block + value.slice(b));
    requestAnimationFrame(() => el.focus());
  }
  function insert(token: string) {
    const el = ta.current;
    if (!el) return;
    el.focus();
    const { selectionStart: a, selectionEnd: b, value } = el;
    setText(value.slice(0, a) + token + value.slice(b));
    requestAnimationFrame(() => {
      el.setSelectionRange(a + token.length, a + token.length);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  /** Put a diagram's line on a line of its own at the caret. */
  function insertDiagramLine(md: string) {
    const el = ta.current;
    if (!el) {
      setText((t) => `${t}${t && !t.endsWith('\n') ? '\n' : ''}${md}\n`);
      return;
    }
    const { selectionStart: a, selectionEnd: b, value } = el;
    const lead = a > 0 && value[a - 1] !== '\n' ? '\n' : '';
    const token = `${lead}${md}\n`;
    setText(value.slice(0, a) + token + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + token.length, a + token.length);
    });
  }
  const diagram = useDiagramStarter({
    projectId,
    saveTo: `${ticketId} comment`,
    itemKind: 'comment',
    onInsert: insertDiagramLine,
  });

  const sketch = useSketchStarter({
    ownerKind: 'comment',
    ownerId: ticketId,
    projectId,
    ownerLabel: ticketId,
    onInsert: insertDiagramLine,
  });

  const canvas = useCanvasStarter({
    ownerKind: 'comment',
    ownerId: ticketId,
    projectId,
    ownerLabel: ticketId,
    onInsert: insertDiagramLine,
  });

  function addFiles(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const isImage = file.type.startsWith('image/');
      setChips((c) => [...c, { id, name: file.name, size: file.size, status: 'uploading', isImage }]);
      uploadAnyFile(file)
        .then((res) =>
          setChips((c) => c.map((x) => (x.id === id ? { ...x, status: 'done', markdown: res.markdown } : x))),
        )
        .catch(() => setChips((c) => c.map((x) => (x.id === id ? { ...x, status: 'error' } : x))));
    }
  }

  function send(how?: SendOpts) {
    if (!canSend) return;
    const extra = chips
      .filter((c) => c.status === 'done' && c.markdown)
      .map((c) => c.markdown)
      .join('\n\n');
    setMenu(null);
    const opts = how;
    if (!editing) {
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = null;
      sentText.current = text;
      onItsWay.current = { text: text.trimEnd(), chips: chips.filter((c) => c.status === 'done').map((c) => c.id) };
      writeJson(draftKey(ticketId), null);
      setSaved(false);
    }
    onSubmit([stored.trim(), extra].filter(Boolean).join('\n\n'), opts);
  }
  /** Ctrl+Shift+Enter: send to the team. The first AI mentioned gets the text; without a mention, the Send button's team. */
  function ask() {
    if (mentioned.length) send({ askMemberId: mentioned[0].id });
    else if (asking) send({ askMemberId: asking.id });
  }

  function cancel() {
    if (!editing && !text.trim() && chips.length === 0) writeJson(draftKey(ticketId), null);
    onCancel();
  }

  const btn: React.CSSProperties = {
    minWidth: 28,
    height: 28,
    padding: '0 5px',
    borderRadius: 6,
    border: 'none',
    background: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    color: '#5B6B60',
    fontSize: 12,
    fontWeight: 700,
    fontFamily: 'inherit',
  };
  const tools = useMemo(
    () => [
      { label: 'Bold', node: <b>B</b>, run: () => wrap('**', '**', 'bold') },
      { label: 'Italic', node: <i style={{ fontFamily: 'serif' }}>i</i>, run: () => wrap('_', '_', 'italic') },
      { label: 'Code', node: <Icon name="i33" size={14} strokeWidth={1.8} />, run: () => wrap('`', '`', 'code') },
      {
        label: 'Link',
        node: <Icon name="link" size={14} strokeWidth={1.8} />,
        run: () => wrap('[', '](https://)', 'text'),
      },
      { label: 'Quote', node: <span style={{ fontSize: 14 }}>❝</span>, run: () => prefixLines('> ') },
      { label: 'List', node: <Icon name="i05" size={0} />, run: () => prefixLines('- ') },
    ],
    [],
  );

  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <Avatar person={me} />
      <div
        data-testid={editing ? 'comment-editor' : 'comment-composer'}
        style={{
          flex: 1,
          minWidth: 0,
          border: '1px solid #2E6F40',
          boxShadow: '0 0 0 3px rgba(46,111,64,0.14)',
          borderRadius: 10,
          background: '#FFFFFF',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: '8px 10px',
            borderBottom: tab === 'write' ? '1px solid #EEF3EF' : undefined,
            background: '#FBFCFB',
          }}
        >
          <div style={{ display: 'inline-flex', background: '#EEF1EE', borderRadius: 8, padding: 3, gap: 2 }}>
            {(['write', 'preview'] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-testid={`comment-tab-${t}`}
                onClick={() => setTab(t)}
                style={{
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px 12px',
                  borderRadius: 6,
                  fontFamily: 'inherit',
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: tab === t ? '#FFFFFF' : 'transparent',
                  color: tab === t ? '#1E2A22' : '#5B6B60',
                  boxShadow: tab === t ? '0 1px 2px rgba(30,42,34,0.10)' : undefined,
                }}
              >
                {t === 'write' ? 'Write' : 'Preview'}
              </button>
            ))}
          </div>
          {editing && (
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.06em', color: '#2E6F40', marginLeft: 8 }}>
              EDITING
            </span>
          )}
          {tab === 'write' && (
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 1 }}>
              {tools.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  aria-label={t.label}
                  title={t.label}
                  style={btn}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    t.run();
                  }}
                >
                  {t.label === 'List' ? <span style={{ fontSize: 15, lineHeight: 1 }}>≡</span> : t.node}
                </button>
              ))}
              <span style={{ width: 1, height: 16, background: '#DCE6DF', margin: '0 5px' }} />
              <button
                type="button"
                aria-label="Insert doc reference"
                title="Link a doc or ticket"
                style={{ ...btn, fontFamily: 'var(--font-mono)', fontSize: 11 }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insert('[[');
                }}
              >
                [[ ]]
              </button>
              {sketch.available && (
                <button
                  type="button"
                  aria-label="Sketch"
                  title="Sketch (draw freehand)"
                  data-testid="comment-sketch"
                  style={{ ...btn, color: '#5A49C2' }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void sketch.start();
                  }}
                >
                  <SketchIcon name="sketch" size={14} />
                </button>
              )}
              {canvas.available && (
                <button
                  type="button"
                  aria-label="Canvas"
                  title="Canvas (boards on one large plane)"
                  data-testid="comment-canvas"
                  style={{ ...btn, color: '#244E78' }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void canvas.start();
                  }}
                >
                  <CanvasIcon name="canvas" size={14} />
                </button>
              )}
              {diagram.available && (
                <>
                  <button
                    type="button"
                    aria-label="Diagram"
                    title="Diagram (draw.io)"
                    data-testid="comment-diagram"
                    style={{ ...btn, color: '#2E6F40' }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      diagram.startNew();
                    }}
                  >
                    <DiagramIcon name="drawio" size={14} />
                  </button>
                  {diagram.fileInput}
                </>
              )}
              <button
                type="button"
                aria-label="Mention a member"
                title="Mention a member"
                style={{ ...btn, color: '#2F6FB0' }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insert('@');
                }}
              >
                @
              </button>
            </div>
          )}
        </div>

        {tab === 'preview' && (
          <div
            data-testid="comment-preview"
            style={{ padding: '12px 14px', minHeight: 72, fontSize: 14, lineHeight: 1.6 }}
          >
            {text.trim() ? (
              <MarkdownRenderer>{stored}</MarkdownRenderer>
            ) : (
              <span style={{ color: '#9AA8A0' }}>Nothing to preview</span>
            )}
          </div>
        )}
        {
          <textarea
            ref={ta}
            value={text}
            data-testid="comment-textarea"
            aria-label="Comment"
            placeholder="Add a comment…"
            data-ai-editor
            onChange={(e) => {
              setText(e.target.value);
              ai.onInput();
            }}
            onKeyDown={(e) => {
              if (ai.onKeyDown(e)) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.shiftKey && !editing) {
                e.preventDefault();
                ask();
              } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                send();
              } else if (e.key === 'Escape' && !e.defaultPrevented) {
                e.preventDefault();
                e.stopPropagation();
                cancel();
              }
            }}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.length) {
                e.preventDefault();
                addFiles(files);
              }
            }}
            onDrop={(e) => {
              const dg = diagram.available ? firstDiagramFile(e.dataTransfer.files) : null;
              if (dg) {
                e.preventDefault();
                void diagram.startImport(dg);
              } else if (e.dataTransfer.files.length) {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }
            }}
            rows={3}
            style={{
              display: tab === 'write' ? 'block' : 'none',
              width: '100%',
              boxSizing: 'border-box',
              border: 'none',
              outline: 'none',
              resize: 'vertical',
              minHeight: 72,
              padding: '12px 14px',
              font: 'inherit',
              fontSize: 14,
              lineHeight: 1.6,
              color: '#1E2A22',
              background: '#FFFFFF',
            }}
          />
        }

        {chips.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 12px 10px' }}>
            {chips.map((c) => (
              <div
                key={c.id}
                data-testid="comment-chip"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  border: '1px solid #E3E8E5',
                  borderRadius: 8,
                  padding: '7px 10px',
                  minWidth: 200,
                  background: '#FFFFFF',
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 6,
                    background: '#E8F1FB',
                    color: '#2F6FB0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="i00" size={14} />
                </span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#1E2A22',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {c.name}
                  </span>
                  <span style={{ fontSize: 11.5, color: c.status === 'error' ? '#C4432A' : '#5B6B60' }}>
                    {c.status === 'uploading'
                      ? 'Uploading…'
                      : c.status === 'error'
                        ? 'Upload failed'
                        : c.size != null
                          ? `${Math.max(1, Math.round(c.size / 1024))} KB`
                          : ''}
                  </span>
                  {c.status === 'uploading' && (
                    <span style={{ height: 3, borderRadius: 2, background: '#E3E8E5', overflow: 'hidden' }}>
                      <span
                        className="mc-bar"
                        style={{ display: 'block', height: 3, width: '60%', background: '#2E6F40' }}
                      />
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${c.name}`}
                  onClick={() => setChips((x) => x.filter((y) => y.id !== c.id))}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#9AA8A0', padding: 2 }}
                >
                  <Icon name="close" size={12} strokeWidth={2} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 12px',
            borderTop: '1px solid #EEF3EF',
          }}
        >
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 12.5,
              fontWeight: 600,
              color: '#5B6B60',
            }}
          >
            {/* a paperclip, as drawn (TicketComments C); i24 is the copy icon */}
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0 }}
            >
              <path d="M21 11L12.5 19.5A5 5 0 0 1 5.4 12.4L13.5 4.3A3.3 3.3 0 0 1 18.2 9L10.1 17.1A1.7 1.7 0 0 1 7.7 14.7L15 7.4" />
            </svg>
            Attach
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          {!(!editing && (mentioned.length > 0 || asking)) && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#9AA8A0' }}>
              <span style={kb}>{MOD}</span>+<span style={kb}>Enter</span>
            </span>
          )}
          {!editing && mentioned.length > 0 && (
            <span
              data-testid="comment-ai-mentioned"
              className="tw-mentioned"
              title={`A mention is just a pill. ${MOD}+Shift+Enter sends to the first team mentioned.`}
            >
              <span style={{ color: '#2F6FB0', fontWeight: 700 }}>@</span> {mentioned.length} AI mentioned
              {/* The picked AI as a purple pill (the box itself is plain text: "@Reviewer") */}
              {mentioned.map((m) => (
                <span
                  key={m.id}
                  data-testid="comment-ai-pill"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '1px 8px',
                    borderRadius: 999,
                    background: '#ECE9FA',
                    color: '#6D5DD3',
                    fontSize: 11.5,
                    fontWeight: 700,
                    marginLeft: 2,
                  }}
                >
                  <LineIcon name="sparkle" size={11} />
                  {m.name}
                </span>
              ))}
            </span>
          )}
          {stored.length >= COUNTER_FROM && (
            <span
              data-testid="comment-counter"
              style={{ fontSize: 11.5, color: tooLong ? '#C4432A' : '#B4791E', marginLeft: 6 }}
            >
              {stored.length.toLocaleString()} / {MAX_COMMENT_CHARS.toLocaleString()}
            </span>
          )}
          <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {!editing && mentioned.length === 0 && asking && (
              <AskSplit
                member={asking}
                options={askable}
                open={menu === 'ask'}
                disabled={!canSend}
                onToggle={() => setMenu(menu === 'ask' ? null : 'ask')}
                onPick={(id) => {
                  setAskId(id);
                  setMenu(null);
                }}
                onAsk={() => ask()}
              />
            )}
            <button type="button" className="st-btn" data-testid="comment-cancel" onClick={cancel}>
              Cancel
            </button>
            <button
              type="button"
              className="st-btn st-btn-primary"
              data-testid="comment-send"
              disabled={!canSend}
              onClick={() => send()}
            >
              {!editing && <LineIcon name="send" size={13} />}
              {editing ? 'Save' : 'Comment'}
            </button>
          </span>
        </div>
        {!editing && (mentioned.length > 0 || asking) && (
          <div
            data-testid="comment-send-hint"
            style={{
              padding: '0 12px 9px',
              fontSize: 11.5,
              color: '#5B6B60',
              textAlign: 'right',
              whiteSpace: 'nowrap',
            }}
          >
            <span style={kb}>{MOD}+Enter</span> comment · <span style={kb}>{MOD}+Shift+Enter</span> send
            {mentioned.length > 0 ? ' to the team' : ''}
          </div>
        )}
        {!editing && saved && (
          <div
            data-testid="comment-draft-saved"
            style={{
              padding: '0 14px 8px',
              fontSize: 11.5,
              color: '#5B6B60',
              display: 'flex',
              gap: 6,
              alignItems: 'center',
            }}
          >
            <span style={{ color: '#2E6F40', display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
              <Icon name="check" size={12} strokeWidth={2.4} />
              Draft saved
            </span>
            <span>· kept on this device, per ticket</span>
          </div>
        )}
      </div>
      <RefSuggester targetRef={ta} projectId={projectId} keyPrefix={ticketId.split('-')[0]} members={members} />
      {ai.layer}
      <EditorAiSelectionBar ai={ai} adapter={adapter} />
    </div>
  );
}
