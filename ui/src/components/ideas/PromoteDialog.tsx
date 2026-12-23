import { useEffect, useState } from 'react';
import { ideaRuleError, usePromoteIdea, usePromotePreview } from '../../api/ideas';
import { useIdeaAiStatus, usePrepareTicket } from '../../api/ideaAi';
import { useTicketWorkspace } from '../../api/tickets';
import type { Project } from '../../types';
import type { Idea } from '../../types/idea';
import { FooterNote, ModalShell, Spacer, plural } from '../docs/docsShared';
import { useToast } from '../Toast';
import { ProjectSelect } from './TriageDialogs';
import { LineIcon } from '../ui/LineIcon';
import { MarkdownRenderer } from '../MarkdownRenderer';

/** One row of "What comes with it": a tick when it goes to the ticket, an empty box when it stays. */
function CarryRow({ on, label, to }: { on: boolean; label: string; to: string }) {
  return (
    <li className="is-carry-row">
      <span className={`is-tick ${on ? 'is-tick-on' : ''}`} aria-hidden="true">
        {on && <LineIcon name="check" size={11} strokeWidth={2.4} />}
      </span>
      <span>
        <span className="is-carry-label">{label}</span>
        <span className="is-sr">{on ? ' (goes with the ticket)' : ' (stays with the idea)'}</span>
        <span className="is-muted is-carry-to">→ {to}</span>
      </span>
    </li>
  );
}

type Subject = Pick<Idea, 'id' | 'title' | 'projectId' | 'stage'>;

interface Props {
  idea: Subject;
  projects: Project[];
  onClose: () => void;
  onOpenTicket: (id: string) => void;
  onPromoted: (ticketId: string) => void;
  /** Called with the idea's AI-drafted fields once step "Prepare the ticket" is on (see Idea AI). */
  extra?: React.ReactNode;
}

const COLUMNS = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
] as const;

/** How long the answer to the second-ticket question stays off after the question appears. */
const ARM_DELAY_MS = 700;

/** Promote: a preview of the ticket before anything is created. Nothing is written until Create. */
export function PromoteDialog({ idea, projects, onClose, onOpenTicket, onPromoted, extra }: Props) {
  const toast = useToast();
  const promote = usePromoteIdea();
  const [projectId, setProjectId] = useState<string | null>(idea.projectId);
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
  const [workspace, setWorkspace] = useState<'move' | 'copy' | 'leave'>('move');
  const idea_ws = useTicketWorkspace(idea.id).data;
  const wsFiles = idea_ws?.exists ? idea_ws.fileCount : 0;
  const aiStatus = useIdeaAiStatus(idea.projectId).data;
  const prepare = usePrepareTicket();
  const [error, setError] = useState<string | null>(null);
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

  // the first preview fills in the description; the person may then edit it
  useEffect(() => {
    if (p && description === null) setDescription(p.draft.description);
  }, [p, description]);

  const target = projectId ?? p?.projectId ?? null;
  const project = projects.find((x) => x.id === target);
  const blockers = p?.blockers ?? [];
  const notReady = !!p?.notReady;
  const needsProject = blockers.includes('needs_project');
  const stageBlocked = blockers.find((b) => b.startsWith('stage_'));
  const cleanSubs = subs.map((s) => s.trim()).filter(Boolean);
  const canCreate =
    !!p &&
    !p.alreadyPromotedTicket &&
    !stageBlocked &&
    !!target &&
    (!notReady || ack) &&
    (createAs === 'one' || cleanSubs.length > 0);

  /** "Prepare the ticket": the AI drafts the text, acceptance criteria and a split; the person edits before Create. */
  async function draftWithAi() {
    setError(null);
    try {
      const r = await prepare.mutateAsync(idea.id);
      if (r.title) setTitle(r.title);
      const criteria = r.acceptanceCriteria.length
        ? `\n\n### Acceptance criteria\n\n${r.acceptanceCriteria.map((c) => `- [ ] ${c}`).join('\n')}`
        : '';
      if (r.description) setDescription(`${r.description}${criteria}`);
      if (r.subTickets.length) {
        setCreateAs('split');
        setSubs(r.subTickets);
      }
      setAiNote(`Drafted by ${r.member}. Edit what you want before Create.`);
    } catch (e) {
      setError(`${ideaRuleError(e).message} Nothing was changed.`);
    }
  }

  async function create(secondTicket = false) {
    setError(null);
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
      setError(
        rule.code === 'already_promoted'
          ? `This idea already became ${String(rule.extra.ticketId ?? '')}.`
          : rule.message,
      );
    }
  }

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
    if (p.alreadyPromotedTicket) {
      return (
        <div className="is-empty" data-testid="already-promoted">
          <h3>Already a ticket</h3>
          <div>This idea became {p.alreadyPromotedTicket.id}. Open it instead.</div>
          <button
            type="button"
            className="is-btn is-btn-primary"
            style={{ marginTop: 12 }}
            onClick={() => onOpenTicket(p.alreadyPromotedTicket!.id)}
          >
            Open {p.alreadyPromotedTicket.id}
          </button>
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
    return (
      <div className="is-promote">
        <div className="is-promote-form">
          <div className="is-field">
            <span className="is-label">Create as</span>
            <div className="is-radio-row">
              <button
                type="button"
                className="is-choice"
                aria-pressed={createAs === 'one'}
                onClick={() => setCreateAs('one')}
              >
                One ticket
              </button>
              <button
                type="button"
                className="is-choice"
                aria-pressed={createAs === 'split'}
                onClick={() => setCreateAs('split')}
              >
                Ticket with sub-tickets
              </button>
            </div>
          </div>
          <div className="is-field">
            <span className="is-label">Project</span>
            <ProjectSelect value={target} onChange={setProjectId} />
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
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Ticket title"
            />
          </div>
          {aiStatus?.state === 'on' && (
            <div className="is-field">
              <button
                type="button"
                className="is-btn is-btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={draftWithAi}
                disabled={prepare.isPending}
                data-testid="draft-with-ai"
              >
                <span aria-hidden="true">
                  <LineIcon name="sparkle" size={12} />
                </span>{' '}
                {prepare.isPending ? 'Drafting…' : 'Draft with AI'}
              </button>
              {aiNote && <span className="is-muted">{aiNote}</span>}
            </div>
          )}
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
            <div className="is-field">
              <span className="is-label">Sub-tickets (you can rename or remove each)</span>
              {subs.map((s, i) => (
                <div key={i} style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="is-input"
                    value={s}
                    placeholder="Sub-ticket title"
                    aria-label={`Sub-ticket ${i + 1}`}
                    onChange={(e) => setSubs(subs.map((x, k) => (k === i ? e.target.value : x)))}
                  />
                  <button
                    type="button"
                    className="is-btn is-btn-sm"
                    aria-label="Remove"
                    onClick={() => setSubs(subs.length > 1 ? subs.filter((_, k) => k !== i) : [''])}
                  >
                    <LineIcon name="close" size={12} />
                  </button>
                </div>
              ))}
              {subs.length < 10 && (
                <button
                  type="button"
                  className="is-link"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => setSubs([...subs, ''])}
                >
                  + Add a sub-ticket
                </button>
              )}
              <span className="is-muted">The idea links to the parent. The sub-tickets are normal tickets.</span>
            </div>
          )}
          <div className="is-field">
            <div className="is-promote-desc-head">
              <span className="is-label is-grow">Description (built from the idea; you can edit it here)</span>
              <button
                type="button"
                className="is-btn is-btn-sm is-btn-ghost"
                aria-pressed={editingDesc}
                onClick={() => setEditingDesc(!editingDesc)}
                data-testid="description-edit"
              >
                <LineIcon name={editingDesc ? 'eye' : 'edit'} size={13} />
                {editingDesc ? 'Preview' : 'Edit'}
              </button>
            </div>
            {editingDesc ? (
              <textarea
                className="is-textarea"
                rows={10}
                autoFocus
                value={description ?? ''}
                onChange={(e) => setDescription(e.target.value)}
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
                {description?.trim() ? (
                  <MarkdownRenderer docs={target ? { projectId: target } : undefined}>{description}</MarkdownRenderer>
                ) : (
                  <span className="is-muted">No description. Click to write one.</span>
                )}
                <div className="is-muted is-promote-from">
                  From idea {idea.id}
                  {p.draft.demand ? ` · ${p.draft.demand}` : ''}
                </div>
              </div>
            )}
          </div>
          {wsFiles > 0 && (
            <div className="is-field" data-testid="workspace-choice">
              <span className="is-label">
                This idea has a workspace with {wsFiles} {wsFiles === 1 ? 'file' : 'files'}. What should happen to it?
              </span>
              {(
                [
                  [
                    'move',
                    'Move it to the ticket',
                    `The folder becomes the ticket’s workspace. Files are not copied twice.`,
                  ],
                  ['copy', 'Copy it to the ticket', 'The idea keeps its own folder too.'],
                  ['leave', 'Leave it with the idea', 'The ticket gets an empty workspace.'],
                ] as const
              ).map(([v, label, hint]) => (
                <label key={v} className="is-check">
                  <input type="radio" name="ws" checked={workspace === v} onChange={() => setWorkspace(v)} />
                  <span>
                    <b>{label}</b> <span className="is-muted">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {extra}
          {p.draft.checklist.length > 0 && (
            <div className="is-field">
              <span className="is-label">Still to check (becomes the ticket’s checklist)</span>
              {p.draft.checklist.map((c) => (
                <div key={c.assumptionId} className="is-muted">
                  <LineIcon name="square" size={13} /> {c.text}
                  {c.testTicketId ? ` (test ${c.testTicketId})` : ''}
                </div>
              ))}
            </div>
          )}
        </div>
        <aside className="is-promote-side">
          <div className="is-label">What comes with it</div>
          <ul className="is-carry is-carry-ticks">
            <CarryRow on label="Problem and idea text" to="Description" />
            <CarryRow
              on={p.carried.openAssumptions > 0}
              label={`Open assumptions (${p.carried.openAssumptions})`}
              to="Checklist, each with its test ticket"
            />
            <CarryRow
              on={p.carried.validatedAssumptions > 0}
              label={`Validated assumptions (${p.carried.validatedAssumptions})`}
              to="An “Already confirmed” list"
            />
            <CarryRow
              on={p.carried.evidence > 0}
              label={`Evidence (${p.carried.evidence})`}
              to="Stays on the idea; the ticket links to it"
            />
            <CarryRow on label="Sketches and diagrams" to="Go with the description, still editable" />
            <CarryRow
              on={!!p.draft.demand}
              label="Demand"
              to={p.draft.demand ? `A note: “${p.draft.demand}”` : 'Nobody has asked for it yet'}
            />
            <CarryRow
              on={wsFiles > 0 && workspace !== 'leave'}
              label="Workspace folder"
              to={
                wsFiles === 0
                  ? 'No files yet'
                  : workspace === 'move'
                    ? 'Moved to the ticket (you can copy or leave it)'
                    : workspace === 'copy'
                      ? 'Copied to the ticket'
                      : 'Left with the idea'
              }
            />
            <CarryRow
              on={false}
              label={`Research log and activity (${plural(p.carried.logEntries, 'entry', 'entries')})`}
              to="Stay on the idea; the ticket links to them"
            />
            <CarryRow
              on={false}
              label={`Disproved assumptions (${p.carried.disprovedAssumptions})`}
              to="Not copied. Kept on the idea."
            />
          </ul>
          {notReady && (
            <div className="is-banner is-banner-warn" data-testid="not-ready">
              <div>
                <b>Not fully tested.</b> {p.notReady!.highOpen} high-impact{' '}
                {p.notReady!.highOpen === 1 ? 'assumption is' : 'assumptions are'} not validated yet
                {p.readiness.state === 'not_started' ? ' (no assumptions were written)' : ''}. You can promote anyway;
                open ones are carried over as checklist items.
                <label style={{ display: 'flex', gap: 7, alignItems: 'center', marginTop: 8, fontWeight: 600 }}>
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I understand,
                  promote anyway
                </label>
                {!ack && <div className="is-muted">Tick this to turn on Create ticket.</div>}
              </div>
            </div>
          )}
          <p className="is-muted" style={{ marginTop: 10 }}>
            The idea stays where it is. It links to the ticket and follows its status, even when the ticket is in
            another project.
          </p>
        </aside>
      </div>
    );
  })();

  return (
    <ModalShell
      width={820}
      ariaLabel="Promote to ticket"
      title="Promote to ticket"
      subtitle="Preview. Nothing is created until you press Create."
      onClose={onClose}
      zIndex={1250}
      testId="promote-dialog"
      footer={
        <>
          {second ? (
            <FooterNote>
              <span role="alert" data-testid="second-ticket">
                <b>{second.question}</b>
                {second.restorable && ' To take the old one back instead, restore it from the Recycle Bin.'}
              </span>
            </FooterNote>
          ) : error ? (
            <FooterNote>{error}</FooterNote>
          ) : (
            <FooterNote>
              {target
                ? `Creates a ticket in ${project?.name ?? 'the project'} · ${COLUMNS.find((c) => c.id === status)?.label}`
                : 'Choose a project to promote'}
            </FooterNote>
          )}
          <Spacer />
          <button type="button" className="is-btn" onClick={second ? () => setSecond(null) : onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="is-btn is-btn-primary"
            disabled={!canCreate || promote.isPending || (!!second && !armed)}
            onClick={() => create(!!second)}
            data-testid="create-ticket"
          >
            {second ? 'Create second ticket' : 'Create ticket'}
          </button>
        </>
      }
    >
      <div className="is-root" style={{ flex: 'none', background: 'transparent' }}>
        {body}
      </div>
    </ModalShell>
  );
}
