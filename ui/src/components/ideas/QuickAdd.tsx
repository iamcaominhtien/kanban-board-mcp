import { useEffect, useRef, useState } from 'react';
import { client } from '../../api/client';
import { deleteCanvas } from '../../api/canvases';
import { extractError } from '../../api/extractError';
import {
  useAddComment,
  useCreateIdea,
  useMoveIdea,
  useBestMatches,
  useTagSuggestions,
  useVote,
  ideaRuleError,
} from '../../api/ideas';
import { sketchPngUrl } from '../../api/sketches';
import { uploadAnyFile } from '../../api/tickets';
import type { SimilarItem } from '../../types/idea';
import { useCanvasStarter } from '../canvas/useCanvasStarter';
import { useDiagramStarter } from '../diagrams/useDiagramStarter';
import { ModalShell, Spacer } from '../docs/docsShared';
import { useSketch } from '../sketch/SketchContext';
import { useSketchStarter } from '../sketch/useSketchStarter';
import { useToast } from '../Toast';
import type { CapturePrefill } from './captureContext';
import { focusOnMount } from './focusOnMount';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';
import { useProjectRights } from './ideaRights';
import { Kbd, archivedLine, demandLine, sourceLine } from './ideaShared';
import { placeUrl } from './ideaSource';
import { ProjectPill, TagInput } from './TriageDialogs';

/** Score from which an idea is called a likely duplicate, and from which a ticket or Doc is called related. */
const LIKELY = 0.4;
const RELATED = 0.3;
/** The server takes no larger file. */
const MAX_PICTURE_MB = 100;
const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

type Drawing = 'sketch' | 'canvas' | 'diagram';

/** Something that comes with the idea. A picture is only stored when the idea is added. */
type Attachment =
  | { kind: 'picture'; key: string; file: File; preview: string; stored?: string }
  | { kind: Drawing; key: string; markdown: string; title: string; version?: number }
  | { kind: 'link'; key: string; url: string };

const DRAWING_LINE = /^!?\[([^\]\n]*)\]\((sketch|canvas|diagram):([a-z]{2}_[0-9a-f]{8})/;
const NAMES: Record<Drawing, string> = { sketch: 'Sketch', canvas: 'Canvas', diagram: 'Diagram' };

/** A label that cannot end the Markdown link it is in. */
const label = (text: string) => text.replace(/[[\]\n\\]+/g, ' ').trim();

/** A key for something attached. `crypto.randomUUID` is missing on a plain http address. */
let keys = 0;
const newKey = () => {
  keys += 1;
  return `new-${keys}`;
};

/** "example.com" and "https://example.com" as an address, or null when it is none. */
export function linkAddress(text: string): string | null {
  const raw = text.trim();
  if (!raw || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return null;
    return url.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
  } catch {
    return null;
  }
}

async function deleteDrawing(a: { kind: Drawing; key: string }): Promise<unknown> {
  if (a.kind === 'canvas') return deleteCanvas(a.key);
  return client.delete(`/${a.kind === 'sketch' ? 'sketches' : 'diagrams'}/${a.key}`);
}

/**
 * Quick add: one line is enough. A picture, a drawing or a link can come along; it is kept on the new idea's page and
 * listed as its evidence. Nothing is stored before "Add to Inbox", and drawings are deleted when the idea is not added.
 * @param props.prefill - What it starts with ("Make idea" on a highlighted text).
 * @param props.defaultProjectId - The project you are in.
 */
export function QuickAdd({
  prefill,
  defaultProjectId,
  onClose,
  onOpenIdea,
}: {
  prefill: CapturePrefill;
  defaultProjectId: string | null;
  onClose: () => void;
  onOpenIdea: (id: string) => void;
}) {
  const toast = useToast();
  const create = useCreateIdea();
  const vote = useVote();
  const comment = useAddComment();
  const move = useMoveIdea();
  const { openSketch } = useSketch();
  const [title, setTitle] = useState(prefill.title ?? '');
  const [details, setDetails] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(
    prefill.projectId === undefined ? defaultProjectId : prefill.projectId,
  );
  const [tags, setTags] = useState<string[]>([]);
  const [items, setItems] = useState<Attachment[]>([]);
  const [pictureOpen, setPictureOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // a match that was restored but could not take the text yet: "Restore it instead" then only adds the text
  const restored = useRef<string | null>(null);
  // the server may have saved the text although no answer came: its drawings are then not ours to delete
  const maybeSaved = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const quote = prefill.description ?? '';
  const text = `${title} ${quote} ${details}`;
  const ref = prefill.sourceRef;
  const best = useBestMatches(text, { projectId, source: ref?.id });
  const over = (found: SimilarItem | undefined, score: number) => (found && found.score >= score ? found : undefined);
  const tagHints = useTagSuggestions(text).data ?? [];
  const match = over(best.idea, LIKELY);
  const ticket = over(best.ticket, RELATED);
  const doc = over(best.doc, RELATED);
  const rights = useProjectRights(projectId);
  const matchRights = useProjectRights(match?.projectId ?? null);
  const visual = items.some((i) => i.kind !== 'link');
  const layout = pictureOpen || visual;

  useEffect(() => titleRef.current?.focus(), []);
  useEffect(() => () => itemsRef.current.forEach((i) => i.kind === 'picture' && URL.revokeObjectURL(i.preview)), []);

  // paste works wherever the focus is in the dialog, or nowhere; an editor drawn over it takes its own
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy || document.querySelector('[data-sketch-layer], [data-canvas-layer], [data-diagram-layer]')) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      addPictures(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  const addDrawing = (markdown: string) => {
    const m = DRAWING_LINE.exec(markdown);
    if (!m) return;
    const drawing: Attachment = { kind: m[2] as Drawing, key: m[3], markdown, title: m[1] || NAMES[m[2] as Drawing] };
    setItems((list) => [...list.filter((i) => i.key !== drawing.key), drawing]);
    backToTitle();
  };
  const owner = { projectId: projectId ?? undefined, ownerLabel: title.trim() || 'a new idea', onInsert: addDrawing };
  // the server gives these to the idea once it exists
  const sketch = useSketchStarter({ ownerKind: 'idea', ownerId: 'new-idea', ...owner });
  const canvas = useCanvasStarter({ ownerKind: 'idea', ownerId: 'new-idea', ...owner });
  const diagram = useDiagramStarter({
    projectId: projectId ?? undefined,
    saveTo: title.trim() || 'a new idea',
    onInsert: addDrawing,
  });

  function addPictures(files: File[]) {
    setError(null);
    for (const file of files) {
      if (!PICTURES.includes(file.type)) setError(`${file.name} is not a PNG, JPEG, WebP or GIF picture.`);
      else if (file.size > MAX_PICTURE_MB * 1024 * 1024)
        setError(`${file.name} is larger than ${MAX_PICTURE_MB} MB. Use a smaller picture.`);
      else setItems((list) => [...list, { kind: 'picture', key: newKey(), file, preview: URL.createObjectURL(file) }]);
    }
    titleRef.current?.focus();
  }

  /** Goes on in the title once the editor that was drawn over the dialog has closed. */
  function backToTitle() {
    window.setTimeout(() => titleRef.current?.focus(), 50);
  }

  async function drawOn(p: Extract<Attachment, { kind: 'picture' }>) {
    const r = await openSketch({
      ownerKind: 'idea',
      ownerId: 'new-idea',
      projectId: projectId ?? undefined,
      ownerLabel: owner.ownerLabel,
      baseImageUrl: p.preview,
      title: label(p.file.name.replace(/\.[a-z0-9]+$/i, '')) || 'Picture',
    });
    if (!r) return;
    // the sketch holds the picture under the marks, so it takes the picture's place
    const drawn: Attachment = { kind: 'sketch', key: r.id, markdown: r.markdown, title: r.title, version: r.version };
    setItems((list) => list.map((i) => (i.key === p.key ? drawn : i)));
    backToTitle();
    URL.revokeObjectURL(p.preview);
  }

  async function redraw(s: { key: string; title: string }) {
    const r = await openSketch({
      ownerKind: 'idea',
      ownerId: 'new-idea',
      projectId: projectId ?? undefined,
      sketchId: s.key,
    });
    if (!r) return;
    backToTitle();
    setItems((list) =>
      list.map((i) =>
        i.key === s.key ? { kind: 'sketch', key: r.id, markdown: r.markdown, title: r.title, version: r.version } : i,
      ),
    );
  }

  function remove(a: Attachment) {
    if (a.kind === 'picture') URL.revokeObjectURL(a.preview);
    else if (a.kind !== 'link' && !maybeSaved.current) void deleteDrawing(a).catch(() => undefined);
    setItems((list) => list.filter((i) => i.key !== a.key));
  }

  function addLink(): Attachment | null {
    const url = linkAddress(link ?? '');
    if (!url) {
      setError('That is not a web address. It should look like https://example.com.');
      return null;
    }
    setError(null);
    const added: Attachment = { kind: 'link', key: newKey(), url };
    setItems((list) => [...list, added]);
    setLink(null);
    titleRef.current?.focus();
    return added;
  }

  /** Stores the pictures and says everything that comes along as Markdown. A stored picture is not stored twice. */
  async function attached(list: Attachment[]): Promise<string[]> {
    const lines: string[] = [];
    for (const a of list) {
      if (a.kind === 'link') lines.push(`[${label(a.url)}](${a.url})`);
      else if (a.kind !== 'picture') lines.push(a.markdown);
      else {
        if (!a.stored) {
          try {
            const up = await uploadAnyFile(a.file);
            a.stored = `![${label(a.file.name) || 'Picture'}](${up.url})`;
          } catch (e) {
            throw new Error(`The picture could not be saved, so nothing was added. ${extractError(e)}`);
          }
        }
        lines.push(a.stored);
      }
    }
    return lines;
  }

  // a ref as well as `busy`: two clicks can both come before the dialog is drawn again
  const saving = useRef(false);
  /** Runs one way of saving; what is in the dialog stays there when it fails. */
  async function save(run: (list: Attachment[]) => Promise<void>) {
    if (busy || saving.current) return;
    let list = items;
    if (link?.trim()) {
      const added = addLink();
      if (!added) return;
      list = [...items, added];
    }
    setError(null);
    setBusy(true);
    saving.current = true;
    try {
      await run(list);
      onClose();
    } catch (e) {
      saving.current = false;
      setError(
        e instanceof Error && !('response' in e) && !('isAxiosError' in e)
          ? e.message
          : (ideaRuleError(e).message ?? extractError(e)),
      );
      setBusy(false);
    }
  }

  /** What a failed save means: "refused" by the server, "failed" there, or "unknown" (no answer came). */
  const outcome = (e: unknown): 'refused' | 'failed' | 'unknown' => {
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status && status < 500) return 'refused';
    maybeSaved.current = true;
    return status ? 'failed' : 'unknown';
  };

  const add = () =>
    title.trim() &&
    save(async (list) => {
      const description = [quote, details.trim(), ...(await attached(list))].filter(Boolean).join('\n\n');
      const withPicture = list.some((i) => i.kind !== 'link');
      const idea = await create
        .mutateAsync({
          title: title.trim(),
          description,
          projectId,
          tags,
          source: prefill.source ?? (withPicture ? 'picture' : 'manual'),
          sourceRef: ref,
          quick: true,
        })
        .catch((e: unknown) => {
          const how = outcome(e);
          if (how === 'refused') throw e;
          const why = extractError(e);
          if (how === 'failed')
            throw new Error(`The idea was not added. Everything is still here: try again. (${why})`);
          // a timeout already says it may have been done: it is not said twice
          if (why.includes('may or may not')) throw new Error(`${why} Look in the Inbox; everything is still here.`);
          throw new Error(
            `No answer came, so the idea may or may not have been added. Look in the Inbox before you try again. (${why})`,
          );
        });
      toast.success(`Added ${idea.id} to the Inbox`, title.trim(), 6000, {
        label: 'Open',
        onClick: () => onOpenIdea(idea.id),
      });
    });

  /** The place the text came from, as the last line of a comment. */
  const cameFrom = () => {
    if (!prefill.source || !ref) return '';
    const said = sourceLine({ source: prefill.source, sourceRef: ref, createdBy: null }) ?? '';
    const name = ref.label ?? ref.id;
    const url = ref.url;
    const linked = name && url ? said.replace(name, () => `[${label(name)}](${url})`) : said;
    return `Source: ${linked}`;
  };

  const addToMatch = (m: SimilarItem) =>
    save(async (list) => {
      const body = [title.trim(), quote, details.trim(), ...(await attached(list)), cameFrom()];
      if (m.stage === 'archived' && restored.current !== m.id) {
        await move.mutateAsync({ id: m.id, to: 'exploring', via: 'Quick add' });
        restored.current = m.id;
      }
      await comment.mutateAsync({ id: m.id, body: body.filter(Boolean).join('\n\n') }).catch((e: unknown) => {
        if (outcome(e) === 'unknown') {
          const back = restored.current === m.id ? `${m.id} is back in Exploring. ` : '';
          throw new Error(
            `${back}No answer came, so your text may or may not be on ${m.id}. Look there before you try again. (${extractError(e)})`,
          );
        }
        if (restored.current !== m.id) throw e;
        throw new Error(`${m.id} is back in Exploring, but your text was not added to it yet. ${extractError(e)}`);
      });
      const open = { label: 'Open', onClick: () => onOpenIdea(m.id) };
      // the text is in: a vote that fails must not ask for it a second time
      const voted = await vote.mutateAsync({ id: m.id }).then(
        () => true,
        () => false,
      );
      const done = m.stage === 'archived' ? `Restored ${m.id} to Exploring` : `Added to ${m.id}`;
      const plus = voted ? 'Your text is a comment there and you count as +1.' : 'Your text is a comment there.';
      toast.success(done, plus, 6000, open);
    });

  function stay() {
    setLeaving(false);
    titleRef.current?.focus();
  }

  function discard() {
    if (!maybeSaved.current)
      items.forEach((i) => i.kind !== 'picture' && i.kind !== 'link' && void deleteDrawing(i).catch(() => undefined));
    onClose();
  }

  // Esc or a click outside is easily a slip: nothing typed or attached is thrown away without asking
  const dismiss = () => {
    if (busy) return;
    if (leaving) stay();
    else if (written) setLeaving(true);
    else onClose();
  };

  const written =
    items.length > 0 || !!details.trim() || !!link?.trim() || title.trim() !== (prefill.title ?? '').trim();
  const heading = layout ? 'New idea from a picture' : 'Quick idea';
  const field = (
    <input
      ref={titleRef}
      className="is-input is-qa-title"
      placeholder={layout ? 'Say what is wrong or what to try…' : 'What if…'}
      value={title}
      aria-label="Idea title"
      onChange={(e) => setTitle(e.target.value)}
      onKeyDown={(e) => {
        // not the Enter that picks a word in an input method (Vietnamese, Japanese)
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          void add();
        }
      }}
    />
  );

  return (
    <ModalShell
      width={420}
      ariaLabel="Quick idea"
      title={heading}
      plain
      trapFocus
      onClose={dismiss}
      zIndex={1300}
      testId="quick-add"
      footer={
        leaving ? (
          <div className="is-qa-leave" role="alert">
            <span>Leave without adding this idea? What you wrote and attached is not kept.</span>
            <Spacer />
            <button type="button" className="is-btn" ref={focusOnMount} onClick={stay}>
              Keep writing
            </button>
            <button type="button" className="is-btn" onClick={discard}>
              Leave
            </button>
          </div>
        ) : (
          <>
            <span className="is-muted is-qa-enter">
              <Kbd>Enter</Kbd> adds
            </span>
            <Spacer />
            <button type="button" className="is-btn" onClick={discard} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="is-btn is-btn-primary"
              onClick={add}
              disabled={!title.trim() || busy}
              aria-busy={busy}
            >
              {busy ? 'Adding…' : 'Add to Inbox'}
            </button>
          </>
        )
      }
    >
      <div
        className="is-root is-dlg-body is-qa"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) addPictures(Array.from(e.dataTransfer.files));
        }}
      >
        {items
          .filter((i) => i.kind !== 'link')
          .map((i) => (
            <Preview
              key={i.key}
              item={i}
              canDraw={rights.write && sketch.available}
              onDraw={() => void (i.kind === 'picture' ? drawOn(i) : i.kind === 'sketch' && redraw(i))}
              onRemove={() => remove(i)}
            />
          ))}
        {layout && !visual && (
          <button type="button" className="is-qa-drop" onClick={() => fileRef.current?.click()}>
            <IdeaIcon name="image" size={18} />
            Paste a screenshot, or choose a picture
          </button>
        )}
        {field}
        {layout && (
          <div className="is-muted is-qa-hint">
            The picture is kept as evidence on the new idea. Paste with <Kbd>Ctrl</Kbd>
            <Kbd>V</Kbd> inside Quick add.
          </div>
        )}
        {quote && ref?.quote && (
          <div className="is-quote" title="The idea keeps a link back to this text">
            “{ref.quote.slice(0, 220)}
            {ref.quote.length > 220 ? '…' : ''}”
            <div className="is-muted">
              {prefill.source && sourceLine({ source: prefill.source, sourceRef: ref, createdBy: null })}
            </div>
          </div>
        )}
        {detailsOpen && (
          <textarea
            className="is-textarea"
            rows={4}
            value={details}
            ref={focusOnMount}
            aria-label="Details"
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Markdown. Paste a screenshot with Ctrl+V."
          />
        )}
        {items.map(
          (i) =>
            i.kind === 'link' && (
              <div key={i.key} className="is-qa-link">
                <IdeaIcon name="link" size={13} />
                <span title={i.url}>{i.url}</span>
                <button type="button" className="is-x" aria-label={`Remove ${i.url}`} onClick={() => remove(i)}>
                  <IdeaIcon name="close" size={12} />
                </button>
              </div>
            ),
        )}
        {link !== null && (
          <div className="is-qa-row">
            <input
              className="is-input is-grow"
              value={link}
              ref={focusOnMount}
              aria-label="Link address"
              placeholder="https://…"
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addLink();
              }}
            />
            <button type="button" className="is-btn" onClick={addLink}>
              Add link
            </button>
          </div>
        )}
        <div className="is-qa-row">
          <span className="is-muted">Project</span>
          <ProjectPill value={projectId} onChange={setProjectId} />
        </div>
        <div className="is-qa-row">
          <div className="is-grow">
            <TagInput tags={tags} onChange={setTags} suggestions={tagHints} bare />
          </div>
          <button
            type="button"
            className="is-icon-btn"
            title="Paste a picture"
            aria-label="Paste a picture"
            aria-pressed={layout}
            onClick={() => (visual ? fileRef.current?.click() : setPictureOpen(!pictureOpen))}
          >
            <IdeaIcon name="image" size={16} />
          </button>
          {rights.write && sketch.available && (
            <button
              type="button"
              className="is-icon-btn"
              title="Start a sketch"
              aria-label="Start a sketch"
              data-testid="quick-add-sketch"
              onClick={() => void sketch.start()}
            >
              <IdeaIcon name="brush" size={16} />
            </button>
          )}
        </div>
        {layout && (
          <fieldset className="is-group is-qa-chips" aria-label="Add to the idea">
            <Chip icon="image" text="Picture" onClick={() => fileRef.current?.click()} />
            {rights.write && sketch.available && (
              <Chip icon="brush" text="Sketch" onClick={() => void sketch.start()} />
            )}
            {rights.write && diagram.available && (
              <Chip icon="shapes" text="Diagram" onClick={() => diagram.startNew()} />
            )}
            <Chip icon="link" text="Link" onClick={() => setLink((l) => l ?? '')} />
            {rights.write && canvas.available && (
              <Chip icon="frame" text="Canvas" testId="quick-add-canvas" onClick={() => void canvas.start()} />
            )}
            {!detailsOpen && <Chip icon="page" text="Details" onClick={() => setDetailsOpen(true)} />}
          </fieldset>
        )}
        <input
          ref={fileRef}
          type="file"
          accept={PICTURES.join(',')}
          multiple
          hidden
          data-testid="quick-add-file"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) addPictures(files);
          }}
        />
        {match && (
          <Match match={match} canRestore={matchRights.write} busy={busy} onAdd={() => void addToMatch(match)} />
        )}
        {(ticket || doc) && (
          <div className="is-muted is-qa-related">
            {ticket && (
              <div>
                Related ticket:{' '}
                <a
                  href={placeUrl({ source: 'ticket', id: ticket.id, projectId: ticket.projectId ?? undefined })}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="is-mono">{ticket.id}</span> {ticket.title}
                </a>
              </div>
            )}
            {doc && (
              <div>
                Related Doc:{' '}
                <a
                  href={placeUrl({ source: 'doc', id: doc.id, projectId: doc.projectId ?? undefined })}
                  target="_blank"
                  rel="noreferrer"
                >
                  {doc.title}
                </a>
              </div>
            )}
          </div>
        )}
        {error && (
          <div className="is-qa-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

/** "Looks like …": the idea that is probably the same, with a way to add to it, or to bring it back. */
function Match({
  match,
  canRestore,
  busy,
  onAdd,
}: {
  match: SimilarItem;
  canRestore: boolean;
  busy: boolean;
  onAdd: () => void;
}) {
  const archived = match.stage === 'archived';
  const facts = match.assumptionsTotal || match.votes ? demandLine(match) : '';
  return (
    <output className="is-block is-similar">
      <IdeaIcon name="merge" size={15} />
      <div>
        Looks like <b>“{match.title}”</b> ({Math.round(match.score * 100)}% similar).{' '}
        {archived && <span data-testid="match-archived">{archivedLine(match)} </span>}
        {(!archived || canRestore) && (
          <button type="button" className="is-link" disabled={busy} onClick={onAdd}>
            {archived ? 'Restore it instead' : 'Add to it instead'}
          </button>
        )}
        {!archived && facts && <div className="is-similar-facts">{facts}</div>}
      </div>
    </output>
  );
}

function Chip({
  icon,
  text,
  testId,
  onClick,
}: {
  icon: IdeaIconName;
  text: string;
  testId?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="is-qa-chip" data-testid={testId} onClick={onClick}>
      <IdeaIcon name={icon} size={13} />
      {text}
    </button>
  );
}

/** `url` with what cannot stand in an address written as codes; the brackets of an IPv6 host stay. */
export const asAddress = (url: string) => encodeURI(url).replace(/%5B/g, '[').replace(/%5D/g, ']');

/** A picture or drawing that will come with the idea. */
function Preview({
  item,
  canDraw,
  onDraw,
  onRemove,
}: {
  item: Exclude<Attachment, { kind: 'link' }>;
  canDraw: boolean;
  onDraw: () => void;
  onRemove: () => void;
}) {
  const name = item.kind === 'picture' ? item.file.name : item.title;
  let src: string | null = null;
  if (item.kind === 'picture') src = item.preview;
  else if (item.kind === 'sketch') src = sketchPngUrl(item.key, item.version);
  return (
    <figure className="is-qa-preview" data-testid="quick-add-preview">
      {src ? (
        <img src={asAddress(src)} alt={name} />
      ) : (
        <span className="is-qa-drawn">
          <IdeaIcon name={item.kind === 'canvas' ? 'frame' : 'shapes'} size={18} />
          {NAMES[item.kind as Drawing]}: {name}
        </span>
      )}
      <span className="is-qa-over">
        {canDraw && (item.kind === 'picture' || item.kind === 'sketch') && (
          <button type="button" onClick={onDraw}>
            <IdeaIcon name="brush" size={11} strokeWidth={2} />
            Draw on it
          </button>
        )}
        <button type="button" aria-label={`Remove ${name}`} title="Remove" onClick={onRemove}>
          <IdeaIcon name="close" size={11} strokeWidth={2} />
        </button>
      </span>
    </figure>
  );
}
