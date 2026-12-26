import { useEffect, useRef, useState } from 'react';
import { ideaRuleError, useIdea, usePromoteIdea, usePromotePreview } from '../../api/ideas';
import { useIdeaAiStatus, usePrepareTicket } from '../../api/ideaAi';
import { useTicketWorkspace } from '../../api/tickets';
import type { Project } from '../../types';
import type { Idea } from '../../types/idea';
import { ModalShell, Spacer } from '../docs/docsShared';
import { useToast } from '../Toast';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { IdeaIcon } from './ideaIcons';
import { pageEvidence } from './pageEvidence';
import {
  CarryList,
  COLUMNS,
  DescriptionField,
  LeaveQuestion,
  NotReady,
  ProjectChoice,
  ProjectField,
  PromoteButtons,
  PromoteClosed,
  PromoteFailed,
  PromoteNote,
  SubTickets,
  subRow,
  TicketFields,
} from './promoteParts';
import type { Column, CreateAs, Failure, TicketPriority, TicketType, WorkspaceChoice } from './promoteParts';
import { replaceProse, splitDescription, withNotesOf, withoutCriteria } from './promoteDescription';
import { linkOutsidePictures } from '../../utils/outsidePictures';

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

/** How long the answer to the second-ticket question stays off after the question appears. */
const ARM_DELAY_MS = 700;

/** What the evidence of the idea brings to the ticket, from its assumptions and from its page. */
function evidenceOf(assumptions: Idea['assumptions'], body: string) {
  const pieces = assumptions.flatMap((a) => a.evidence);
  const placed = pageEvidence(body);
  const onPage = (kinds: string[]) => placed.some((e) => kinds.includes(e.kind));
  const kept = (kinds: string[]) => pieces.some((e) => kinds.includes(e.kind));
  return {
    drawn: kept(['sketch', 'diagram']) || onPage(['sketch', 'canvas', 'diagram']),
    attached: kept(['file', 'link']) || onPage(['picture', 'link']),
    written: kept(['comment', 'note', 'ticket']),
  };
}

/** The "Acceptance criteria" section of an AI draft, or nothing. */
function criteriaSection(criteria: string[]) {
  if (criteria.length === 0) return '';
  const items = criteria.map((c) => `- [ ] ${linkOutsidePictures(c)}`).join('\n');
  return `\n\n### Acceptance criteria\n\n${items}`;
}

/** Returns what to say after Create failed for no reason the dialog has a place for. */
function failureOf(rule: ReturnType<typeof ideaRuleError>, error: unknown): Failure {
  if (!rule.status) return { kind: 'lost', late: ((error as Error).message ?? '').startsWith('timeout of') };
  // a broken server says nothing a person can act on; a rule that stopped the request does
  return { kind: 'failed', why: rule.status < 500 ? rule.message : null };
}

/** The footer's line about what Create will make. */
function createNote(target: string | null, nothingSplit: boolean, projectName: string | undefined, column?: string) {
  if (!target) return 'Choose a project to promote';
  if (nothingSplit) return 'Name at least one sub-ticket';
  return `Creates a ticket in ${projectName ?? 'the project'} · ${column}`;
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

  const [createAs, setCreateAs] = useState<CreateAs>('one');
  const [title, setTitle] = useState(idea.title);
  const [type, setType] = useState<TicketType>('feature');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [status, setStatus] = useState<Column>('backlog');
  const [description, setDescription] = useState<string | null>(null);
  const [editingDesc, setEditingDesc] = useState(false);
  const [subs, setSubs] = useState(() => [subRow('')]);
  const [ack, setAck] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  // a model wrote some of the text: its preview draws no picture from another host
  const [drafted, setDrafted] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceChoice>('move');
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
  const cleanSubs = subs.map((s) => s.text.trim()).filter(Boolean);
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
      const criteria = criteriaSection(r.acceptanceCriteria);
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
        setSubs(r.subTickets.map(subRow));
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
      createRefused(e);
    }
  }

  /** Says why Create made no ticket. */
  function createRefused(e: unknown) {
    const rule = ideaRuleError(e);
    if (rule.code === 'second_ticket') {
      setSecond({ question: rule.message, restorable: rule.message.includes('can still be restored') });
      return;
    }
    // the preview was built before this happened: it is read again
    if (rule.code === 'already_promoted' || rule.code === 'not_ready') void preview.refetch();
    // an error body keeps the server's own names: only answers are turned into camelCase
    if (rule.code === 'already_promoted') {
      const id = rule.extra.ticket_id;
      setBecame(typeof id === 'string' || typeof id === 'number' ? String(id) : '');
    } else if (rule.code === 'read_only') setRefused(true);
    else setFailure(failureOf(rule, e));
  }

  /** Another project than the idea's is taken on "Continue" only. */
  const pickProject = (picked: string | null) => {
    if (idea.projectId && picked && picked !== idea.projectId) setElsewhere(picked);
    else setProjectId(picked);
  };
  const markTyped = () => {
    typed.current = true;
  };
  // a ticket being created is created whatever is pressed, so the dialog waits for it (Cancel is off too)
  const askToClose = () => {
    if (promote.isPending) return;
    // Esc also reaches this dialog from the small one over it: only that one closes
    if (elsewhere) setElsewhere(null);
    else if (leaving) setLeaving(false);
    else if (closed || !typed.current) onClose();
    else setLeaving(true);
  };

  const assumptions = full?.assumptions ?? [];
  const highOpen = assumptions.filter((a) => a.impact === 'high' && a.state !== 'validated');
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
    if (closed || stageBlocked) {
      return (
        <PromoteClosed
          openAlready={openAlready}
          refused={refused}
          stageBlocked={stageBlocked}
          onOpenTicket={onOpenTicket}
        />
      );
    }
    return (
      <div className="is-promote">
        <div className="is-promote-form">
          <div className="is-field">
            <span className="is-label">Create as</span>
            <fieldset className="is-group is-promote-seg" aria-label="Create as">
              <button type="button" aria-pressed={createAs === 'one'} onClick={() => setCreateAs('one')}>
                One ticket
              </button>
              <button type="button" aria-pressed={createAs === 'split'} onClick={() => setCreateAs('split')}>
                Ticket with sub-tickets
              </button>
            </fieldset>
          </div>
          <ProjectField
            projects={projects}
            ideaProjectId={idea.projectId}
            target={target}
            needsProject={needsProject}
            onPick={pickProject}
          />
          <div className="is-field">
            <span className="is-label">Title</span>
            <input
              className="is-input"
              value={title}
              onChange={(e) => {
                markTyped();
                setTitle(e.target.value);
              }}
              aria-label="Ticket title"
            />
          </div>
          <TicketFields
            type={type}
            onType={setType}
            priority={priority}
            onPriority={setPriority}
            status={status}
            onStatus={setStatus}
          />
          {createAs === 'split' && (
            <SubTickets parent={title.trim() || idea.title} subs={subs} onSubs={setSubs} onTyped={markTyped} />
          )}
          <DescriptionField
            editing={editingDesc}
            onEditing={setEditingDesc}
            value={description}
            onChange={(value) => {
              markTyped();
              setDescription(value);
            }}
            parts={parts}
            markdown={markdown}
            checklist={p.draft.checklist}
            aiNote={aiNote}
            error={error}
            aiOn={aiStatus?.state === 'on'}
            drafting={prepare.isPending}
            onDraft={draftWithAi}
          />
        </div>
        <aside className="is-promote-side">
          <div className="is-promote-side-in">
            <div className="is-promote-side-title">What comes with it</div>
            <CarryList
              carried={p.carried}
              demand={p.draft.demand}
              {...evidenceOf(assumptions, full?.body ?? '')}
              wsFiles={wsFiles}
              workspace={workspace}
              onWorkspace={setWorkspace}
              choosing={choosingWs}
              onChoosing={setChoosingWs}
            />
            {notReady && (
              <NotReady
                highOpen={highOpen}
                readiness={p.readiness.state}
                canTest={assumptions.length > 0}
                onTestFirst={onTestFirst}
                ack={ack}
                onAck={setAck}
              />
            )}
            <p className="is-promote-note">
              The idea stays where it is. It links to the ticket and follows its status, even when the ticket is in
              another project.
            </p>
          </div>
        </aside>
        {failure && (
          <PromoteFailed
            failure={failure}
            retryRef={retryRef}
            disabled={!canCreate || promote.isPending}
            onRetry={() => create()}
          />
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
      onClose={askToClose}
      zIndex={1250}
      testId="promote-dialog"
      footer={
        leaving ? (
          <LeaveQuestion onStay={() => setLeaving(false)} onClose={onClose} />
        ) : (
          <>
            {!closed && (
              <PromoteNote
                second={second}
                create={createNote(target, createAs === 'split' && !cleanSubs.length, project?.name, column)}
              />
            )}
            <Spacer />
            <PromoteButtons
              cancelRef={cancelRef}
              closed={closed}
              asking={!!second}
              armed={armed}
              pending={promote.isPending}
              canCreate={canCreate}
              onBack={() => setSecond(null)}
              onClose={onClose}
              onCreate={create}
            />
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
