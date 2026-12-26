import { useEffect, useRef, useState, type ReactNode } from 'react';
import { extractError } from '../../api/extractError';
import { useIdeaComments } from '../../api/ideas';
import { useMembers } from '../../api/members';
import { uploadAnyFile, useTicket } from '../../api/tickets';
import type { EvidenceKind, Idea, IdeaEvidence } from '../../types/idea';
import { useToast } from '../Toast';
import { personFor } from '../comments/commentUtils';
import { useDiagramStarter } from '../diagrams/useDiagramStarter';
import { SKETCH_LINE } from '../sketch/sketchRefs';
import { useSketchStarter } from '../sketch/useSketchStarter';
import { hasDraft, useDraft } from './useDraft';
import { TicketPicker } from './TicketPicker';
import {
  EVIDENCE_TYPES,
  MAX_NOTE,
  commentEvidence,
  evidenceKey,
  plainWords,
  webAddress,
  type CommentPiece,
} from './evidence';
import { IdeaIcon } from './ideaIcons';
import { useLinkedTickets } from './ideaLinks';
import { asEvidence, pageEvidence, type PageEvidence } from './pageEvidence';

/** A piece of evidence that is about to be added. */
export interface NewEvidence {
  kind: EvidenceKind;
  ref: string;
  title: string;
}

const KINDS = ['comment', 'file', 'link', 'sketch', 'diagram', 'ticket', 'note'] as const;
type Kind = (typeof KINDS)[number];

/** What of the page each kind offers to pick. */
const FROM_PAGE: Partial<Record<Kind, PageEvidence['kind'][]>> = {
  file: ['picture'],
  link: ['link'],
  sketch: ['sketch'],
  diagram: ['diagram', 'canvas'],
};

interface Props {
  idea: Idea;
  /** The assumptions it can support. With several, the reader ticks which. */
  assumptions: { id: string; text: string; evidence?: IdeaEvidence[] }[];
  /** The project a ticket key belongs to. */
  ticketProject: (key: string) => string | undefined;
  onAdd: (v: NewEvidence & { assumptionIds: string[] }) => Promise<void>;
}

/** Where the note or link being written for some assumptions is kept while another tab is shown. */
const draftKey = (ideaId: string, what: 'kind' | 'text' | 'title', assumptionId = '') =>
  `evidence:${ideaId}:${assumptionId}:${what}`;

/** Whether a note or link is being written for an assumption. */
export const hasEvidenceDraft = (ideaId: string, assumptionId: string) =>
  hasDraft(draftKey(ideaId, 'text', assumptionId));

/** The dashed "Add comment, file, link or sketch" row; a click opens the choices in its place. */
export function AddEvidence(props: Props) {
  const { idea, assumptions } = props;
  const [open, setOpen] = useState(() => hasEvidenceDraft(idea.id, onlyOne(assumptions)));
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  if (open) return <EvidenceForm {...props} onClose={() => setOpen(false)} />;
  return (
    <button ref={button} type="button" className="is-ev-add" onClick={() => setOpen(true)}>
      <IdeaIcon name="plus" size={13} />
      Add comment, file, link or sketch
    </button>
  );
}

/** The id of the assumption when there is one, else '' (the form of the Evidence tab). */
const onlyOne = (assumptions: { id: string }[]) => (assumptions.length === 1 ? assumptions[0].id : '');

/** The choices behind "Add comment, file, link or sketch": first the kind, then the piece itself. Nothing asks for an id. */
function EvidenceForm({ idea, assumptions, ticketProject, onAdd, onClose }: Props & { onClose: () => void }) {
  // the place stays while the form is open, also when someone else adds an assumption
  const [place] = useState(() => onlyOne(assumptions));
  const key = (what: 'kind' | 'text' | 'title') => draftKey(idea.id, what, place);
  const [kind, setKind, clearKind] = useDraft(key('kind'), 'comment');
  const [chosen, setChosen] = useState<string[]>(assumptions.length === 1 ? [assumptions[0].id] : []);
  const [text, setText, clearText] = useDraft(key('text'));
  const [title, setTitle, clearTitle] = useDraft(key('title'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const gone = useRef(false);
  const root = useRef<HTMLFieldSetElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    root.current?.querySelector<HTMLElement>('input, button')?.focus();
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  /** Closes, and forgets what was written unless it was changed since it was sent. */
  function done() {
    clearText(text);
    clearTitle(title);
    clearKind(kind);
    onClose();
  }
  /** Closes without adding; asks first when that throws a written text away. */
  function leave() {
    if (busy) return;
    if ((text.trim() || title.trim()) && !window.confirm('Discard what you wrote? It is not added yet.')) return;
    done();
  }
  function fail(e: unknown) {
    // the row may have been closed while it was being saved
    if (gone.current) toast.error('Could not add the evidence', extractError(e));
    setError(extractError(e));
    setBusy(false);
  }

  async function add(piece: NewEvidence) {
    if (busy) return;
    setError(null);
    const its = (id: string) => assumptions.find((a) => a.id === id)?.evidence ?? [];
    if (chosen.every((id) => its(id).some((e) => evidenceKey(e) === evidenceKey(piece)))) {
      setBusy(false);
      return setError('It is evidence for this already.');
    }
    setBusy(true);
    try {
      await onAdd({ assumptionIds: chosen, ...piece });
      const words = text.trim();
      // a title written for a link with no address yet is not thrown away either
      const titled = !words && !!title.trim() && piece.kind !== 'link';
      const sent = (piece.kind === 'note' && piece.ref === words) || piece.ref === webAddress(words);
      if (!titled && (!words || sent)) return done();
      // something else was added: what is written here is not, so it stays in view
      setBusy(false);
      setKind(titled || webAddress(words) ? 'link' : 'note');
      // and the keyboard goes back to it
      requestAnimationFrame(() =>
        root.current?.querySelector<HTMLElement>('.is-ev-line textarea, .is-ev-line input:not([type="file"])')?.focus(),
      );
    } catch (e) {
      fail(e);
    }
  }

  async function upload(f: File) {
    setError(null);
    setBusy(true);
    try {
      const up = await uploadAnyFile(f);
      await add({ kind: 'file', ref: up.url ?? up.markdown, title: f.name });
    } catch (e) {
      fail(e);
    }
  }

  function addLink() {
    const address = webAddress(text);
    if (address) void add({ kind: 'link', ref: address, title: title.trim() });
    else setError('Write a web address, for example https://example.com/page.');
  }

  const sketch = useSketchStarter({
    ownerKind: 'idea',
    ownerId: idea.id,
    projectId: idea.projectId ?? undefined,
    ownerLabel: idea.title,
    onInsert: (md) => void add({ kind: 'sketch', ref: md, title: SKETCH_LINE.exec(md)?.[1] ?? '' }),
  });
  const diagram = useDiagramStarter({
    projectId: idea.projectId ?? undefined,
    saveTo: `idea “${idea.title}”`,
    itemKind: 'idea',
    itemId: idea.id,
    onInsert: (md) => void add({ kind: 'diagram', ref: md, title: /^\[([^\]]*)\]/.exec(md)?.[1] ?? '' }),
  });

  const only = assumptions.length === 1 ? (assumptions[0].evidence ?? []) : [];
  const has = (ref: string) => only.some((e) => e.ref === ref);
  const none = chosen.length === 0;
  const noteLength = [...text.trim()].length;
  const off = busy || none;
  const fromPage = pageEvidence(idea.body ?? '').filter((d) => FROM_PAGE[kind as Kind]?.includes(d.kind));

  return (
    <div
      className="is-contents"
      role="none"
      onKeyDown={(e) => {
        // the Escape that cancels a Vietnamese or Japanese word is not for the form
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.stopPropagation();
        leave();
      }}
    >
      <fieldset ref={root} className="is-group is-ev-form" data-testid="evidence-form" aria-label="Add evidence">
        {assumptions.length > 1 && (
          <div className="is-ev-supports-choice">
            <span className="is-label">Supports</span>
            {assumptions.map((a) => (
              <label key={a.id} className="is-check">
                <input
                  className="is-checkbox"
                  type="checkbox"
                  checked={chosen.includes(a.id)}
                  onChange={(e) => setChosen(e.target.checked ? [...chosen, a.id] : chosen.filter((x) => x !== a.id))}
                />
                <span>{a.text}</span>
              </label>
            ))}
          </div>
        )}
        <fieldset className="is-group is-ev-kinds" aria-label="Kind of evidence">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className="is-ev-kind"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setError(null);
              }}
            >
              <IdeaIcon name={EVIDENCE_TYPES[k].icon} size={12} />
              {EVIDENCE_TYPES[k].name}
            </button>
          ))}
          <span className="is-grow" />
          <button
            type="button"
            className="is-icon-btn"
            aria-label="Close without adding"
            disabled={busy}
            onClick={leave}
          >
            <IdeaIcon name="close" size={13} />
          </button>
        </fieldset>

        {none && <div className="is-muted">Choose which assumption it supports first.</div>}

        {kind === 'comment' && (
          <CommentPicker
            idea={idea}
            ticketProject={ticketProject}
            disabled={off}
            has={has}
            onPick={(c) => void add(commentEvidence(c))}
          />
        )}
        {fromPage.length > 0 && (
          <PickList label="On the page">
            {fromPage.map((d) => {
              const piece = asEvidence(d);
              // the drawing counts as attached however its line was written
              const used = only.some((e) =>
                d.kind === 'picture' || d.kind === 'link' ? e.ref === d.ref : e.ref.includes(d.ref),
              );
              return (
                <PickRow key={d.ref} disabled={off || used} note={used ? 'Added' : ''} onPick={() => void add(piece)}>
                  {d.title}
                </PickRow>
              );
            })}
          </PickList>
        )}
        {kind === 'file' && (
          <div className="is-ev-line">
            <input
              ref={file}
              type="file"
              hidden
              data-testid="evidence-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void upload(f);
              }}
            />
            <button type="button" className="is-btn is-btn-sm" disabled={off} onClick={() => file.current?.click()}>
              <IdeaIcon name="attach" size={13} />
              {busy ? 'Uploading…' : 'Choose a file'}
            </button>
          </div>
        )}
        {kind === 'link' && (
          <form
            className="is-ev-line"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!off && text.trim()) addLink();
            }}
          >
            <input
              className="is-input"
              type="url"
              value={text}
              aria-label="Web address"
              placeholder="https://…"
              readOnly={busy}
              onChange={(e) => setText(e.target.value)}
            />
            <input
              className="is-input"
              value={title}
              aria-label="Title"
              placeholder="Title (optional)"
              readOnly={busy}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button type="submit" className="is-btn is-btn-sm" disabled={off || !text.trim()}>
              Add
            </button>
          </form>
        )}
        {kind === 'sketch' && (
          <div className="is-ev-line">
            {sketch.available ? (
              <button type="button" className="is-btn is-btn-sm" disabled={off} onClick={() => void sketch.start()}>
                <IdeaIcon name="brush" size={13} />
                Draw a sketch
              </button>
            ) : (
              <span className="is-muted">Sketches cannot be drawn here.</span>
            )}
          </div>
        )}
        {kind === 'diagram' && (
          <div className="is-ev-line">
            {diagram.available ? (
              <button type="button" className="is-btn is-btn-sm" disabled={off} onClick={diagram.startNew}>
                <IdeaIcon name="shapes" size={13} />
                Draw a diagram
              </button>
            ) : (
              <span className="is-muted">Choose a project for the idea to draw a diagram.</span>
            )}
          </div>
        )}
        {kind === 'ticket' && (
          <TicketPicker
            projectId={idea.projectId}
            ticketProject={ticketProject}
            disabled={off}
            taken={(id) => (has(id) ? 'Added' : '')}
            onPick={(t) => void add({ kind: 'ticket', ref: t.id, title: `${t.id} ${t.title}`.trim() })}
          />
        )}
        {kind === 'note' && (
          <div className="is-ev-line">
            <textarea
              className="is-textarea"
              rows={2}
              value={text}
              aria-label="Note"
              placeholder="What you saw or heard"
              readOnly={busy}
              onChange={(e) => setText(e.target.value)}
            />
            <button
              type="button"
              className="is-btn is-btn-sm"
              disabled={off || !text.trim() || noteLength > MAX_NOTE}
              onClick={() => void add({ kind: 'note', ref: text.trim(), title: '' })}
            >
              Add
            </button>
            {noteLength > MAX_NOTE && (
              <div className="is-ev-error" role="alert">
                {noteLength} of {MAX_NOTE} characters. Shorten it to add it, or attach it as a file.
              </div>
            )}
          </div>
        )}
        {error && (
          <div className="is-ev-error" role="alert">
            {error}
          </div>
        )}
      </fieldset>
    </div>
  );
}

/** A labelled list of things to pick. */
function PickList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="is-group is-choose" aria-label={label}>
      <span className="is-choose-label">{label}</span>
      {children}
    </fieldset>
  );
}

/** One thing to pick, with an optional word at its right ("Added"). */
function PickRow({
  children,
  note,
  disabled,
  onPick,
}: {
  children: ReactNode;
  note?: string;
  disabled: boolean;
  onPick: () => void;
}) {
  return (
    <button type="button" className="is-choose-row" disabled={disabled} onClick={onPick}>
      <span className="is-choose-text">{children}</span>
      {note && <span className="is-muted">{note}</span>}
    </button>
  );
}

interface CommentProps {
  disabled: boolean;
  has: (ref: string) => boolean;
  onPick: (c: CommentPiece) => void;
}

/** The comments that can be evidence: those of the idea, then those of the tickets linked to it. */
function CommentPicker({
  idea,
  ticketProject,
  ...pick
}: CommentProps & { idea: Idea; ticketProject: (key: string) => string | undefined }) {
  const list = useIdeaComments(idea.id);
  const tickets = useLinkedTickets(idea, ticketProject);
  const own = (list.data ?? []).map((c) => ({ id: c.id, body: c.body, author: personFor(c.author, []).name }));
  return (
    <div className="is-choose-scroll">
      {own.length > 0 ? (
        <CommentRows label="On this idea" comments={own} {...pick} />
      ) : (
        !list.isLoading && <div className="is-muted">No comments on this idea yet. Write one on its Comments tab.</div>
      )}
      {tickets.map((id) => (
        <TicketComments key={id} ticketId={id} {...pick} />
      ))}
    </div>
  );
}

/** The comments of one ticket, newest first; nothing is drawn for a ticket without any. */
function TicketComments({ ticketId, ...pick }: CommentProps & { ticketId: string }) {
  const ticket = useTicket(ticketId).data;
  const members = useMembers(ticket?.comments?.length ? ticket.projectId : '').data ?? [];
  if (!ticket?.comments?.length) return null;
  const comments = [...ticket.comments]
    .reverse()
    .map((c) => ({ id: c.id, body: c.text, author: personFor(c.author, members).name, ticketId }));
  return <CommentRows label={`In ${ticketId}`} comments={comments} {...pick} />;
}

function CommentRows({
  label,
  comments,
  disabled,
  has,
  onPick,
}: CommentProps & { label: string; comments: CommentPiece[] }) {
  return (
    <PickList label={label}>
      {comments.map((c) => {
        const used = has(commentEvidence(c).ref);
        return (
          <PickRow key={c.id} disabled={disabled || used} note={used ? 'Added' : ''} onPick={() => onPick(c)}>
            “{plainWords(c.body) || 'Comment'}” <span className="is-muted">· {c.author}</span>
          </PickRow>
        );
      })}
    </PickList>
  );
}
