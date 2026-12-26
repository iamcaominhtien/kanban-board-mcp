import { useEffect, useRef, useState, type ReactNode } from 'react';
import { extractError } from '../../api/extractError';
import {
  ideaRuleError,
  useAddLogEntry,
  useDeleteLogEntry,
  useEditLogEntry,
  useIdeaLog,
  useLogAsEvidence,
} from '../../api/ideas';
import { useMembers } from '../../api/members';
import { uploadAnyFile, uploadUrl } from '../../api/tickets';
import type { Idea, IdeaLogEntry, LogKind } from '../../types/idea';
import { LOG_KIND_LABELS } from '../../types/idea';
import { absoluteTime, actorName } from '../../utils/relativeTime';
import { MarkdownEditor } from '../MarkdownEditor';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { Avatar, plural } from '../docs/docsShared';
import { useToast } from '../Toast';
import { MenuSelect } from '../ui/MenuSelect';
import { LineIcon } from '../ui/LineIcon';
import { RowMenu } from './RowMenu';
import { Skeleton, StateCard, VIEWER_WRITE_NOTE, storyTime } from './ideaShared';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';
import { attachmentLink, plainText } from './logText';
import { useMayChangeWords } from './ideaRights';
import { draftKeys, readDraft, useDraft } from './useDraft';

const LOG_KINDS: LogKind[] = ['research', 'interview', 'experiment', 'finding', 'decision', 'note'];

/** Each kind's icon and colours, as the design draws the composer chips, the timeline dots and the entry chips. */
const LOG_STYLE: Record<LogKind, { icon: IdeaIconName; dot: string; ink: string }> = {
  research: { icon: 'search', dot: '#2F6FB0', ink: '#244E78' },
  interview: { icon: 'comment', dot: '#7C5CD6', ink: '#5B3AA6' },
  experiment: { icon: 'flask', dot: '#E8861A', ink: '#8A4B08' },
  finding: { icon: 'target', dot: '#2E6F40', ink: '#1F5A31' },
  decision: { icon: 'flag', dot: '#B8860B', ink: '#7A5A06' },
  note: { icon: 'edit', dot: '#9AA8A0', ink: '#5B6B60' },
};

/** A log kind as a coloured chip with its icon. */
function KindChip({ kind }: { kind: LogKind }) {
  const st = LOG_STYLE[kind] ?? LOG_STYLE.note;
  return (
    <span className="is-kind-chip" style={{ background: `${st.dot}1F`, color: st.ink }}>
      <IdeaIcon name={st.icon} size={12} strokeWidth={2} />
      {LOG_KIND_LABELS[kind]}
    </span>
  );
}

/** The kind buttons of the composer and of an entry being edited. */
function KindChoices({ kind, onChange }: { kind: LogKind; onChange: (kind: LogKind) => void }) {
  return (
    <fieldset className="is-group is-composer-kinds" aria-label="Kind of entry">
      {LOG_KINDS.map((k) => {
        const st = LOG_STYLE[k];
        return (
          <button
            key={k}
            type="button"
            className="is-kind-chip is-kind-choice"
            aria-pressed={kind === k}
            style={{ background: `${st.dot}1F`, color: st.ink, borderColor: kind === k ? st.dot : 'transparent' }}
            onClick={() => onChange(k)}
          >
            <IdeaIcon name={st.icon} size={12} strokeWidth={2} />
            {LOG_KIND_LABELS[k]}
          </button>
        );
      })}
    </fieldset>
  );
}

type Attached = { name: string; url: string };

/** The editor of a log entry: the ticket editor (Sketch, Diagram, Canvas, AI) with its toolbar under the text. */
function LogEditor({
  idea,
  projectId,
  value,
  onChange,
  onSubmit,
  label,
  startFocused,
  footer,
  actions,
}: {
  idea: Idea;
  /** The project drawings and AI belong to; an idea with none borrows one, as its page does. */
  projectId: string | undefined;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  label: string;
  startFocused: boolean;
  footer: React.ReactNode;
  /** The buttons that end the toolbar. */
  actions: React.ReactNode;
}) {
  const upload = async (file: File) => {
    const up = await uploadAnyFile(file);
    return { markdown: up.markdown ?? `[${up.name || file.name}](${up.url})`, url: up.url, name: up.name };
  };
  return (
    <div>
      <MarkdownEditor
        ariaLabel={label}
        value={value}
        onChange={onChange}
        onSubmit={onSubmit}
        startInEditMode
        focusOnMount={startFocused}
        disableClickOutside
        compact
        placeholderText="Write what you found, tried or decided… (markdown)"
        onUploadImage={upload}
        onUploadFile={upload}
        docsProjectId={projectId}
        diagramProjectId={projectId}
        diagramSaveTo={`${idea.id} research log`}
        diagramItem={{ kind: 'idea', id: idea.id }}
        ai={projectId ? { surface: 'idea', projectId, ideaId: idea.id } : undefined}
        composerFooter={footer}
        composerEnd={actions}
      />
    </div>
  );
}

/** An entry while it is being edited. */
interface EntryDraft extends EntryFields {
  /** The entry as it was when the editing began: only what differs from it was changed here. */
  base: EntryFields;
  /** Somebody else changed the same thing meanwhile and the person has been told. */
  clash?: boolean;
}

interface EntryFields {
  body: string;
  kind: LogKind;
  attachments: Attached[];
}

const FIELDS = ['body', 'kind', 'attachments'] as const;
const fieldsOf = (e: EntryFields): EntryFields => ({ body: e.body, kind: e.kind, attachments: e.attachments });
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether words were typed that only this window has: a reload or closing it would take them. */
function unsavedWords(): boolean {
  return draftKeys().some((key) => {
    // a comment, an assumption, or a note or link being attached as evidence
    if (/^(log|comment|assumption):/.test(key) || /^evidence:.*:(text|title)$/.test(key)) return true;
    // a kind or an assumption picked is no work to lose; a file waiting to be added is
    if (key.startsWith('log-meta:')) return (JSON.parse(readDraft(key)) as EntryFields).attachments.length > 0;
    if (!key.startsWith('log-edit:')) return false;
    const draft = JSON.parse(readDraft(key)) as EntryDraft;
    return FIELDS.some((f) => !same(draft[f], draft.base[f]));
  });
}

// for the life of the app: the draft outlives the tab it was written in
window.addEventListener('beforeunload', (event) => {
  // the desktop app asks its own question when the unload is held (desktop/main.js)
  if (!unsavedWords()) return;
  event.preventDefault();
});

const NO_META = JSON.stringify({ kind: 'note', assumptionId: '', attachments: [] });

/** The box a new entry is written in. What is in it is kept while the app is open, whatever tab is looked at. */
function Composer({ idea, projectId }: { idea: Idea; projectId: string | undefined }) {
  const add = useAddLogEntry();
  const [body, setBody, clearBody] = useDraft(`log:${idea.id}`);
  const [meta, setMeta, clearMeta] = useDraft(`log-meta:${idea.id}`, NO_META);
  const { kind, assumptionId, attachments } = JSON.parse(meta) as {
    kind: LogKind;
    assumptionId: string;
    attachments: Attached[];
  };
  const [error, setError] = useState<string | null>(null);
  // the editor keeps what it shows while it has the focus, so an emptied box is a new editor
  const [round, setRound] = useState(0);
  // from what is kept now, not from what was drawn: an upload may finish after another choice was made
  const set = (next: Partial<{ kind: LogKind; assumptionId: string; attachments: Attached[] }>) =>
    setMeta(JSON.stringify({ ...JSON.parse(readDraft(`log-meta:${idea.id}`) || NO_META), ...next }));

  /** Empties the box; with `sent`, only of what is still as it was sent, so words typed during a save stay. */
  const clear = (sent?: { body: string; meta: string }) => {
    clearBody(sent?.body);
    clearMeta(sent?.meta);
    setError(null);
    if (!readDraft(`log:${idea.id}`)) setRound((n) => n + 1);
  };

  // a ref, not the mutation's state: two clicks can both come before the page is drawn again
  const posting = useRef(false);
  async function submit() {
    if (!body.trim() || posting.current) return;
    posting.current = true;
    try {
      await add.mutateAsync({
        id: idea.id,
        kind,
        body,
        assumptionId: assumptionId || null,
        attachments: attachments.length ? attachments : undefined,
      });
      clear({ body, meta });
    } catch (e) {
      setError(ideaRuleError(e).message);
    } finally {
      posting.current = false;
    }
  }

  async function attach(file: File) {
    try {
      const up = await uploadAnyFile(file);
      // read again: the box may have changed while the file was on its way
      const now = JSON.parse(readDraft(`log-meta:${idea.id}`) || NO_META) as { attachments: Attached[] };
      set({ attachments: [...now.attachments, { name: up.name || file.name, url: up.url }] });
    } catch (e) {
      setError(extractError(e));
    }
  }

  return (
    <div className="is-log-form is-composer" data-testid="log-composer">
      <KindChoices kind={kind} onChange={(k) => set({ kind: k })} />
      <RemovableFiles files={attachments} onChange={(next) => set({ attachments: next })} />
      <LogEditor
        key={round}
        idea={idea}
        projectId={projectId}
        value={body}
        onChange={setBody}
        onSubmit={submit}
        label="Log entry"
        startFocused={false}
        footer={
          <>
            <AttachButton onPick={(f) => void attach(f)} testId="log-attach-input" />
            {idea.assumptions.length > 0 && (
              <MenuSelect
                value={assumptionId}
                options={[
                  // with nothing linked the button itself reads "Link to assumption"
                  ...(assumptionId ? [{ value: '', label: 'No assumption' }] : []),
                  ...idea.assumptions.map((a) => ({ value: a.id, label: a.text.slice(0, 80) })),
                ]}
                onChange={(id) => set({ assumptionId: id })}
                label="Link to assumption"
                variant="button"
                icon={<IdeaIcon name="target" size={13} />}
                placeholder="Link to assumption"
                testId="log-link-assumption"
                menuWidth={320}
                className="is-composer-link"
              />
            )}
          </>
        }
        actions={
          <>
            {error && (
              <span className="is-muted" role="alert">
                {error}
              </span>
            )}
            <button type="button" className="is-btn is-btn-sm" onClick={() => clear()} data-testid="log-cancel">
              Cancel
            </button>
            <button
              type="button"
              className="is-btn is-btn-sm is-btn-primary"
              onClick={submit}
              disabled={!body.trim() || add.isPending}
            >
              Add to log
            </button>
          </>
        }
      />
    </div>
  );
}

/** The files the box holds, each with a button that takes it off. */
function RemovableFiles({ files, onChange }: { files: Attached[]; onChange: (files: Attached[]) => void }) {
  if (!files.length) return null;
  return (
    <div className="is-entry-chips">
      {files.map((f) => (
        <span key={f.url} className="is-entry-chip">
          <IdeaIcon name="attach" size={12} />
          {f.name}
          <button
            type="button"
            className="is-x"
            aria-label={`Remove ${f.name}`}
            onClick={() => onChange(files.filter((y) => y.url !== f.url))}
          >
            <LineIcon name="close" size={11} />
          </button>
        </span>
      ))}
    </div>
  );
}

/** "Attach" in the editor's toolbar. */
function AttachButton({ onPick, testId }: { onPick: (file: File) => void; testId: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        data-testid={testId}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = '';
        }}
      />
      <span className="is-head-sep" aria-hidden="true" />
      <button type="button" className="is-btn is-btn-sm is-btn-ghost" onClick={() => input.current?.click()}>
        <IdeaIcon name="attach" size={13} />
        Attach
      </button>
    </>
  );
}

/** The names of the uploads that are still served after their entry is gone: the board kept them. */
async function stillThere(files: Attached[]): Promise<string[]> {
  const uploads = files.filter((f) => f.url.startsWith('/uploads/'));
  const kept = await Promise.all(
    uploads.map((f) =>
      fetch(uploadUrl(f.url), { method: 'HEAD', cache: 'no-store' }).then(
        (r) => (r.ok ? [f.name] : []),
        () => [],
      ),
    ),
  );
  return kept.flat();
}

/** "Delete this entry?": the app's own question, which names the files that go with the entry. */
function DeleteEntryDialog({
  entry,
  onDelete,
  onKeep,
}: {
  entry: IdeaLogEntry;
  onDelete: () => void;
  onKeep: () => void;
}) {
  const files = entry.attachments.filter((f) => f.url.startsWith('/uploads/'));
  return (
    <div
      className="is-overlay"
      role="none"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault(); // or the press would take the focus back from the button it returns to
        onKeep();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onKeep();
        }
        if (e.key === 'Tab') {
          // the two buttons are all there is to reach while the question is open
          e.preventDefault();
          const buttons = [...e.currentTarget.querySelectorAll('button')];
          const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
          buttons[(at + 1) % buttons.length]?.focus();
        }
      }}
    >
      <div className="is-delete-entry" role="alertdialog" aria-modal="true" aria-label="Delete this entry?">
        <p>
          <b>Delete this entry?</b> Its attachments are removed too, except a file something else on the board still
          uses. It stays in Activity as “entry deleted”.
        </p>
        <p className="is-muted">
          {LOG_KIND_LABELS[entry.kind]} by {actorName(entry.author ?? 'user')}: {plainText(entry.body).slice(0, 80)}
        </p>
        {files.length > 0 && (
          <>
            <ul>
              {files.map((f) => (
                <li key={f.url}>{f.name}</li>
              ))}
            </ul>
            <p className="is-muted">A file that is also used somewhere else is kept.</p>
          </>
        )}
        <div className="is-delete-entry-actions">
          <button type="button" className="is-btn is-btn-sm is-btn-danger" onClick={onDelete}>
            Delete
          </button>
          <button type="button" className="is-btn is-btn-sm" onClick={onKeep} autoFocus>
            Keep
          </button>
        </div>
      </div>
    </div>
  );
}

/** A file or link of an entry. An address that could run something is shown as text, never as a link. */
function AttachmentChip({ file }: { file: Attached }) {
  const { href, icon } = attachmentLink(file);
  const content = (
    <>
      <IdeaIcon name={icon} size={12} />
      <span className="is-entry-chip-text">{file.name}</span>
    </>
  );
  return href ? (
    <a className="is-entry-chip" href={href} title={file.name} target="_blank" rel="noreferrer noopener">
      {content}
    </a>
  ) : (
    <span className="is-entry-chip" title={file.name}>
      {content}
    </span>
  );
}

function Entry({
  idea,
  entry: e,
  projectId,
  role,
  canWrite,
  mayChange,
}: {
  idea: Idea;
  entry: IdeaLogEntry;
  projectId: string | undefined;
  /** "Owner" or "Admin" after the author's name. */
  role: string | null;
  canWrite: boolean;
  mayChange: boolean;
}) {
  const toast = useToast();
  const edit = useEditLogEntry();
  const del = useDeleteLogEntry();
  const asEvidence = useLogAsEvidence();
  // an edit is a draft too: it is still there after a look at another tab. Empty when the entry is not being edited.
  const draftKey = `log-edit:${idea.id}:${e.id}`;
  const [draft, setDraft, clearDraft] = useDraft(draftKey);
  const editing = canWrite && mayChange && draft ? (JSON.parse(draft) as EntryDraft) : null;
  const [asking, setAsking] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const supports = idea.assumptions.find((a) => a.id === e.assumptionId);
  const st = LOG_STYLE[e.kind] ?? LOG_STYLE.note;
  const author = actorName(e.author ?? 'user');

  // the editor keeps what it shows, so it is made anew when the other person's text is taken into it
  const [round, setRound] = useState(0);
  const patch = (next: Partial<EntryDraft>) => {
    const now = readDraft(draftKey);
    if (now) setDraft(JSON.stringify({ ...JSON.parse(now), ...next }));
  };

  // the entry as it was before this window's last save: seeing it again means the list has not reloaded yet, not that
  // somebody else changed it
  const before = useRef<ReturnType<typeof fieldsOf> | null>(null);
  const save = () => {
    if (!editing?.body.trim()) return;
    // only what was changed here is sent, so words nobody touched are never written again
    const mine = FIELDS.filter((f) => !same(editing[f], editing.base[f]) && !same(editing[f], e[f]));
    if (!mine.length) return clearDraft();
    const theirsIn = (f: (typeof FIELDS)[number]) => !before.current || !same(e[f], before.current[f]);
    if (mine.some((f) => !same(e[f], editing.base[f]) && theirsIn(f))) {
      // both changed it: take in what was not touched here, say so, and let a second Save decide
      const theirs = Object.fromEntries(FIELDS.filter((f) => !mine.includes(f)).map((f) => [f, e[f]]));
      patch({ ...theirs, base: fieldsOf(e), clash: true });
      setRound((n) => n + 1);
      return;
    }
    const sent = readDraft(draftKey);
    before.current = fieldsOf(e);
    edit.mutate(
      { id: idea.id, entryId: e.id, ...Object.fromEntries(mine.map((f) => [f, editing[f]])) },
      {
        onSuccess: (saved) => {
          clearDraft(sent);
          // words typed during the save are still a draft: what was sent is now what they are compared with
          const now = readDraft(draftKey);
          if (!now) return;
          const { base } = JSON.parse(now) as EntryDraft;
          patch({ base: { ...base, ...Object.fromEntries(mine.map((f) => [f, saved[f]])) }, clash: false });
        },
        // the text stays in the box, so nothing typed is lost
        onError: (err) => toast.error('Could not save the entry', ideaRuleError(err).message),
      },
    );
  };

  async function attach(file: File) {
    try {
      const up = await uploadAnyFile(file);
      // read again: the box may have changed while the file was on its way
      const now = readDraft(draftKey);
      if (!now) return;
      const { attachments } = JSON.parse(now) as EntryDraft;
      patch({ attachments: [...attachments, { name: up.name || file.name, url: up.url }] });
    } catch (err) {
      toast.error('Could not attach the file', extractError(err));
    }
  }

  const items = [
    {
      label: e.pinned ? 'Unpin' : 'Pin',
      onSelect: () => edit.mutate({ id: idea.id, entryId: e.id, pinned: !e.pinned }),
    },
    ...(mayChange
      ? [
          {
            label: 'Edit',
            onSelect: () => setDraft(JSON.stringify({ ...fieldsOf(e), base: fieldsOf(e) })),
          },
          { label: 'Delete', onSelect: () => setAsking(true), danger: true },
        ]
      : []),
  ];

  return (
    <article className={`is-log-entry ${e.pinned ? 'is-log-pinned' : ''}`} data-testid="log-entry">
      <span className="is-log-dot" style={{ background: st.dot }} aria-hidden="true" />
      <div className="is-log-head">
        <KindChip kind={e.kind} />
        {e.pinned && (
          <span className="is-log-pin" title="Pinned">
            <IdeaIcon name="pin" size={13} />
            <span className="is-sr">Pinned</span>
          </span>
        )}
        <span className="is-grow" />
        {e.ai ? (
          <span className="is-log-ai-avatar" aria-hidden="true">
            <IdeaIcon name="sparkle" size={12} />
          </span>
        ) : (
          <Avatar name={e.author ?? '?'} size={22} />
        )}
        <b>{author}</b>
        {e.ai && (
          <span className="is-ai-chip is-log-ai-chip" title="Written by an AI team">
            <IdeaIcon name="sparkle" size={10} /> AI
          </span>
        )}
        <span className="is-muted" title={absoluteTime(e.createdAt)}>
          {role ? `${role} · ` : ''}
          {storyTime(e.createdAt)}
        </span>
        <div ref={menu}>{canWrite && <RowMenu label={`Actions for the entry by ${author}`} items={items} />}</div>
      </div>
      <div className="is-log-body">
        {editing ? (
          <div className="is-log-form is-composer">
            {editing.clash && (
              <div className="is-entry-clash" role="alert">
                Somebody else changed this entry while you were editing it. Save again to replace their change with
                yours, or Cancel to keep theirs.
                <details>
                  <summary>Their version</summary>
                  <p>
                    <KindChip kind={e.kind} /> {e.attachments.map((f) => f.name).join(', ') || 'No attachments'}
                  </p>
                  <MarkdownRenderer untrusted={!!e.ai} docs={projectId ? { projectId } : undefined}>
                    {e.body}
                  </MarkdownRenderer>
                </details>
              </div>
            )}
            <KindChoices kind={editing.kind} onChange={(kind) => patch({ kind })} />
            <RemovableFiles files={editing.attachments} onChange={(attachments) => patch({ attachments })} />
            <LogEditor
              key={round}
              idea={idea}
              projectId={projectId}
              value={editing.body}
              onChange={(body) => patch({ body })}
              onSubmit={save}
              label="Edit log entry"
              startFocused
              footer={<AttachButton onPick={(f) => void attach(f)} testId="log-edit-attach-input" />}
              actions={
                <>
                  <button type="button" className="is-btn is-btn-sm" onClick={() => clearDraft()}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="is-btn is-btn-sm is-btn-primary"
                    disabled={!editing.body.trim() || edit.isPending}
                    onClick={save}
                  >
                    Save
                  </button>
                </>
              }
            />
          </div>
        ) : (
          <MarkdownRenderer untrusted={!!e.ai} docs={projectId ? { projectId } : undefined}>
            {e.body}
          </MarkdownRenderer>
        )}
      </div>
      {!editing && (
        <div className="is-entry-chips">
          {e.attachments.map((f) => (
            <AttachmentChip key={f.url} file={f} />
          ))}
          {supports && (
            <span className="is-entry-chip" title={supports.text}>
              <IdeaIcon name="target" size={12} />
              <span className="is-entry-chip-text">Supports: {supports.text}</span>
            </span>
          )}
          {e.ticketId && (
            <span className="is-entry-chip">
              <IdeaIcon name="flask" size={12} />
              Test ticket {e.ticketId}
            </span>
          )}
          {canWrite && e.kind === 'finding' && idea.assumptions.length > 0 && (
            <MenuSelect<string>
              value={null}
              options={idea.assumptions.map((a) => ({ value: a.id, label: a.text.slice(0, 80) }))}
              onChange={(id) =>
                asEvidence.mutate(
                  { id: idea.id, entryId: e.id, assumptionId: id },
                  {
                    onSuccess: () => toast.success('Added as evidence'),
                    onError: (err) => toast.error('Could not add', ideaRuleError(err).message),
                  },
                )
              }
              label="Use as evidence"
              variant="button"
              icon={<IdeaIcon name="check" size={13} />}
              placeholder="Use as evidence"
              className="is-use-evidence"
              testId={`use-as-evidence-${e.id}`}
              menuWidth={320}
            />
          )}
        </div>
      )}
      {asking && (
        <DeleteEntryDialog
          entry={e}
          onKeep={() => {
            setAsking(false);
            menu.current?.querySelector('button')?.focus();
          }}
          onDelete={() => {
            setAsking(false);
            // not `mutate`: its callbacks are dropped when the deleted entry unmounts, and an edit left open
            // would keep Edit off the other entries
            void del.mutateAsync({ id: idea.id, entryId: e.id }).then(
              async () => {
                clearDraft();
                const kept = await stillThere(e.attachments);
                if (kept.length) toast.info(`Kept: ${kept.join(', ')}. Something else on the board still uses it.`);
              },
              (err) => toast.error('Could not delete the entry', ideaRuleError(err).message),
            );
          }}
        />
      )}
    </article>
  );
}

/** The composer, or in its place why nothing can be written in this log. */
function WriteArea({ closed, readOnly, children }: { closed: boolean; readOnly: boolean; children: ReactNode }) {
  if (closed)
    return (
      <div className="is-tool-state">
        <StateCard icon="archive" title="This idea is closed">
          The log, workspace and activity stay readable. Adding entries and files is turned off; reopening the idea
          turns them back on.
        </StateCard>
      </div>
    );
  if (readOnly)
    return (
      <div className="is-tool-state">
        <StateCard icon="lock" title="You can read, not write">
          {VIEWER_WRITE_NOTE}
        </StateCard>
      </div>
    );
  return children;
}

/** The research log: what was found, tried and decided, as a timeline. */
export function IdeaLog({
  idea,
  fallbackProjectId,
  readOnly,
  closed,
}: {
  idea: Idea;
  /** The project an idea with none borrows for drawings. */
  fallbackProjectId?: string;
  /** The person may only read. */
  readOnly: boolean;
  closed: boolean;
}) {
  const list = useIdeaLog(idea.id);
  const members = useMembers(idea.projectId ?? '').data;
  const mayChange = useMayChangeWords(idea);
  const [filter, setFilter] = useState<LogKind | 'all'>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const top = useRef<HTMLDivElement>(null);
  const projectId = idea.projectId ?? fallbackProjectId;
  const all = list.data ?? [];
  const counts = all.reduce<Record<string, number>>((m, e) => ({ ...m, [e.kind]: (m[e.kind] ?? 0) + 1 }), {});
  // a kind whose last entry went away is not a filter any more
  const shown = filter === 'all' || counts[filter] ? filter : 'all';
  const filtered = all.filter((e) => shown === 'all' || e.kind === shown);
  // the server sends the pinned entries first, then the newest; "Oldest first" sorts by time alone
  const entries = newestFirst ? filtered : [...filtered].sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const pinned = all.find((e) => e.pinned);
  const canWrite = !readOnly && !closed;
  const role = (author: string | null) => {
    if (!author) return null;
    if (author === idea.owner) return 'Owner';
    return members?.some((m) => m.name === author && m.role === 'admin') ? 'Admin' : null;
  };
  // An empty log shows what it is for and "Log entry", as its board draws it; the box opens from there. A kept draft
  // opens it too, and once shown it stays, so nothing typed goes away with the last entry.
  const [asked, setAsked] = useState<string | null>(null);
  const shownFor = useRef<string | null>(null);
  const composing =
    canWrite &&
    (list.isError ||
      all.length > 0 ||
      asked === idea.id ||
      shownFor.current === idea.id ||
      !!readDraft(`log:${idea.id}`) ||
      !!readDraft(`log-meta:${idea.id}`));
  if (composing) shownFor.current = idea.id;
  const box = () => top.current?.querySelector<HTMLElement>('[data-testid="log-composer"] [contenteditable="true"]');
  const focusBox = () => {
    box()?.scrollIntoView?.({ block: 'center' });
    box()?.focus();
  };
  const write = () => {
    setAsked(idea.id);
    focusBox();
  };
  // the box that "Log entry" just opened takes the focus once it is drawn
  useEffect(() => {
    if (asked) focusBox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  const logButton = canWrite && (
    <button type="button" className="is-btn is-btn-sm is-btn-primary" onClick={write}>
      <IdeaIcon name="plus" size={13} />
      Log entry
    </button>
  );

  return (
    <div data-testid="log-tab" ref={top}>
      <div className="is-tool-title">
        <h3>Research log</h3>
        {!list.isLoading && (
          <span className="is-muted">
            {plural(all.length, 'entry', 'entries')} · {idea.id}
          </span>
        )}
        <span className="is-grow" />
        {logButton}
      </div>

      {all.length > 0 && (
        <div className="is-filters">
          <button type="button" className="is-chip" aria-pressed={shown === 'all'} onClick={() => setFilter('all')}>
            All <small>{all.length}</small>
          </button>
          {(['finding', 'experiment', 'interview', 'research', 'decision', 'note'] as LogKind[])
            .filter((k) => counts[k])
            .map((k) => (
              <button key={k} type="button" className="is-chip" aria-pressed={shown === k} onClick={() => setFilter(k)}>
                {LOG_KIND_LABELS[k]} <small>{counts[k]}</small>
              </button>
            ))}
          <span className="is-grow" />
          <button
            type="button"
            className="is-btn is-btn-sm"
            onClick={() => setNewestFirst(!newestFirst)}
            data-testid="log-order"
          >
            <IdeaIcon name="sort" size={13} />
            {newestFirst ? 'Newest first' : 'Oldest first'}
          </button>
        </div>
      )}

      {pinned && (
        <div className="is-pinned-strip" data-testid="pinned-entry">
          <IdeaIcon name="pin" size={14} />
          <span className="is-pinned-text">
            <b>Pinned {LOG_KIND_LABELS[pinned.kind].toLowerCase()}</b> · {plainText(pinned.body)}
          </span>
          <span className="is-muted">
            {actorName(pinned.author ?? 'user')} · {storyTime(pinned.createdAt)}
          </span>
        </div>
      )}

      <WriteArea closed={closed} readOnly={readOnly}>
        {composing && <Composer key={idea.id} idea={idea} projectId={projectId} />}
      </WriteArea>

      {list.isLoading && <Skeleton label="Loading the log" />}
      {list.isError && (
        <div className="is-empty" role="alert">
          <h3>Could not load the log</h3>
          <button type="button" className="is-btn is-btn-sm" onClick={() => list.refetch()}>
            Try again
          </button>
        </div>
      )}
      {list.isSuccess && all.length === 0 && (
        <div className="is-empty is-log-empty">
          <h3>Nothing logged yet</h3>
          <div>
            Write down what you find, try or decide while you explore. It is the memory of how the idea got here.
          </div>
          {logButton && <div style={{ marginTop: 10 }}>{logButton}</div>}
        </div>
      )}

      <div className="is-timeline is-log-rail">
        {entries.map((e) => (
          <Entry
            key={e.id}
            idea={idea}
            entry={e}
            projectId={projectId}
            role={role(e.author)}
            canWrite={canWrite}
            mayChange={mayChange(e.author)}
          />
        ))}
      </div>
    </div>
  );
}
