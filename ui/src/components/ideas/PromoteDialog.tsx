import { useEffect, useRef, useState } from 'react';
import { ideaRuleError, useIdea, usePromoteIdea, usePromotePreview } from '../../api/ideas';
import { useIdeaAiStatus, usePrepareTicket } from '../../api/ideaAi';
import { useTicketWorkspace } from '../../api/tickets';
import type { Project } from '../../types';
import type { Idea } from '../../types/idea';
import { FooterNote, ModalShell, Spacer } from '../docs/docsShared';
import { useToast } from '../Toast';
import { LineIcon } from '../ui/LineIcon';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { StateCard } from './ideaShared';
import { IdeaIcon } from './ideaIcons';
import { pageEvidence } from './pageEvidence';
import { replaceProse, splitDescription, withNotesOf, withoutCriteria } from './promoteDescription';
import { linkOutsidePictures } from '../../utils/outsidePictures';

/** One row of "What comes with it": a tick when it goes to the ticket, an empty box when it stays. */
function CarryRow({
  on,
  label,
  to,
  children,
}: {
  on: boolean;
  label: string;
  to: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="is-carry-row">
      <span className={`is-tick ${on ? 'is-tick-on' : ''}`} aria-hidden="true">
        {on && <LineIcon name="check" size={11} strokeWidth={2.6} />}
      </span>
      <span className="is-carry-main">
        <span className="is-carry-label">{label}</span>
        <span className="is-sr">{on ? ' (goes with the ticket)' : ' (stays with the idea)'}</span>
        <span className="is-carry-to">→ {to}</span>
        {children}
      </span>
    </li>
  );
}

/** What happens to the idea's workspace folder, as the choice and as the row says it. */
const WORKSPACE = [
  ['move', 'Move it to the ticket', 'The folder becomes the ticket’s workspace. Files are not copied twice.'],
  ['copy', 'Copy it to the ticket', 'The idea keeps its own folder too.'],
  ['leave', 'Leave it with the idea', 'The ticket gets an empty workspace.'],
] as const;

/** Why Create did not make a ticket: the server refused or broke (`failed`), or nothing answered (`lost`). */
type Failure = { kind: 'failed'; why: string | null } | { kind: 'lost'; late: boolean };

type Subject = Pick<Idea, 'id' | 'title' | 'projectId' | 'stage'>;

interface Props {
  idea: Subject;
  projects: Project[];
  onClose: () => void;
  onOpenTicket: (id: string) => void;
  onPromoted: (ticketId: string) => void;
  /** "Test them first": close this and show the idea's assumptions. */
  onTestFirst: () => void;
}

const COLUMNS = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
] as const;

/** How long the answer to the second-ticket question stays off after the question appears. */
const ARM_DELAY_MS = 700;

/** The small dialog that picks the project of the ticket (design/images/idea-promote-migration/12). */
function ProjectChoice({
  title,
  subtitle,
  initial,
  projects,
  note,
  onCancel,
  onContinue,
}: {
  title: string;
  subtitle: string;
  initial: string | null;
  projects: Project[];
  /** What choosing the picked project means. */
  note: (name: string | null) => string;
  onCancel: () => void;
  onContinue: (projectId: string) => void;
}) {
  const [pick, setPick] = useState(initial);
  const name = projects.find((x) => x.id === pick)?.name ?? null;
  return (
    <ModalShell
      width={420}
      ariaLabel={title}
      title={title}
      subtitle={subtitle}
      onClose={onCancel}
      zIndex={1260}
      testId="promote-project"
      plain
      trapFocus
      footer={
        <>
          <Spacer />
          <button type="button" className="is-btn is-btn-md" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="is-btn is-btn-md is-btn-primary"
            disabled={!pick}
            onClick={() => pick && onContinue(pick)}
          >
            Continue
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body is-decide">
        <label className="is-field">
          <span className="is-dlg-label">Project</span>
          <select
            className="is-select"
            autoFocus
            aria-label="Project"
            value={pick ?? ''}
            onChange={(e) => setPick(e.target.value || null)}
          >
            <option value="">Choose a project…</option>
            {projects.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <span className="is-muted">{note(name)}</span>
      </div>
    </ModalShell>
  );
}

/** Promote: a preview of the ticket before anything is created. Nothing is written until Create. */
export function PromoteDialog({ idea, projects, onClose, onOpenTicket, onPromoted, onTestFirst }: Props) {
  const toast = useToast();
  const promote = usePromoteIdea();
  const [projectId, setProjectId] = useState<string | null>(idea.projectId);
  // another project than the idea's was picked: it is taken on "Continue" only
  const [elsewhere, setElsewhere] = useState<string | null>(null);
  const preview = usePromotePreview(idea.id, projectId);
  const p = preview.data;

  const [createAs, setCreateAs] = useState<'one' | 'split'>('one');
  const [title, setTitle] = useState(idea.title);
  const [type, setType] = useState<'bug' | 'feature' | 'task' | 'chore'>('feature');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [status, setStatus] = useState<(typeof COLUMNS)[number]['id']>('backlog');
  const [description, setDescription] = useState<string | null>(null);
  const [editingDesc, setEditingDesc] = useState(false);
  const [subs, setSubs] = useState<string[]>(['']);
  const [ack, setAck] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  // a model wrote some of the text: its preview draws no picture from another host
  const [drafted, setDrafted] = useState(false);
  const [workspace, setWorkspace] = useState<'move' | 'copy' | 'leave'>('move');
  const idea_ws = useTicketWorkspace(idea.id).data;
  const wsFiles = idea_ws?.exists ? idea_ws.fileCount : 0;
  const aiStatus = useIdeaAiStatus(idea.projectId).data;
  const prepare = usePrepareTicket();
  // the whole idea, for what the rows count and the warning names
  const full = useIdea(idea.id).data;
  const [choosingWs, setChoosingWs] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  // what the server said after the preview was built: the idea got a ticket, or this person may no longer promote it
  const [became, setBecame] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  // the server's question when an earlier ticket of this idea still exists; Create waits for the answer
  const [second, setSecond] = useState<{ question: string; restorable: boolean } | null>(null);
  // the yes button takes the place of Create: it waits a moment, so that a double click cannot answer unread
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    setArmed(false);
    if (!second) return;
    const timer = setTimeout(() => setArmed(true), ARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [second]);

  const retryRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // what the person typed (or had the AI draft) is not thrown away by Esc or a click outside without asking
  const typed = useRef(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (failure && !promote.isPending) retryRef.current?.focus();
  }, [failure, promote.isPending]);
  // a control that is disabled or removed under the focus would leave Tab walking the page behind the dialog
  useEffect(() => {
    const at = document.activeElement;
    if (at === document.body || (at as HTMLButtonElement | null)?.disabled) {
      // the dialog itself, not a button: a second Enter must not close it or create anything
      cancelRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
    }
  });

  // the preview fills in the description, and again for another project; an edited text only gets the new notes
  const generated = useRef<{ text: string; project: string | null } | null>(null);
  useEffect(() => {
    if (!p || preview.isPlaceholderData) return;
    const fresh = { text: p.draft.description, project: p.projectId ?? null };
    const before = generated.current;
    generated.current = fresh;
    if (before === null || description === null || description === before.text) {
      setDescription(fresh.text);
      return;
    }
    const next = withNotesOf(description, before.text, fresh.text, fresh.project !== before.project);
    setDescription(next.text);
    if (next.rebuilt) setAiNote('The notes and comments were rebuilt for the new project. Check what you typed there.');
    // only a new preview changes the text: the edits are read, not followed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, preview.isPlaceholderData]);

  const target = projectId ?? p?.projectId ?? null;
  const project = projects.find((x) => x.id === target);
  const blockers = p?.blockers ?? [];
  const notReady = !!p?.notReady;
  const needsProject = blockers.includes('needs_project');
  const stageBlocked = blockers.find((b) => b.startsWith('stage_'));
  const cleanSubs = subs.map((s) => s.trim()).filter(Boolean);
  const canCreate =
    !!p &&
    !preview.isPlaceholderData &&
    !p.alreadyPromotedTicket &&
    !stageBlocked &&
    !!target &&
    (!notReady || ack) &&
    became === null &&
    !refused &&
    (createAs === 'one' || cleanSubs.length > 0);

  /** "Prepare the ticket": the AI drafts the text, acceptance criteria and a split; the person edits before Create. */
  async function draftWithAi() {
    setError(null);
    try {
      const r = await prepare.mutateAsync(idea.id);
      typed.current = true;
      if (r.title) setTitle(r.title);
      const criteria = r.acceptanceCriteria.length
        ? `\n\n### Acceptance criteria\n\n${r.acceptanceCriteria.map((c) => `- [ ] ${linkOutsidePictures(c)}`).join('\n')}`
        : '';
      if (r.description || criteria) {
        const prefixes = projects.map((x) => x.prefix);
        setDescription((old) => {
          const now = old ?? p?.draft.description ?? '';
          // criteria without a text replace only the criteria of an earlier draft
          const prose = linkOutsidePictures(r.description) || withoutCriteria(splitDescription(now).prose);
          return replaceProse(now, `${prose}${criteria}`, prefixes);
        });
      }
      if (r.subTickets.length) {
        setCreateAs('split');
        setSubs(r.subTickets);
      }
      setAiNote(`Drafted by ${r.member}. Edit what you want before Create.`);
      setDrafted(true);
    } catch (e) {
      setError(`${ideaRuleError(e).message} Nothing was changed.`);
    }
  }

  async function create(secondTicket = false) {
    setError(null);
    setFailure(null);
    setSecond(null);
    try {
      const res = await promote.mutateAsync({
        id: idea.id,
        projectId: target,
        title: title.trim() || idea.title,
        type,
        priority,
        status,
        description: description ?? undefined,
        subTickets: createAs === 'split' ? cleanSubs : [],
        acknowledgeNotReady: ack,
        workspace: wsFiles > 0 ? workspace : 'leave',
        ...(secondTicket && { secondTicket }),
      });
      toast.success(`Created ${res.ticket.id}`, `The idea is Building and follows ${res.ticket.id}.`, 7000, {
        label: 'Open ticket',
        onClick: () => onOpenTicket(res.ticket.id),
      });
      onPromoted(res.ticket.id);
    } catch (e) {
      const rule = ideaRuleError(e);
      if (rule.code === 'second_ticket') {
        setSecond({ question: rule.message, restorable: rule.message.includes('can still be restored') });
        return;
      }
      // the preview was built before this happened: it is read again
      if (rule.code === 'already_promoted' || rule.code === 'not_ready') void preview.refetch();
      // an error body keeps the server's own names: only answers are turned into camelCase
      if (rule.code === 'already_promoted') setBecame(String(rule.extra.ticket_id ?? ''));
      else if (rule.code === 'read_only') setRefused(true);
      else if (!rule.status) setFailure({ kind: 'lost', late: /^timeout of/.test((e as Error).message ?? '') });
      // a broken server says nothing a person can act on; a rule that stopped the request does
      else setFailure({ kind: 'failed', why: rule.status < 500 ? rule.message : null });
    }
  }

  const assumptions = full?.assumptions ?? [];
  const highOpen = assumptions.filter((a) => a.impact === 'high' && a.state !== 'validated');
  const inState = (state: string) => highOpen.filter((a) => a.state === state).length;
  const split = ['testing', 'untested', 'disproved']
    .filter((state) => inState(state) > 0)
    .map((state) => `${inState(state)} ${state}`)
    .join(', ');
  const pieces = assumptions.flatMap((a) => a.evidence);
  const placed = pageEvidence(full?.body ?? '');
  const drawn =
    pieces.some((e) => e.kind === 'sketch' || e.kind === 'diagram') ||
    placed.some((e) => e.kind === 'sketch' || e.kind === 'canvas' || e.kind === 'diagram');
  const attached =
    pieces.some((e) => e.kind === 'file' || e.kind === 'link') ||
    placed.some((e) => e.kind === 'picture' || e.kind === 'link');
  const written = pieces.some((e) => e.kind === 'comment' || e.kind === 'note' || e.kind === 'ticket');
  const openAlready = p?.alreadyPromotedTicket?.id ?? became;
  // nothing can be created any more: only the card that says why is left
  const closed = (openAlready !== null && openAlready !== undefined) || refused;
  const column = COLUMNS.find((c) => c.id === status)?.label;
  const parts = splitDescription(description ?? '');
  const markdown = (text: string) => (
    <MarkdownRenderer untrusted={drafted} docs={target ? { projectId: target } : undefined}>
      {text}
    </MarkdownRenderer>
  );

  const body = (() => {
    if (preview.isLoading) return <div className="is-empty">Building the preview…</div>;
    if (preview.isError || !p) {
      return (
        <div className="is-empty">
          <h3>Could not build the preview</h3>
          <button type="button" className="is-btn" onClick={() => preview.refetch()}>
            Try again
          </button>
        </div>
      );
    }
    if (openAlready !== null && openAlready !== undefined) {
      return (
        <div className="is-promote-state">
          <StateCard
            icon="rocket"
            title="Already a ticket"
            testId="already-promoted"
            actions={
              <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenTicket(openAlready)}>
                Open {openAlready}
              </button>
            }
          >
            This idea became {openAlready}. Open it instead.
          </StateCard>
        </div>
      );
    }
    if (refused) {
      return (
        <div className="is-promote-state">
          <StateCard icon="lock" title="Only members can promote">
            You can vote and comment on this idea.
          </StateCard>
        </div>
      );
    }
    if (stageBlocked) {
      return (
        <div className="is-empty">
          <h3>Not now</h3>
          <div>
            An idea that is {stageBlocked.replace('stage_', '')} cannot be promoted. Bring it back to Exploring first.
          </div>
        </div>
      );
    }
    const own = !!idea.projectId && target === idea.projectId;
    return (
      <div className="is-promote">
        <div className="is-promote-form">
          <div className="is-field">
            <span className="is-label">Create as</span>
            <div className="is-promote-seg" role="group" aria-label="Create as">
              <button type="button" aria-pressed={createAs === 'one'} onClick={() => setCreateAs('one')}>
                One ticket
              </button>
              <button type="button" aria-pressed={createAs === 'split'} onClick={() => setCreateAs('split')}>
                Ticket with sub-tickets
              </button>
            </div>
          </div>
          <div className="is-field">
            <span className="is-label">Project</span>
            <span className={`is-promote-project ${own ? 'is-promote-project-own' : ''}`}>
              <select
                className="is-select"
                value={target ?? ''}
                onChange={(e) => {
                  const picked = e.target.value || null;
                  if (idea.projectId && picked && picked !== idea.projectId) setElsewhere(picked);
                  else setProjectId(picked);
                }}
                aria-label="Project"
              >
                {/* taking the choice back would drop the dialog, and what was typed in it, for the small one */}
                {!target && <option value="">Choose a project…</option>}
                {projects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id === idea.projectId ? `${x.name} (the idea’s project)` : x.name}
                  </option>
                ))}
              </select>
              {own && (
                <span className="is-promote-project-text" aria-hidden="true">
                  {project?.name} <span className="is-muted">(the idea’s project)</span>
                </span>
              )}
            </span>
            {needsProject && !target && (
              <span className="is-muted">
                This idea does not belong to a project yet. Choosing one here also assigns the idea to it.
              </span>
            )}
            {idea.projectId && target && target !== idea.projectId && (
              <span className="is-muted">
                The idea stays in its project. The ticket is created in {project?.name}; people outside it see only the
                key.
              </span>
            )}
          </div>
          <div className="is-field">
            <span className="is-label">Title</span>
            <input
              className="is-input"
              value={title}
              onChange={(e) => {
                typed.current = true;
                setTitle(e.target.value);
              }}
              aria-label="Ticket title"
            />
          </div>
          <div className="is-promote-row">
            <label className="is-field">
              <span className="is-label">Type</span>
              <select className="is-select" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
                {['feature', 'task', 'bug', 'chore'].map((t) => (
                  <option key={t} value={t}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="is-field">
              <span className="is-label">Priority</span>
              <select
                className="is-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
              >
                {['low', 'medium', 'high', 'critical'].map((t) => (
                  <option key={t} value={t}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="is-field">
              <span className="is-label">Column</span>
              <select className="is-select" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                {COLUMNS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {createAs === 'split' && (
            <div className="is-field" data-testid="split">
              <span className="is-label">Suggested split (you can rename or remove each):</span>
              <div className="is-split-parent">
                <IdeaIcon name="flag" size={13} color="#2E6F40" />
                <span>Parent: {title.trim() || idea.title}</span>
              </div>
              {subs.map((s, i) => (
                <div key={i} className="is-split-row">
                  <input
                    className="is-input"
                    value={s}
                    placeholder="Sub-ticket title"
                    aria-label={`Sub-ticket ${i + 1}`}
                    onChange={(e) => {
                      typed.current = true;
                      setSubs(subs.map((x, k) => (k === i ? e.target.value : x)));
                    }}
                  />
                  <button
                    type="button"
                    className="is-btn is-btn-sm is-btn-ghost"
                    aria-label={`Remove sub-ticket ${i + 1}`}
                    onClick={(e) => {
                      const list = e.currentTarget.closest('[data-testid="split"]');
                      setSubs(subs.length > 1 ? subs.filter((_, k) => k !== i) : ['']);
                      // the row the focus was in is gone: go to the one that took its place
                      setTimeout(() => {
                        const rows = list?.querySelectorAll<HTMLInputElement>('.is-split-row input');
                        rows?.[Math.min(i, rows.length - 1)]?.focus();
                      });
                    }}
                  >
                    <LineIcon name="close" size={12} />
                  </button>
                </div>
              ))}
              {subs.length < 10 && (
                <button type="button" className="is-link is-split-add" onClick={() => setSubs([...subs, ''])}>
                  + Add a sub-ticket
                </button>
              )}
              <span className="is-muted">The idea links to the parent. The sub-tickets are normal tickets.</span>
            </div>
          )}
          <div className="is-field">
            <div className="is-promote-desc-head">
              <span className="is-label is-grow">Description (built from the idea; you can edit it here)</span>
              {editingDesc && (
                <button
                  type="button"
                  className="is-btn is-btn-sm"
                  onClick={() => setEditingDesc(false)}
                  data-testid="description-done"
                >
                  <LineIcon name="eye" size={13} />
                  Preview
                </button>
              )}
              {aiStatus?.state === 'on' && (
                <button
                  type="button"
                  className="is-btn is-btn-sm is-btn-draft"
                  onClick={draftWithAi}
                  disabled={prepare.isPending}
                  data-testid="draft-with-ai"
                >
                  <LineIcon name="sparkle" size={12} />
                  {prepare.isPending ? 'Drafting…' : 'Draft with AI'}
                </button>
              )}
            </div>
            {aiNote && <span className="is-muted">{aiNote}</span>}
            {error && (
              <span className="is-promote-error" role="alert">
                {error}
              </span>
            )}
            {editingDesc ? (
              <textarea
                className="is-textarea"
                rows={14}
                autoFocus
                value={description ?? ''}
                onChange={(e) => {
                  typed.current = true;
                  setDescription(e.target.value);
                }}
                aria-label="Ticket description"
              />
            ) : (
              <div
                className="is-promote-preview"
                role="button"
                tabIndex={0}
                aria-label="Ticket description: click to edit"
                data-testid="description-preview"
                onClick={(e) => {
                  // a link or a sketch inside the preview keeps its own click
                  if ((e.target as HTMLElement).closest('a, button, img')) return;
                  setEditingDesc(true);
                }}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setEditingDesc(true);
                  }
                }}
              >
                {parts.prose && markdown(parts.prose)}
                {parts.confirmed && <div className="is-promote-confirmed">{markdown(parts.confirmed)}</div>}
                {p.draft.checklist.length > 0 && (
                  <div className="is-promote-check" data-testid="still-to-check">
                    <h3>Still to check</h3>
                    {p.draft.checklist.map((c) => (
                      <div key={c.assumptionId}>
                        ☐ {c.text}
                        {c.testTicketId && <span className="is-muted"> (test {c.testTicketId})</span>}
                      </div>
                    ))}
                  </div>
                )}
                {parts.rest && markdown(parts.rest)}
                {!description?.trim() && <span className="is-muted">No description. Click to write one.</span>}
                {parts.from && <div className="is-muted is-promote-from">{parts.from}</div>}
              </div>
            )}
          </div>
        </div>
        <aside className="is-promote-side">
          <div className="is-promote-side-in">
            <div className="is-promote-side-title">What comes with it</div>
            <ul className="is-carry">
              <CarryRow on label="Problem and idea text" to="Description" />
              <CarryRow
                on={p.carried.openAssumptions > 0}
                label="Open assumptions"
                to="Checklist, each with its test ticket"
              />
              <CarryRow
                on={p.carried.validatedAssumptions > 0}
                label="Validated assumptions"
                to="An “Already confirmed” list"
              />
              <CarryRow
                on={attached || written}
                label="Evidence: files, links, pictures"
                to={
                  attached ? 'Attachments and links' : written ? 'Notes and comments, in the description' : 'None yet'
                }
              />
              <CarryRow on={drawn} label="Sketches and diagrams" to={drawn ? 'Attached, still editable' : 'None yet'} />
              <CarryRow
                on={!!p.draft.demand}
                label="Demand"
                to={p.draft.demand ? `A note: “${p.draft.demand}”` : 'Nobody has asked for it yet'}
              />
              <CarryRow
                on={wsFiles > 0 && workspace !== 'leave'}
                label="Workspace folder"
                to={
                  wsFiles === 0 ? (
                    'No files yet'
                  ) : (
                    <>
                      {workspace === 'move'
                        ? 'Moved to the ticket'
                        : workspace === 'copy'
                          ? 'Copied to the ticket'
                          : 'Left with the idea'}{' '}
                      (
                      <button
                        type="button"
                        className="is-link"
                        aria-expanded={choosingWs}
                        onClick={() => setChoosingWs(!choosingWs)}
                      >
                        {workspace === 'move' ? 'you can copy or leave it' : 'change'}
                      </button>
                      )
                    </>
                  )
                }
              >
                {wsFiles > 0 && choosingWs && (
                  <fieldset className="is-ws-choice" data-testid="workspace-choice">
                    <legend className="is-muted">
                      This idea has a workspace with {wsFiles} {wsFiles === 1 ? 'file' : 'files'}. What should happen to
                      it?
                    </legend>
                    {WORKSPACE.map(([v, label, hint]) => (
                      <label key={v}>
                        <input type="radio" name="ws" checked={workspace === v} onChange={() => setWorkspace(v)} />
                        <span>
                          <b>{label}</b> <span className="is-muted">{hint}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </CarryRow>
              <CarryRow on={false} label="Research log and activity" to="Stay on the idea; the ticket links to them" />
              <CarryRow on={false} label="Disproved assumptions" to="Not copied. Kept on the idea." />
            </ul>
            {notReady && (
              <div className="is-promote-warn" data-testid="not-ready">
                <div className="is-scard is-scard-warn">
                  <span className="is-scard-icon">
                    <LineIcon name="warning" size={16} />
                  </span>
                  <div className="is-scard-main">
                    <span className="is-scard-title">Not fully tested</span>
                    <div className="is-scard-body">
                      {highOpen.length > 0
                        ? `${highOpen.length} high-impact ${highOpen.length === 1 ? 'assumption is' : 'assumptions are'} not validated yet (${split}). You can promote anyway; ${
                            inState('disproved') ? 'open ones are' : highOpen.length === 1 ? 'it is' : 'they are'
                          } carried over as checklist items.`
                        : p.readiness.state === 'not_started'
                          ? 'No assumptions were written for this idea. You can promote anyway.'
                          : 'Not every assumption is validated yet. You can promote anyway; open ones are carried over as checklist items.'}
                    </div>
                    {assumptions.length > 0 && (
                      <div className="is-scard-actions">
                        <button type="button" className="is-btn is-btn-sm" onClick={onTestFirst}>
                          Test them first
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <label className="is-promote-ack">
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                    aria-label="I understand, promote anyway"
                  />
                  <span>
                    I understand, promote anyway
                    <span className="is-muted">Tick this to turn on Create ticket.</span>
                  </span>
                </label>
              </div>
            )}
            <p className="is-promote-note">
              The idea stays where it is. It links to the ticket and follows its status, even when the ticket is in
              another project.
            </p>
          </div>
        </aside>
        {failure && (
          <div className="is-promote-failed">
            <StateCard
              tone="risk"
              icon="warning"
              role="alert"
              testId="promote-failed"
              title={failure.kind === 'lost' ? 'No answer from the server' : 'Could not create the ticket'}
              actions={
                <button
                  ref={retryRef}
                  type="button"
                  className="is-btn is-btn-sm"
                  disabled={!canCreate || promote.isPending}
                  onClick={() => create()}
                >
                  <LineIcon name="refresh" size={13} />
                  Try again
                </button>
              }
            >
              {failure.kind === 'lost' ? (
                `The server did not answer${failure.late ? ' in time' : ''}. It may or may not have been done: look before trying again. Your edits in the dialog are kept, and a second ticket is never made without asking.`
              ) : (
                <>
                  Nothing was changed. Your edits in the dialog are kept.
                  {failure.why && <div>{failure.why}</div>}
                </>
              )}
            </StateCard>
          </div>
        )}
      </div>
    );
  })();

  // an idea with no project gets one first
  if (!idea.projectId && !projectId)
    return (
      <ProjectChoice
        title="Choose a project to promote"
        subtitle="This idea does not belong to a project yet."
        initial={null}
        projects={projects}
        note={() => 'Choosing one here also assigns the idea to it.'}
        onCancel={onClose}
        onContinue={setProjectId}
      />
    );

  const home = projects.find((x) => x.id === idea.projectId)?.name ?? 'its project';
  const promoteDialog = (
    <ModalShell
      width={1040}
      boardFrame
      trapFocus
      mark={<IdeaIcon name="rocket" size={20} />}
      ariaLabel="Promote to ticket"
      title="Promote to ticket"
      subtitle={closed ? undefined : 'Preview. Nothing is created until you press Create.'}
      // a ticket being created is created whatever is pressed, so the dialog waits for it (Cancel is off too)
      onClose={() => {
        if (promote.isPending) return;
        // Esc also reaches this dialog from the small one over it: only that one closes
        if (elsewhere) setElsewhere(null);
        else if (leaving) setLeaving(false);
        else if (closed || !typed.current) onClose();
        else setLeaving(true);
      }}
      zIndex={1250}
      testId="promote-dialog"
      footer={
        leaving ? (
          <div className="is-qa-leave" role="alert">
            <span>Close without creating a ticket? What you changed here is not kept.</span>
            <Spacer />
            <button type="button" className="is-btn" autoFocus onClick={() => setLeaving(false)}>
              Keep editing
            </button>
            <button type="button" className="is-btn" onClick={onClose}>
              Close
            </button>
          </div>
        ) : (
          <>
            {closed ? null : second ? (
              <FooterNote>
                <span role="alert" data-testid="second-ticket">
                  <b>{second.question}</b>
                  {second.restorable && ' To take the old one back instead, restore it from the Recycle Bin.'}
                </span>
              </FooterNote>
            ) : (
              <FooterNote>
                {target
                  ? createAs === 'split' && !cleanSubs.length
                    ? 'Name at least one sub-ticket'
                    : `Creates a ticket in ${project?.name ?? 'the project'} · ${column}`
                  : 'Choose a project to promote'}
              </FooterNote>
            )}
            <Spacer />
            <button
              ref={cancelRef}
              type="button"
              className="is-btn"
              // once Create is on its way there is nothing left to cancel
              disabled={promote.isPending}
              onClick={second ? () => setSecond(null) : onClose}
            >
              {closed ? 'Close' : 'Cancel'}
            </button>
            {!closed && (
              <button
                type="button"
                className="is-btn is-btn-primary is-promote-create"
                disabled={!canCreate || promote.isPending || (!!second && !armed)}
                onClick={() => create(!!second)}
                data-testid="create-ticket"
              >
                <IdeaIcon name="rocket" size={14} />
                {second ? 'Create second ticket' : 'Create ticket'}
              </button>
            )}
          </>
        )
      }
    >
      <div className="is-root" style={{ flex: 'none', background: 'transparent' }}>
        {body}
      </div>
    </ModalShell>
  );

  return (
    <>
      {promoteDialog}
      {elsewhere && (
        <ProjectChoice
          title="Promote into another project"
          subtitle={`The idea stays in ${home}. The ticket is created where you choose.`}
          initial={elsewhere}
          projects={projects.filter((p) => p.id !== idea.projectId)}
          note={(name) =>
            name ? `The idea page will show the ticket in ${name}. People who are not in ${name} see only the key.` : ''
          }
          onCancel={() => setElsewhere(null)}
          onContinue={(picked) => {
            setProjectId(picked);
            setElsewhere(null);
          }}
        />
      )}
    </>
  );
}
