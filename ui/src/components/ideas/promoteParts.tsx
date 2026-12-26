/** The pieces of the Promote dialog (PromoteDialog): each draws one block; the dialog keeps the state. */
import { useState } from 'react';
import type { Project } from '../../types';
import type { PromotePreview } from '../../types/idea';
import { ModalShell, Spacer, FooterNote } from '../docs/docsShared';
import { LineIcon } from '../ui/LineIcon';
import { StateCard } from './ideaShared';
import { IdeaIcon } from './ideaIcons';
import { focusOnMount } from './focusOnMount';
import type { splitDescription } from './promoteDescription';

export type CreateAs = 'one' | 'split';
export type TicketType = 'bug' | 'feature' | 'task' | 'chore';
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical';
export type WorkspaceChoice = 'move' | 'copy' | 'leave';

export const COLUMNS = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
] as const;
export type Column = (typeof COLUMNS)[number]['id'];

/** Why Create did not make a ticket: the server refused or broke (`failed`), or nothing answered (`lost`). */
export type Failure = { kind: 'failed'; why: string | null } | { kind: 'lost'; late: boolean };

/** One sub-ticket of the split. `key` stays with the row while rows above it are removed. */
export interface SubRow {
  key: number;
  text: string;
}
let rowsMade = 0;
/** Returns a new sub-ticket row holding `text`. */
export const subRow = (text: string): SubRow => ({ key: ++rowsMade, text });

/** What happens to the idea's workspace folder, as the choice and as the row says it. */
const WORKSPACE = [
  ['move', 'Move it to the ticket', 'The folder becomes the ticket’s workspace. Files are not copied twice.'],
  ['copy', 'Copy it to the ticket', 'The idea keeps its own folder too.'],
  ['leave', 'Leave it with the idea', 'The ticket gets an empty workspace.'],
] as const;
const WORKSPACE_SAYS: Record<WorkspaceChoice, string> = {
  move: 'Moved to the ticket',
  copy: 'Copied to the ticket',
  leave: 'Left with the idea',
};

/** The words of one choice of the workspace question. */
function choiceText(label: string, hint: string) {
  return (
    <>
      <b>{label}</b> <span className="is-muted">{hint}</span>
    </>
  );
}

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

/** The small dialog that picks the project of the ticket (design/images/idea-promote-migration/12). */
export function ProjectChoice({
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
            ref={focusOnMount}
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

/** What is shown in place of the preview when no ticket can be created from the idea. */
export function PromoteClosed({
  openAlready,
  refused,
  stageBlocked,
  onOpenTicket,
}: {
  /** The ticket the idea already became. */
  openAlready: string | null | undefined;
  refused: boolean;
  stageBlocked: string | undefined;
  onOpenTicket: (id: string) => void;
}) {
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
  return (
    <div className="is-empty">
      <h3>Not now</h3>
      <div>
        An idea that is {stageBlocked?.replace('stage_', '')} cannot be promoted. Bring it back to Exploring first.
      </div>
    </div>
  );
}

/** The project of the ticket, and what picking another one than the idea's means. */
export function ProjectField({
  projects,
  ideaProjectId,
  target,
  needsProject,
  onPick,
}: {
  projects: Project[];
  ideaProjectId: string | null;
  target: string | null;
  needsProject: boolean;
  onPick: (projectId: string | null) => void;
}) {
  const project = projects.find((x) => x.id === target);
  const own = !!ideaProjectId && target === ideaProjectId;
  return (
    <div className="is-field">
      <span className="is-label">Project</span>
      <span className={`is-promote-project ${own ? 'is-promote-project-own' : ''}`}>
        <select
          className="is-select"
          value={target ?? ''}
          onChange={(e) => onPick(e.target.value || null)}
          aria-label="Project"
        >
          {/* taking the choice back would drop the dialog, and what was typed in it, for the small one */}
          {!target && <option value="">Choose a project…</option>}
          {projects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id === ideaProjectId ? `${x.name} (the idea’s project)` : x.name}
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
      {ideaProjectId && target && target !== ideaProjectId && (
        <span className="is-muted">
          The idea stays in its project. The ticket is created in {project?.name}; people outside it see only the key.
        </span>
      )}
    </div>
  );
}

const capitalised = (word: string) => word[0].toUpperCase() + word.slice(1);

/** The type, priority and column of the ticket. */
export function TicketFields({
  type,
  onType,
  priority,
  onPriority,
  status,
  onStatus,
}: {
  type: TicketType;
  onType: (type: TicketType) => void;
  priority: TicketPriority;
  onPriority: (priority: TicketPriority) => void;
  status: Column;
  onStatus: (status: Column) => void;
}) {
  return (
    <div className="is-promote-row">
      <label className="is-field">
        <span className="is-label">Type</span>
        <select className="is-select" value={type} onChange={(e) => onType(e.target.value as TicketType)}>
          {['feature', 'task', 'bug', 'chore'].map((t) => (
            <option key={t} value={t}>
              {capitalised(t)}
            </option>
          ))}
        </select>
      </label>
      <label className="is-field">
        <span className="is-label">Priority</span>
        <select className="is-select" value={priority} onChange={(e) => onPriority(e.target.value as TicketPriority)}>
          {['low', 'medium', 'high', 'critical'].map((t) => (
            <option key={t} value={t}>
              {capitalised(t)}
            </option>
          ))}
        </select>
      </label>
      <label className="is-field">
        <span className="is-label">Column</span>
        <select className="is-select" value={status} onChange={(e) => onStatus(e.target.value as Column)}>
          {COLUMNS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** The sub-tickets of a split: each can be renamed or removed, and more added. */
export function SubTickets({
  parent,
  subs,
  onSubs,
  onTyped,
}: {
  parent: string;
  subs: SubRow[];
  onSubs: (subs: SubRow[]) => void;
  onTyped: () => void;
}) {
  return (
    <div className="is-field" data-testid="split">
      <span className="is-label">Suggested split (you can rename or remove each):</span>
      <div className="is-split-parent">
        <IdeaIcon name="flag" size={13} color="#2E6F40" />
        <span>Parent: {parent}</span>
      </div>
      {subs.map((s, i) => (
        <div key={s.key} className="is-split-row">
          <input
            className="is-input"
            value={s.text}
            placeholder="Sub-ticket title"
            aria-label={`Sub-ticket ${i + 1}`}
            onChange={(e) => {
              onTyped();
              onSubs(subs.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)));
            }}
          />
          <button
            type="button"
            className="is-btn is-btn-sm is-btn-ghost"
            aria-label={`Remove sub-ticket ${i + 1}`}
            onClick={(e) => {
              const list = e.currentTarget.closest('[data-testid="split"]');
              onSubs(subs.length > 1 ? subs.filter((_, k) => k !== i) : [{ ...s, text: '' }]);
              // the row the focus was in is gone: go to the one that took its place, once it has its new number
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
        <button type="button" className="is-link is-split-add" onClick={() => onSubs([...subs, subRow('')])}>
          + Add a sub-ticket
        </button>
      )}
      <span className="is-muted">The idea links to the parent. The sub-tickets are normal tickets.</span>
    </div>
  );
}

/** The description of the ticket: a preview that turns into a textarea on a click. */
export function DescriptionField({
  editing,
  onEditing,
  value,
  onChange,
  parts,
  markdown,
  checklist,
  aiNote,
  error,
  aiOn,
  drafting,
  onDraft,
}: {
  editing: boolean;
  onEditing: (editing: boolean) => void;
  value: string | null;
  onChange: (value: string) => void;
  parts: ReturnType<typeof splitDescription>;
  markdown: (text: string) => React.ReactNode;
  checklist: PromotePreview['draft']['checklist'];
  aiNote: string | null;
  error: string | null;
  aiOn: boolean;
  drafting: boolean;
  onDraft: () => void;
}) {
  return (
    <div className="is-field">
      <div className="is-promote-desc-head">
        <span className="is-label is-grow">Description (built from the idea; you can edit it here)</span>
        {editing && (
          <button
            type="button"
            className="is-btn is-btn-sm"
            onClick={() => onEditing(false)}
            data-testid="description-done"
          >
            <LineIcon name="eye" size={13} />
            Preview
          </button>
        )}
        {aiOn && (
          <button
            type="button"
            className="is-btn is-btn-sm is-btn-draft"
            onClick={onDraft}
            disabled={drafting}
            data-testid="draft-with-ai"
          >
            <LineIcon name="sparkle" size={12} />
            {drafting ? 'Drafting…' : 'Draft with AI'}
          </button>
        )}
      </div>
      {aiNote && <span className="is-muted">{aiNote}</span>}
      {error && (
        <span className="is-promote-error" role="alert">
          {error}
        </span>
      )}
      {editing ? (
        <textarea
          className="is-textarea"
          rows={14}
          ref={focusOnMount}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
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
            onEditing(true);
          }}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onEditing(true);
            }
          }}
        >
          {parts.prose && markdown(parts.prose)}
          {parts.confirmed && <div className="is-promote-confirmed">{markdown(parts.confirmed)}</div>}
          {checklist.length > 0 && (
            <div className="is-promote-check" data-testid="still-to-check">
              <h3>Still to check</h3>
              {checklist.map((c) => (
                <div key={c.assumptionId}>
                  ☐ {c.text}
                  {c.testTicketId && <span className="is-muted"> (test {c.testTicketId})</span>}
                </div>
              ))}
            </div>
          )}
          {parts.rest && markdown(parts.rest)}
          {!value?.trim() && <span className="is-muted">No description. Click to write one.</span>}
          {parts.from && <div className="is-muted is-promote-from">{parts.from}</div>}
        </div>
      )}
    </div>
  );
}

/** Where the files, links and pictures of the evidence go. */
function evidenceGoesTo(attached: boolean, written: boolean) {
  if (attached) return 'Attachments and links';
  return written ? 'Notes and comments, in the description' : 'None yet';
}

/** "What comes with it": the rows of the side panel, with the question about the idea's workspace folder. */
export function CarryList({
  carried,
  demand,
  attached,
  written,
  drawn,
  wsFiles,
  workspace,
  onWorkspace,
  choosing,
  onChoosing,
}: {
  carried: PromotePreview['carried'];
  demand: PromotePreview['draft']['demand'];
  attached: boolean;
  written: boolean;
  drawn: boolean;
  wsFiles: number;
  workspace: WorkspaceChoice;
  onWorkspace: (choice: WorkspaceChoice) => void;
  choosing: boolean;
  onChoosing: (choosing: boolean) => void;
}) {
  return (
    <ul className="is-carry">
      <CarryRow on label="Problem and idea text" to="Description" />
      <CarryRow on={carried.openAssumptions > 0} label="Open assumptions" to="Checklist, each with its test ticket" />
      <CarryRow on={carried.validatedAssumptions > 0} label="Validated assumptions" to="An “Already confirmed” list" />
      <CarryRow
        on={attached || written}
        label="Evidence: files, links, pictures"
        to={evidenceGoesTo(attached, written)}
      />
      <CarryRow on={drawn} label="Sketches and diagrams" to={drawn ? 'Attached, still editable' : 'None yet'} />
      <CarryRow on={!!demand} label="Demand" to={demand ? `A note: “${demand}”` : 'Nobody has asked for it yet'} />
      <CarryRow
        on={wsFiles > 0 && workspace !== 'leave'}
        label="Workspace folder"
        to={
          wsFiles === 0 ? (
            'No files yet'
          ) : (
            <>
              {WORKSPACE_SAYS[workspace]} {'('}
              <button type="button" className="is-link" aria-expanded={choosing} onClick={() => onChoosing(!choosing)}>
                {workspace === 'move' ? 'you can copy or leave it' : 'change'}
              </button>
              {')'}
            </>
          )
        }
      >
        {wsFiles > 0 && choosing && (
          <fieldset className="is-ws-choice" data-testid="workspace-choice">
            <legend className="is-muted">
              This idea has a workspace with {wsFiles} {wsFiles === 1 ? 'file' : 'files'}. What should happen to it?
            </legend>
            {WORKSPACE.map(([v, label, hint]) => (
              <label key={v}>
                <input type="radio" name="ws" checked={workspace === v} onChange={() => onWorkspace(v)} />
                <span>{choiceText(label, hint)}</span>
              </label>
            ))}
          </fieldset>
        )}
      </CarryRow>
      <CarryRow on={false} label="Research log and activity" to="Stay on the idea; the ticket links to them" />
      <CarryRow on={false} label="Disproved assumptions" to="Not copied. Kept on the idea." />
    </ul>
  );
}

/** What the warning of an idea that is not ready says about its assumptions. */
function notReadyText(highOpen: { state: string }[], readiness: string) {
  if (highOpen.length === 0) {
    return readiness === 'not_started'
      ? 'No assumptions were written for this idea. You can promote anyway.'
      : 'Not every assumption is validated yet. You can promote anyway; open ones are carried over as checklist items.';
  }
  const inState = (state: string) => highOpen.filter((a) => a.state === state).length;
  const split = ['testing', 'untested', 'disproved']
    .filter((state) => inState(state) > 0)
    .map((state) => `${inState(state)} ${state}`)
    .join(', ');
  const one = highOpen.length === 1;
  let carried = one ? 'it is' : 'they are';
  if (inState('disproved')) carried = 'open ones are';
  return `${highOpen.length} high-impact ${one ? 'assumption is' : 'assumptions are'} not validated yet (${split}). You can promote anyway; ${carried} carried over as checklist items.`;
}

/** "Not fully tested": the warning, and the tick that turns Create ticket on. */
export function NotReady({
  highOpen,
  readiness,
  canTest,
  onTestFirst,
  ack,
  onAck,
}: {
  highOpen: { state: string }[];
  readiness: string;
  /** The idea has assumptions to go back to. */
  canTest: boolean;
  onTestFirst: () => void;
  ack: boolean;
  onAck: (ack: boolean) => void;
}) {
  return (
    <div className="is-promote-warn" data-testid="not-ready">
      <div className="is-scard is-scard-warn">
        <span className="is-scard-icon">
          <LineIcon name="warning" size={16} />
        </span>
        <div className="is-scard-main">
          <span className="is-scard-title">Not fully tested</span>
          <div className="is-scard-body">{notReadyText(highOpen, readiness)}</div>
          {canTest && (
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
          onChange={(e) => onAck(e.target.checked)}
          aria-label="I understand, promote anyway"
        />
        <span>
          {'I understand, promote anyway'}
          <span className="is-muted">Tick this to turn on Create ticket.</span>
        </span>
      </label>
    </div>
  );
}

/** What is said when nothing answered Create; `late` when the request timed out. */
function lostText(late: boolean) {
  return `The server did not answer${late ? ' in time' : ''}. It may or may not have been done: look before trying again. Your edits in the dialog are kept, and a second ticket is never made without asking.`;
}

/** The card under the preview when Create did not make a ticket. */
export function PromoteFailed({
  failure,
  retryRef,
  disabled,
  onRetry,
}: {
  failure: Failure;
  retryRef: React.RefObject<HTMLButtonElement>;
  disabled: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="is-promote-failed">
      <StateCard
        tone="risk"
        icon="warning"
        role="alert"
        testId="promote-failed"
        title={failure.kind === 'lost' ? 'No answer from the server' : 'Could not create the ticket'}
        actions={
          <button ref={retryRef} type="button" className="is-btn is-btn-sm" disabled={disabled} onClick={onRetry}>
            <LineIcon name="refresh" size={13} />
            Try again
          </button>
        }
      >
        {failure.kind === 'lost' ? (
          lostText(failure.late)
        ) : (
          <>
            Nothing was changed. Your edits in the dialog are kept.
            {failure.why && <div>{failure.why}</div>}
          </>
        )}
      </StateCard>
    </div>
  );
}

/** The footer while the dialog asks whether to close and lose what was changed. */
export function LeaveQuestion({ onStay, onClose }: { onStay: () => void; onClose: () => void }) {
  return (
    <div className="is-qa-leave" role="alert">
      <span>Close without creating a ticket? What you changed here is not kept.</span>
      <Spacer />
      <button type="button" className="is-btn" ref={focusOnMount} onClick={onStay}>
        Keep editing
      </button>
      <button type="button" className="is-btn" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

/** Cancel, and the button that creates the ticket or answers yes to the server's question about a second one. */
export function PromoteButtons({
  cancelRef,
  closed,
  asking,
  armed,
  pending,
  canCreate,
  onBack,
  onClose,
  onCreate,
}: {
  cancelRef: React.RefObject<HTMLButtonElement>;
  /** Nothing can be created any more. */
  closed: boolean;
  /** The server asked about a second ticket. */
  asking: boolean;
  /** The yes to that question may be pressed. */
  armed: boolean;
  pending: boolean;
  canCreate: boolean;
  onBack: () => void;
  onClose: () => void;
  onCreate: (secondTicket: boolean) => void;
}) {
  return (
    <>
      <button
        ref={cancelRef}
        type="button"
        className="is-btn"
        // once Create is on its way there is nothing left to cancel
        disabled={pending}
        onClick={asking ? onBack : onClose}
      >
        {closed ? 'Close' : 'Cancel'}
      </button>
      {!closed && (
        <button
          type="button"
          className="is-btn is-btn-primary is-promote-create"
          disabled={!canCreate || pending || (asking && !armed)}
          onClick={() => onCreate(asking)}
          data-testid="create-ticket"
        >
          <IdeaIcon name="rocket" size={14} />
          {asking ? 'Create second ticket' : 'Create ticket'}
        </button>
      )}
    </>
  );
}

/** The left of the footer: the server's question about a second ticket, or what Create will do. */
export function PromoteNote({
  second,
  create,
}: {
  second: { question: string; restorable: boolean } | null;
  create: string;
}) {
  if (!second) return <FooterNote>{create}</FooterNote>;
  return (
    <FooterNote>
      <span role="alert" data-testid="second-ticket">
        <b>{second.question}</b>
        {second.restorable && ' To take the old one back instead, restore it from the Recycle Bin.'}
      </span>
    </FooterNote>
  );
}
