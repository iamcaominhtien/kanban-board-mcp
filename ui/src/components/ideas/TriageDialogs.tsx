import { useMemo, useRef, useState, type ReactNode, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ideaRuleError,
  useIdea,
  useIdeaList,
  useMergeIdea,
  useMoveIdea,
  useSetIdeaProject,
  useSimilar,
  useTagSuggestions,
} from '../../api/ideas';
import { useProjects } from '../../api/projects';
import type { ArchiveReason, Idea, IdeaStage } from '../../types/idea';
import { ARCHIVE_REASON_LABELS, STAGE_LABELS } from '../../types/idea';
import { FooterNote, ModalShell, Spacer } from '../docs/docsShared';
import { focusOnMount } from './focusOnMount';
import { dateIn, shortDate } from './ideaShared';
import { useProjectRights } from './ideaRights';
import type { Undoable } from './ideaUndo';
import { LineIcon } from '../ui/LineIcon';
import { MenuSelect, type MenuOption } from '../ui/MenuSelect';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';
import { keptKey, readShapeTurns, useIdeaAiStatus } from '../../api/ideaAi';
import { useSuggestOnKeep } from './IdeaAiPanel';
import { hasUnsavedEdits } from './ShapeDrafts';

type Subject = Pick<Idea, 'id' | 'title' | 'projectId' | 'tags' | 'body' | 'description' | 'stage'>;

interface DialogProps {
  idea: Subject;
  onClose: () => void;
  /** Called after the server accepted the decision, with what it takes to undo it. */
  onDone: (done: Undoable) => void;
}

/** What undoes the move the server just answered with. */
function moved(did: 'Keep' | 'Park' | 'Archive', message: string, idea: Subject, answer: Idea): Undoable {
  return {
    kind: 'move',
    did,
    message,
    ideas: [{ id: idea.id, title: idea.title, at: answer.stageChangedAt }],
    when: Date.now(),
  };
}

/**
 * Why a decision was refused. Somebody else moving the idea ends the dialog: it names the idea, and the button that
 * decides goes off.
 */
function useRefusal(title: string) {
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const refuse = (e: unknown) => {
    const { code, message } = ideaRuleError(e);
    const gone = code === 'moved_since';
    setOver(gone);
    const named = message.replace(/^It\b/, `“${title}”`);
    setError(gone ? `${named}. Nothing was changed.` : message);
  };
  return { error, over, setError, refuse };
}

/**
 * The frame of the four decisions (design/images/idea-capture-triage/06): the question, its fields, Cancel and the
 * decision. Enter decides from anywhere but another button, a list or a note, so a decision needs no mouse.
 */
function DecisionDialog({
  title,
  subtitle,
  action,
  icon,
  danger,
  disabled,
  ownFocus,
  typed,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  /** The word on the button that decides. */
  action: string;
  icon?: IdeaIconName;
  danger?: boolean;
  disabled: boolean;
  /** The dialog has a field that takes the focus when it opens; otherwise the deciding button does, so Enter decides. */
  ownFocus?: boolean;
  /** Text the person wrote in the dialog: Escape or a click outside then asks before throwing it away. */
  typed?: string;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [leaving, setLeaving] = useState(false);
  // a reload, or Back out of the app, asks as well while a note is typed
  useEffect(() => {
    if (!typed?.trim()) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [typed]);
  const body = useRef<HTMLDivElement>(null);
  const stay = () => {
    setLeaving(false);
    body.current?.querySelector<HTMLElement>('input.is-input:not([type="date"]), textarea')?.focus();
  };
  // Esc or a click outside is easily a slip: a typed note is not thrown away without asking. Cancel says it outright
  const dismiss = () => {
    if (leaving) stay();
    else if (typed?.trim()) setLeaving(true);
    else onClose();
  };
  return (
    <ModalShell
      width={360}
      ariaLabel={title}
      title={title}
      subtitle={subtitle}
      onClose={dismiss}
      plain
      trapFocus
      footer={
        leaving ? (
          <div className="is-qa-leave is-leave-stack" role="alert">
            <span>Close without deciding? What you wrote is not kept.</span>
            <button type="button" className="is-btn" ref={focusOnMount} onClick={stay}>
              Keep writing
            </button>
            <button type="button" className="is-btn" onClick={onClose}>
              Leave
            </button>
          </div>
        ) : (
          <>
            <Spacer />
            <button type="button" className="is-btn is-btn-md" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={`is-btn is-btn-md ${danger ? 'is-btn-danger-solid' : 'is-btn-primary'}`}
              onClick={onSubmit}
              // the Enter that opened the dialog, still held down, must not decide too
              onKeyDown={(e) => e.repeat && e.preventDefault()}
              disabled={disabled}
              ref={ownFocus ? undefined : focusOnMount}
            >
              {icon && <IdeaIcon name={icon} size={13} strokeWidth={2} />}
              {action}
            </button>
          </>
        )
      }
    >
      <div
        ref={body}
        className="is-root is-dlg-body is-decide"
        // the keys of the fields inside bubble to here; the box itself is nothing to operate
        role="none"
        onKeyDown={(e) => {
          const t = e.target as HTMLElement;
          // a pill already picked has nothing left to do with Enter
          const picked = t.getAttribute('aria-pressed') === 'true' || t.getAttribute('aria-checked') === 'true';
          if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing || e.repeat) return;
          if (/^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'BUTTON' && !picked)) return;
          e.preventDefault();
          if (!disabled) onSubmit();
        }}
      >
        {children}
        {error && (
          <span className="is-decide-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </ModalShell>
  );
}

/** The select that picks a project, or "No project". */
export function ProjectSelect({
  value,
  onChange,
  autoFocus,
  noneLabel = 'No project',
  label = 'Project',
  dot,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  autoFocus?: boolean;
  /** Draws the project's colour before its name and leaves out the key, as the Keep dialog does. */
  dot?: boolean;
  /** What the empty choice reads ("Choose a project…" where one has to be picked). */
  noneLabel?: string;
  /** The field's accessible name. */
  label?: string;
}) {
  const { data: projects = [] } = useProjects();
  const select = (
    <select
      className="is-select"
      ref={autoFocus ? focusOnMount : undefined}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label={label}
      style={{ width: '100%' }}
    >
      <option value="">{noneLabel}</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {dot ? p.name : `${p.name} (${p.prefix})`}
        </option>
      ))}
    </select>
  );
  if (!dot) return select;
  const color = projects.find((p) => p.id === value)?.color;
  return (
    <span className={`is-project-field ${color ? 'is-project-field-dot' : ''}`}>
      {color && <span className="is-dot" style={{ background: color }} />}
      {select}
      <LineIcon name="chevronDown" size={13} />
    </span>
  );
}

/** The server's own words for a refused move into a view-only project, and the caution that says the same. */
const VIEW_ONLY_MOVE = 'You can only view that project: after the move you cannot change this idea, or move it back.';

/**
 * Asks before an idea changes project: "Move this idea" for one that has a project (what the AI made for the old one
 * is cleared), "Choose a project" for one that has none. The idea moves only on the last button.
 * @param props.to - The project picked before the dialog opened, if any (null: "No project").
 */
export function IdeaProjectDialog({
  idea,
  to,
  onClose,
}: {
  idea: Pick<Idea, 'id' | 'projectId'>;
  to: string | null;
  onClose: () => void;
}) {
  const setProject = useSetIdeaProject();
  const qc = useQueryClient();
  const [picked, setPicked] = useState(to);
  const [error, setError] = useState<string | null>(null);
  const first = idea.projectId === null;
  // said before the move: afterwards the person could not move it back
  const rights = useProjectRights(picked);
  // the server says so when this window's list of members is behind: the next press is the yes, for that project only
  const [refused, setRefused] = useState<string | null>(null);
  const cannotEdit = picked !== idea.projectId && (!rights.write || (!!picked && picked === refused));
  const unsaved = !first && readShapeTurns(qc, idea.id).some(hasUnsavedEdits);

  async function submit() {
    setError(null);
    try {
      await setProject.mutateAsync({ id: idea.id, projectId: picked, acceptViewOnly: cannotEdit || undefined });
      // the server clears its advice; the drafts waiting for Shape with AI are only in this window
      if (!first) qc.removeQueries({ queryKey: keptKey(idea.id) });
      onClose();
    } catch (e) {
      const rule = ideaRuleError(e);
      if (rule.code === 'view_only_project') setRefused(picked);
      setError(rule.message);
    }
  }

  const title = first ? 'Choose a project' : 'Move this idea';
  const moves = 'Its page, assumptions, evidence and history move with it.';
  let subtitle = unsaved
    ? `${moves} The Shape with AI drafts do not: add the ones you edited first, or they are lost.`
    : moves;
  if (first) subtitle = 'This idea does not belong to a project yet.';
  return (
    <ModalShell
      width={400}
      ariaLabel={title}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      trapFocus
      footer={
        <>
          {/* a reason the caution above already gives is not said a second time */}
          {error && !(cannotEdit && error === VIEW_ONLY_MOVE) && <FooterNote>{error}</FooterNote>}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="is-btn is-btn-primary"
            onClick={submit}
            disabled={setProject.isPending || picked === idea.projectId}
          >
            {first ? 'Choose' : 'Move idea'}
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
        <div className="is-field">
          <span className="is-dlg-label">{first ? 'Project' : 'To'}</span>
          <ProjectSelect
            autoFocus
            value={picked}
            onChange={(project) => {
              setPicked(project);
              setError(null); // what was refused was about the other project
            }}
            label={first ? 'Project' : 'To'}
            noneLabel={first ? 'Choose a project…' : undefined}
          />
        </div>
        {cannotEdit && (
          <span role="alert" className="is-dlg-caution">
            {VIEW_ONLY_MOVE}
          </span>
        )}
        <span className="is-muted">
          {first
            ? 'Its page, assumptions and evidence stay as they are.'
            : 'Links to tickets in the old project keep working. AI suggestions and drafts made for the old project are cleared.'}
        </span>
      </div>
    </ModalShell>
  );
}

const NO_PROJECT = '__none';

/** The project as a rounded pill with its colour dot ("● Kanban Board ⌄"), or "No project". */
export function ProjectPill({
  value,
  onChange,
  plain,
  disabled,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Shows the project without letting it change. */
  disabled?: boolean;
  /** Text with a chevron, no outline (the Details card of the idea page). */
  plain?: boolean;
}) {
  const { data: projects = [] } = useProjects();
  const options: MenuOption<string>[] = [
    ...projects.map((p) => ({
      value: p.id,
      label: p.name,
      icon: <span className="is-dot" style={{ background: p.color }} />,
      hint: p.prefix,
    })),
    { value: NO_PROJECT, label: 'No project', icon: <IdeaIcon name="inbox" size={13} /> },
  ];
  const current = projects.find((p) => p.id === value);
  return (
    <MenuSelect
      icon={current ? <span className="is-dot" style={{ background: current.color }} /> : undefined}
      value={value ?? NO_PROJECT}
      options={options}
      onChange={(v) => onChange(v === NO_PROJECT ? null : v)}
      label="Project"
      disabled={disabled}
      variant="chip"
      testId="project-pill"
      menuWidth={240}
      className={plain ? 'is-project-pill is-project-pill-plain' : 'is-project-pill'}
    />
  );
}

/** How many suggested tags fit on the one line of Quick idea. */
const BARE_HINTS = 3;

/** Tag editor: a row of chips with an input that adds on Enter or comma. */
export function TagInput({
  tags,
  onChange,
  suggestions = [],
  bare,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  /** Chips, a few suggested ones and "+ tag" on one line, without the field's box (Quick idea). */
  bare?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const t = raw.trim().toLowerCase();
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setDraft('');
  };
  const hinted = suggestions
    .filter((s) => !tags.includes(s))
    .slice(0, bare ? BARE_HINTS : undefined)
    .map((s) => (
      <button
        key={s}
        type="button"
        className="is-tag is-tag-btn"
        title={bare ? 'Suggested tag' : undefined}
        onClick={() => onChange([...tags, s])}
      >
        + {s}
      </button>
    ));
  return (
    <div>
      <div className={`is-tagbox ${bare ? 'is-tagbox-bare' : ''}`}>
        {tags.map((t) => (
          <span key={t} className="is-tag">
            {t}{' '}
            <button
              type="button"
              aria-label={`Remove ${t}`}
              className="is-x"
              onClick={() => onChange(tags.filter((x) => x !== t))}
            >
              <LineIcon name="close" size={12} />
            </button>
          </span>
        ))}
        {bare && hinted}
        <input
          className="is-tagin"
          value={draft}
          placeholder={tags.length && !bare ? '' : '+ tag'}
          aria-label="Add a tag"
          onChange={(e) => {
            if (e.target.value.endsWith(',')) add(e.target.value.slice(0, -1));
            else setDraft(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              e.preventDefault();
              e.stopPropagation();
              add(draft);
            }
            if (e.key === 'Backspace' && !draft && tags.length) onChange(tags.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add(draft)}
        />
      </div>
      {!bare && hinted.length > 0 && (
        <div className="is-suggest-tags">
          <span className="is-muted">Suggested tags</span>
          {hinted}
        </div>
      )}
    </div>
  );
}

/** The tags of Keep: chips to click away, and "+ tag", which turns into a field when it is wanted. */
function KeepTags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const add = () => {
    const t = (draft ?? '').trim().toLowerCase();
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setDraft(null);
  };
  return (
    <div className="is-keep-tags">
      {tags.map((t) => (
        <button
          key={t}
          type="button"
          className="is-tag-solid"
          aria-label={`Remove ${t}`}
          title={`Remove ${t}`}
          onClick={() => onChange(tags.filter((x) => x !== t))}
        >
          {t}
          <LineIcon name="close" size={10} />
        </button>
      ))}
      {draft === null ? (
        <button type="button" className="is-tag-add" onClick={() => setDraft('')}>
          + tag
        </button>
      ) : (
        <input
          className="is-tagin"
          aria-label="Add a tag"
          ref={focusOnMount}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
        />
      )}
    </div>
  );
}

/** How many suggested tags Keep starts with. */
const KEEP_TAGS = 3;

/**
 * Keep: start exploring the idea. The project and tags can be set in the same step; an idea without tags starts with
 * the suggested ones. While AI help is on, a switch (off by default, ICT-5) asks the Idea AI to draft the problem and
 * assumptions once it is kept: the same Shape requests as Shape with AI, whose drafts wait on the idea's page.
 */
export function KeepDialog({ idea, onClose, onDone }: DialogProps) {
  const move = useMoveIdea();
  const [projectId, setProjectId] = useState<string | null>(idea.projectId);
  // null: not touched yet, so what is suggested shows
  const [picked, setPicked] = useState<string[] | null>(null);
  const { error, over, setError, refuse } = useRefusal(idea.title);
  const [suggest, setSuggest] = useState(false);
  const ai = useIdeaAiStatus(projectId).data;
  const aiOn = ai?.state === 'on';
  const suggestOnKeep = useSuggestOnKeep();
  const suggestions = useTagSuggestions(`${idea.title} ${idea.body || idea.description}`, idea.id).data ?? [];
  const tags = picked ?? (idea.tags.length ? idea.tags : suggestions.slice(0, KEEP_TAGS));
  // said before the move, as in the project dialog
  const rights = useProjectRights(projectId);
  const [refused, setRefused] = useState<string | null>(null);
  const cannotEdit = !!projectId && projectId !== idea.projectId && (!rights.write || projectId === refused);

  async function submit() {
    setError(null);
    try {
      const kept = await move.mutateAsync({
        id: idea.id,
        from: idea.stage,
        to: 'exploring',
        via: 'Keep',
        projectId: projectId && projectId !== idea.projectId ? projectId : undefined,
        clearProject: (!projectId && !!idea.projectId) || undefined,
        acceptViewOnly: cannotEdit || undefined,
        tags: tags.join() === idea.tags.join() ? undefined : tags,
      });
      onDone(moved('Keep', `Kept “${idea.title}”`, idea, kept));
      if (suggest && aiOn) void suggestOnKeep(idea.id, idea.title);
    } catch (e) {
      if (ideaRuleError(e).code === 'view_only_project') setRefused(projectId);
      refuse(e);
    }
  }

  return (
    <DecisionDialog
      title="Keep this idea"
      subtitle="It moves to Exploring. You can open the page right away."
      action="Keep"
      disabled={move.isPending || over}
      // the caution below already says why a view-only project was refused
      error={cannotEdit && error === VIEW_ONLY_MOVE ? null : error}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="is-field">
        <span className="is-dlg-label">Project</span>
        <ProjectSelect
          dot
          value={projectId}
          onChange={(project) => {
            setProjectId(project);
            setError(null); // what was refused was about the other project
          }}
        />
        {cannotEdit && (
          <span role="alert" className="is-dlg-caution">
            You can only view that project: after Keep you cannot change this idea, or move it back.
          </span>
        )}
        <span className="is-muted">Or “No project”. You can explore it either way, but promoting needs a project.</span>
      </div>
      <div className="is-field">
        <span className="is-dlg-label">Tags</span>
        <KeepTags tags={tags} onChange={setPicked} />
      </div>
      {aiOn && (
        <label className="is-advice-switch is-keep-ai">
          <input
            type="checkbox"
            role="switch"
            checked={suggest}
            onChange={(e) => setSuggest(e.target.checked)}
            data-testid="keep-suggest"
            aria-label="Ask an AI member to suggest a problem statement and assumptions"
          />
          <span>Ask an AI member to suggest a problem statement and assumptions</span>
        </label>
      )}
    </DecisionDialog>
  );
}

/** "2026-11-30" → "Mon, 30 Nov 2026". */
function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (!iso || Number.isNaN(d.getTime())) return 'Pick a date';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** "In a month", which is also what "Park all for a month" means. */
export const PARK_MONTH = 30;
const PARK_CHOICES = [
  { label: 'Next week', days: 7 },
  { label: 'In a month', days: PARK_MONTH },
  { label: 'In 3 months', days: 90 },
];

/** Park: "for good ideas at a bad time". It returns to the Inbox on the chosen date. */
export function ParkDialog({ idea, days = PARK_MONTH, onClose, onDone }: DialogProps & { days?: number }) {
  const move = useMoveIdea();
  const [date, setDate] = useState(dateIn(days));
  const dateRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const { error, over, setError, refuse } = useRefusal(idea.title);

  async function submit() {
    setError(null);
    try {
      const parked = await move.mutateAsync({
        id: idea.id,
        from: idea.stage,
        to: 'parked',
        parkUntil: date,
        parkNote: note.trim() || undefined,
        via: 'Park',
      });
      onDone(moved('Park', `Parked “${idea.title}” until ${shortDate(date)}`, idea, parked));
    } catch (e) {
      refuse(e);
    }
  }

  return (
    <DecisionDialog
      title="Park this idea"
      subtitle="For good ideas at a bad time."
      action="Park"
      icon="bars"
      disabled={move.isPending || !date || over}
      typed={note}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="is-field">
        <span className="is-dlg-label">Bring it back</span>
        <div className="is-radio-row">
          {PARK_CHOICES.map((c) => (
            <button
              key={c.label}
              type="button"
              className="is-choice"
              aria-pressed={date === dateIn(c.days)}
              onClick={() => setDate(dateIn(c.days))}
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            className="is-choice"
            aria-pressed={!PARK_CHOICES.some((c) => date === dateIn(c.days))}
            data-testid="park-pick-date"
            onClick={() => {
              const input = dateRef.current;
              if (!input) return;
              input.focus();
              try {
                input.showPicker?.();
              } catch {
                /* the browser has no picker to show: the field has the focus */
              }
            }}
          >
            Pick a date
          </button>
        </div>
      </div>
      <label className="is-date-field">
        <IdeaIcon name="calendar" size={14} color="#5B6B60" />
        <span className="is-date-text">{longDate(date)}</span>
        <input
          ref={dateRef}
          className="is-date-native"
          type="date"
          value={date}
          min={dateIn(0)}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Pick a date"
        />
      </label>
      <input
        className="is-input"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        aria-label="Note (optional)"
        placeholder="Add a note (optional)"
      />
      <span className="is-muted">
        It leaves the lists and returns to your Inbox on that day, marked “Back from parked”.
      </span>
    </DecisionDialog>
  );
}

const REASONS = Object.keys(ARCHIVE_REASON_LABELS) as ArchiveReason[];

/** Archive: not doing it. The reason is kept so the same idea is not rebuilt by accident. */
export function ArchiveDialog({ idea, onClose, onDone }: DialogProps) {
  const move = useMoveIdea();
  const [reason, setReason] = useState<ArchiveReason>('already_exists');
  const [note, setNote] = useState('');
  const { error, over, setError, refuse } = useRefusal(idea.title);

  async function submit() {
    setError(null);
    try {
      const archived = await move.mutateAsync({
        id: idea.id,
        from: idea.stage,
        to: 'archived',
        archiveReason: reason,
        archiveNote: note.trim() || undefined,
        via: 'Archive',
      });
      onDone(moved('Archive', `Archived “${idea.title}”`, idea, archived));
    } catch (e) {
      refuse(e);
    }
  }

  /** An arrow on a reason picks the one beside it and takes the focus there. */
  function pickByArrow(e: React.KeyboardEvent<HTMLButtonElement>) {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = (REASONS.indexOf(reason) + by + REASONS.length) % REASONS.length;
    setReason(REASONS[next]);
    (e.currentTarget.parentElement?.children[next] as HTMLElement).focus();
  }

  return (
    <DecisionDialog
      title="Archive this idea"
      subtitle="The reason is kept so the same idea is not rebuilt by accident."
      action="Archive"
      icon="archive"
      danger
      disabled={move.isPending || over}
      typed={note}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="is-field">
        <span className="is-dlg-label">Why?</span>
        <div className="is-radio-row" role="radiogroup" aria-label="Reason">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              tabIndex={reason === r ? 0 : -1}
              className="is-choice"
              onClick={() => setReason(r)}
              onKeyDown={pickByArrow}
            >
              {ARCHIVE_REASON_LABELS[r]}
            </button>
          ))}
        </div>
      </div>
      <textarea
        className="is-textarea"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        aria-label="Note (optional)"
        placeholder="Add a note (optional). Others will see it when they search."
      />
    </DecisionDialog>
  );
}

/** The stages an idea can be merged into: a Building idea still takes text in, a closed one does not. */
export const MERGE_TARGETS: IdeaStage[] = ['inbox', 'exploring', 'ready', 'building', 'parked'];

/** How alike two ideas have to be to be offered as the same one. */
export const SAME_IDEA = 0.4;

/** An idea offered as the one to merge into, chosen before anything is searched. */
export interface MergeSuggestion {
  id: string;
  title: string;
  stage?: IdeaStage | null;
}

/** What the Merge dialog says when it has no idea to offer. */
function nothingFound(searching: boolean, fetching: boolean) {
  if (!searching) return 'No similar idea found. Search by title.';
  return fetching ? 'Searching…' : 'No idea found.';
}

/** Merge into another idea: its text and source are added there and you count as a +1. */
export function MergeDialog({ idea, suggested, onClose, onDone }: DialogProps & { suggested?: MergeSuggestion }) {
  const merge = useMergeIdea();
  // the advice's pick is not always in the list of alike ideas: whether it may be edited is asked for it
  const pick = useIdea(suggested?.id ?? null).data;
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const { error, over, setError, refuse } = useRefusal(idea.title);
  const listRef = useRef<HTMLDivElement>(null);
  const searching = q.trim().length > 1;
  const similarQuery = useSimilar(`${idea.title} ${idea.body || idea.description}`, {
    exclude: idea.id,
    kinds: ['idea'],
    limit: 20,
  });
  const similar = useMemo(() => similarQuery.data ?? [], [similarQuery.data]);
  const search = useIdeaList({ scope: 'all', q, sort: 'updated' }, searching);
  const scores = useMemo(() => new Map(similar.map((s) => [s.id, s.score])), [similar]);

  const candidates = useMemo(() => {
    type Candidate = { id: string; title: string; stage?: IdeaStage; canEdit?: boolean };
    let found: Candidate[];
    if (searching) found = [...(search.data ?? [])].sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
    else {
      found = similar.slice(0, 5);
      // the suggested one stands first, also when its words are not much alike
      if (suggested?.stage) {
        const same = similar.find((s) => s.id === suggested.id);
        const first = same ?? { id: suggested.id, title: suggested.title, stage: suggested.stage };
        found = [first, ...found.filter((i) => i.id !== suggested.id)];
      }
    }
    const closed = (id: string) => pick?.id === id && pick.canEdit === false;
    return found.filter(
      (i) => i.id !== idea.id && i.canEdit !== false && !closed(i.id) && i.stage && MERGE_TARGETS.includes(i.stage),
    );
  }, [search.data, similar, scores, searching, idea.id, suggested, pick]);
  // the best match stands ready; with no search and nothing much alike, nobody is picked for you
  const first = candidates[0];
  const chosen = searching || (first && (first.id === suggested?.id || (scores.get(first.id) ?? 0) >= SAME_IDEA));
  const ready = chosen ? first : undefined;
  const target = candidates.find((c) => c.id === picked) ?? ready;
  // rows of the search before are still shown while the next ones load: they are not what was asked for
  const stale = searching && search.isPlaceholderData;

  async function submit() {
    if (!target) return;
    setError(null);
    try {
      await merge.mutateAsync({ id: idea.id, from: idea.stage, intoId: target.id });
      onDone({
        kind: 'merge',
        did: 'Merge',
        message: `Merged “${idea.title}” into “${target.title}”`,
        ideas: [{ id: idea.id, title: idea.title, at: null }],
        targetId: target.id,
        when: Date.now(),
      });
    } catch (e) {
      refuse(e);
    }
  }

  function step(by: number) {
    const at = candidates.findIndex((c) => c.id === target?.id);
    const next = candidates[Math.max(0, Math.min(candidates.length - 1, at + by))];
    if (!next) return;
    setPicked(next.id);
    listRef.current?.querySelector(`[data-pick="${next.id}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <DecisionDialog
      title="Merge into another idea"
      subtitle="Also works across Inbox and active ideas."
      action="Merge"
      icon="merge"
      disabled={!target || stale || merge.isPending || over}
      ownFocus
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="is-merge-search">
        <IdeaIcon name="search" size={14} color="#5B6B60" />
        <input
          className="is-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            step(e.key === 'ArrowDown' ? 1 : -1);
          }}
          placeholder="Search ideas to merge into"
          aria-label="Search ideas"
          autoFocus
        />
      </div>
      {candidates.length === 0 ? (
        <output className="is-muted">{nothingFound(searching, search.isFetching)}</output>
      ) : (
        <div ref={listRef} className="is-merge-list" role="radiogroup" aria-label="Idea to merge into">
          {candidates.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={target?.id === c.id}
              className="is-merge-pick"
              data-pick={c.id}
              onClick={() => setPicked(c.id)}
            >
              <b>{c.title}</b>
              <span className="is-muted">
                {c.stage && STAGE_LABELS[c.stage]}
                {scores.has(c.id) && ` · ${Math.round((scores.get(c.id) ?? 0) * 100)}% similar`}
              </span>
            </button>
          ))}
        </div>
      )}
      <span className="is-muted">You can undo a merge for 10 minutes after.</span>
    </DecisionDialog>
  );
}
