import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { extractError } from '../../api/extractError';
import {
  ideaRuleError,
  useIdeaList,
  useMergeIdea,
  useMoveIdea,
  useSetIdeaProject,
  useSimilar,
  useTagSuggestions,
} from '../../api/ideas';
import { useProjects } from '../../api/projects';
import type { ArchiveReason, Idea } from '../../types/idea';
import { ARCHIVE_REASON_LABELS, STAGE_LABELS } from '../../types/idea';
import { FooterNote, ModalShell, Spacer } from '../docs/docsShared';
import { StagePill, dateIn } from './ideaShared';
import { LineIcon } from '../ui/LineIcon';
import { MenuSelect, type MenuOption } from '../ui/MenuSelect';
import { IdeaIcon } from './ideaIcons';
import { keptKey, useIdeaAiStatus } from '../../api/ideaAi';
import { useSuggestOnKeep } from './IdeaAiPanel';

type Subject = Pick<Idea, 'id' | 'title' | 'projectId' | 'tags' | 'body' | 'description' | 'stage'>;

interface DialogProps {
  idea: Subject;
  onClose: () => void;
  /** Called after the server accepted the decision, with the toast text for the Undo. */
  onDone: (message: string, undo?: 'move' | 'merge', targetId?: string) => void;
}

/** The select that picks a project, or "No project". */
export function ProjectSelect({
  value,
  onChange,
  autoFocus,
  noneLabel = 'No project',
  label = 'Project',
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  autoFocus?: boolean;
  /** What the empty choice reads ("Choose a project…" where one has to be picked). */
  noneLabel?: string;
  /** The field's accessible name. */
  label?: string;
}) {
  const { data: projects = [] } = useProjects();
  return (
    <select
      className="is-select"
      autoFocus={autoFocus}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label={label}
      style={{ width: '100%' }}
    >
      <option value="">{noneLabel}</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} ({p.prefix})
        </option>
      ))}
    </select>
  );
}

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

  async function submit() {
    setError(null);
    try {
      await setProject.mutateAsync({ id: idea.id, projectId: picked });
      // the server clears its advice; the drafts waiting for Shape with AI are only in this window
      if (!first) qc.removeQueries({ queryKey: keptKey(idea.id) });
      onClose();
    } catch (e) {
      setError(ideaRuleError(e).message);
    }
  }

  const title = first ? 'Choose a project' : 'Move this idea';
  return (
    <ModalShell
      width={400}
      ariaLabel={title}
      title={title}
      subtitle={
        first
          ? 'This idea does not belong to a project yet.'
          : 'Its page, assumptions, evidence and history move with it.'
      }
      onClose={onClose}
      trapFocus
      footer={
        <>
          {error && <FooterNote>{error}</FooterNote>}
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
            onChange={setPicked}
            label={first ? 'Project' : 'To'}
            noneLabel={first ? 'Choose a project…' : undefined}
          />
        </div>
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

/**
 * Keep: start exploring the idea. The project and tags can be set in the same step. While AI help is on, a switch
 * (off by default, ICT-5) asks the Idea AI to draft the problem and assumptions once it is kept: the same Shape
 * requests as Shape with AI, whose drafts wait on the idea's page.
 */
export function KeepDialog({ idea, onClose, onDone }: DialogProps) {
  const move = useMoveIdea();
  const [projectId, setProjectId] = useState<string | null>(idea.projectId);
  const [tags, setTags] = useState<string[]>(idea.tags);
  const [error, setError] = useState<string | null>(null);
  const [suggest, setSuggest] = useState(false);
  const ai = useIdeaAiStatus(projectId).data;
  const aiOn = ai?.state === 'on';
  const suggestOnKeep = useSuggestOnKeep();
  const suggestions = useTagSuggestions(`${idea.title} ${idea.description}`, idea.id).data ?? [];

  async function submit() {
    setError(null);
    try {
      await move.mutateAsync({
        id: idea.id,
        to: 'exploring',
        via: 'Keep',
        projectId: projectId && projectId !== idea.projectId ? projectId : undefined,
        tags: tags.join() === idea.tags.join() ? undefined : tags,
      });
      onDone(`Kept “${idea.title}”: Exploring`, 'move');
      if (suggest && aiOn) void suggestOnKeep(idea.id, idea.title);
    } catch (e) {
      setError(extractError(e));
    }
  }

  return (
    <ModalShell
      width={440}
      ariaLabel="Keep this idea"
      title="Keep this idea"
      subtitle="It moves to Exploring. You can open the page right away."
      onClose={onClose}
      footer={
        <>
          {error && <FooterNote>{error}</FooterNote>}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="is-btn is-btn-primary" onClick={submit} disabled={move.isPending}>
            Keep
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
        <div className="is-field">
          <span className="is-label">Project</span>
          <ProjectSelect value={projectId} onChange={setProjectId} />
          <span className="is-muted">
            Or “No project”. You can explore it either way, but promoting needs a project.
          </span>
        </div>
        <div className="is-field">
          <span className="is-label">Tags</span>
          <TagInput tags={tags} onChange={setTags} suggestions={suggestions} />
        </div>
        {aiOn && (
          <label
            className="is-advice-switch"
            style={{ padding: '9px 10px', borderRadius: 8, background: '#F6FAF7', gap: 10, fontSize: 12.5 }}
          >
            <input
              type="checkbox"
              role="switch"
              checked={suggest}
              onChange={(e) => setSuggest(e.target.checked)}
              data-testid="keep-suggest"
              aria-label="Ask the Idea AI to suggest a problem statement and assumptions"
            />
            <span>Ask the Idea AI to suggest a problem statement and assumptions</span>
          </label>
        )}
      </div>
    </ModalShell>
  );
}

/** "2026-11-30" → "Mon, 30 Nov 2026". */
function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (!iso || Number.isNaN(d.getTime())) return 'Pick a date';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

const PARK_CHOICES = [
  { label: 'Next week', days: 7 },
  { label: 'In a month', days: 30 },
  { label: 'In 3 months', days: 90 },
];

/** Park: "for good ideas at a bad time". It returns to the Inbox on the chosen date. */
export function ParkDialog({ idea, days = 7, onClose, onDone }: DialogProps & { days?: number }) {
  const move = useMoveIdea();
  const [date, setDate] = useState(dateIn(days));
  const dateRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    try {
      await move.mutateAsync({
        id: idea.id,
        to: 'parked',
        parkUntil: date,
        parkNote: note.trim() || undefined,
        via: 'Park',
      });
      onDone(`Parked “${idea.title}” until ${date}`, 'move');
    } catch (e) {
      setError(extractError(e));
    }
  }

  return (
    <ModalShell
      width={420}
      ariaLabel="Park this idea"
      title="Park this idea"
      subtitle="For good ideas at a bad time."
      onClose={onClose}
      footer={
        <>
          {error && <FooterNote>{error}</FooterNote>}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="is-btn is-btn-primary" onClick={submit} disabled={move.isPending || !date}>
            Park
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
        <div className="is-field">
          <span className="is-label">Bring it back</span>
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
        </div>
        <div className="is-field">
          <span className="is-label">Note (optional)</span>
          <input
            className="is-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why now is a bad time"
          />
        </div>
        <span className="is-muted">
          It leaves the lists and returns to your Inbox on that day, marked “Back from parked”.
        </span>
      </div>
    </ModalShell>
  );
}

/** Archive: not doing it. The reason is kept so the same idea is not rebuilt by accident. */
export function ArchiveDialog({ idea, onClose, onDone }: DialogProps) {
  const move = useMoveIdea();
  const [reason, setReason] = useState<ArchiveReason | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason) return;
    setError(null);
    try {
      await move.mutateAsync({
        id: idea.id,
        to: 'archived',
        archiveReason: reason,
        archiveNote: note.trim() || undefined,
        via: 'Archive',
      });
      onDone(`Archived “${idea.title}”`, 'move');
    } catch (e) {
      setError(extractError(e));
    }
  }

  return (
    <ModalShell
      width={440}
      ariaLabel="Archive this idea"
      title="Archive this idea"
      subtitle="The reason is kept so the same idea is not rebuilt by accident."
      onClose={onClose}
      footer={
        <>
          {error && <FooterNote>{error}</FooterNote>}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="is-btn is-btn-danger" onClick={submit} disabled={!reason || move.isPending}>
            Archive
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
        <div className="is-field">
          <span className="is-label">Why?</span>
          <div className="is-radio-row" role="radiogroup" aria-label="Reason">
            {(Object.keys(ARCHIVE_REASON_LABELS) as ArchiveReason[]).map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={reason === r}
                className="is-choice"
                aria-pressed={reason === r}
                onClick={() => setReason(r)}
              >
                {ARCHIVE_REASON_LABELS[r]}
              </button>
            ))}
          </div>
        </div>
        <div className="is-field">
          <span className="is-label">Note (optional)</span>
          <textarea
            className="is-textarea"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Others will see it when they search."
          />
        </div>
      </div>
    </ModalShell>
  );
}

/** Merge into another idea: its text and source are added there and you count as a +1. */
export function MergeDialog({ idea, onClose, onDone }: DialogProps) {
  const merge = useMergeIdea();
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const similarQuery = useSimilar(`${idea.title} ${idea.body || idea.description}`, {
    exclude: idea.id,
    kinds: ['idea'],
  });
  const similar = useMemo(() => similarQuery.data ?? [], [similarQuery.data]);
  const search = useIdeaList({ scope: 'all', q, sort: 'updated' }, q.trim().length > 1);
  const scores = useMemo(() => new Map(similar.map((s) => [s.id, s.score])), [similar]);

  const candidates = useMemo(() => {
    const fromSearch = (search.data ?? []).filter(
      (i) => i.id !== idea.id && !['archived', 'building', 'shipped'].includes(i.stage),
    );
    if (q.trim().length > 1) return fromSearch.map((i) => ({ id: i.id, title: i.title, stage: i.stage }));
    return similar
      .filter((s) => s.stage && !['archived', 'building', 'shipped'].includes(s.stage))
      .map((s) => ({ id: s.id, title: s.title, stage: s.stage! }));
  }, [search.data, similar, q, idea.id]);

  async function submit() {
    if (!target) return;
    setError(null);
    try {
      await merge.mutateAsync({ id: idea.id, intoId: target });
      onDone(`Merged “${idea.title}” into ${target}`, 'merge', target);
    } catch (e) {
      setError(extractError(e));
    }
  }

  return (
    <ModalShell
      width={480}
      ariaLabel="Merge into another idea"
      title="Merge into another idea"
      subtitle="Also works across Inbox and active ideas."
      onClose={onClose}
      footer={
        <>
          {error ? (
            <FooterNote>{error}</FooterNote>
          ) : (
            <FooterNote>You can undo a merge for 10 minutes after.</FooterNote>
          )}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="is-btn is-btn-primary"
            onClick={submit}
            disabled={!target || merge.isPending}
          >
            Merge
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
        <input
          className="is-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search ideas to merge into"
          aria-label="Search ideas"
          autoFocus
        />
        <div className="is-pick-list" role="radiogroup" aria-label="Idea to merge into" style={{ marginTop: 10 }}>
          {candidates.length === 0 && (
            <span className="is-muted">
              {q.trim().length > 1 ? 'No idea found.' : 'No similar idea found. Search by title.'}
            </span>
          )}
          {candidates.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={target === c.id}
              className="is-pick"
              onClick={() => setTarget(c.id)}
            >
              <span className="is-grow">{c.title}</span>
              <StagePill stage={c.stage} />
              {scores.has(c.id) && (
                <span className="is-muted">{Math.round((scores.get(c.id) ?? 0) * 100)}% similar</span>
              )}
            </button>
          ))}
        </div>
        <p className="is-muted" style={{ marginTop: 10 }}>
          Merging adds this text and its source to that idea and counts you as a +1. Nothing is lost: this idea is
          archived as merged ({STAGE_LABELS[idea.stage]} now).
        </p>
      </div>
    </ModalShell>
  );
}
