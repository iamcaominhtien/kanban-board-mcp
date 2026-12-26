import { useRef, useState } from 'react';
import { useCopy } from './PageClash';
import { keepWords } from './brackets';
import { keyed } from './keyed';
import { extractError } from '../../api/extractError';
import { useAddComment, useDeleteComment, useEditComment, useIdeaActivity, useIdeaComments } from '../../api/ideas';
import type { Idea, IdeaActivityEntry, IdeaStage, ReadinessState } from '../../types/idea';
import { READINESS_LABELS } from '../../types/idea';
import { linkOutsidePictures } from '../../utils/outsidePictures';
import { absoluteTime, relativeTime } from '../../utils/relativeTime';
import { lineDiffCounts } from '../../utils/lineDiff';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { Avatar, plural } from '../docs/docsShared';
import { AiChip, Skeleton, StagePill } from './ideaShared';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';
import { useMayChangeWords } from './ideaRights';
import { UseAsEvidence } from './UseAsEvidence';
import { commentEvidence } from './evidence';
import { useDraft } from './useDraft';
import { plainText } from './logText';
import { personFor } from '../comments/commentUtils';

const AUTHORS = new Map([
  ['user', 'You'],
  ['agent', 'AI agent'],
  ['system', 'The board'],
]);
const who = (a?: string | null) => (a ? (AUTHORS.get(a) ?? a) : 'Someone');

/** Comments on the idea page; each can be used as evidence for an assumption. */
export function IdeaComments({
  idea,
  readOnly,
  canAttach,
}: {
  idea: Idea;
  readOnly: boolean;
  /** Whether a comment can be used as evidence: the idea can still be changed by this person. */
  canAttach: boolean;
}) {
  const list = useIdeaComments(idea.id);
  const add = useAddComment();
  const edit = useEditComment();
  const del = useDeleteComment();
  const [body, setBody, clearBody] = useDraft(`comment:${idea.id}`);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const comments = list.data ?? [];
  const mayChange = useMayChangeWords(idea);

  // a ref, not the mutation's state: two clicks can both come before the page is drawn again
  const posting = useRef(false);
  async function post() {
    if (!body.trim() || posting.current) return;
    posting.current = true;
    try {
      await add.mutateAsync({ id: idea.id, body });
      clearBody(body);
      setError(null);
    } catch (e) {
      setError(extractError(e));
    } finally {
      posting.current = false;
    }
  }

  return (
    <div data-testid="comments-tab" style={{ maxWidth: 720 }}>
      {comments.length === 0 && (
        <div className="is-empty">No comments yet. Say what you think; it stays on the idea.</div>
      )}
      {comments.map((c) => (
        <div key={c.id} className="is-comment">
          <Avatar name={c.author ?? '?'} size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="is-comment-head">
              <b>{who(c.author)}</b> {c.ai && <AiChip />}
              <span className="is-muted" title={absoluteTime(c.createdAt)}>
                {relativeTime(c.createdAt)}
                {c.editedAt ? ' · edited' : ''}
              </span>
              <span className="is-grow" />
              {canAttach && editing?.id !== c.id && (
                <UseAsEvidence
                  idea={idea}
                  piece={commentEvidence({ id: c.id, body: c.body, author: personFor(c.author, []).name })}
                />
              )}
              {!readOnly && mayChange(c.author) && editing?.id !== c.id && (
                <>
                  <button
                    type="button"
                    className="is-btn is-btn-ghost is-btn-sm"
                    onClick={() => setEditing({ id: c.id, body: c.body })}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="is-btn is-btn-ghost is-btn-sm"
                    onClick={() =>
                      window.confirm('Delete this comment?') && del.mutate({ id: idea.id, commentId: c.id })
                    }
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
            {editing?.id === c.id ? (
              <>
                <textarea
                  className="is-textarea"
                  rows={3}
                  value={editing.body}
                  onChange={(e) => setEditing({ id: c.id, body: e.target.value })}
                  aria-label="Edit comment"
                />
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <button
                    type="button"
                    className="is-btn is-btn-primary is-btn-sm"
                    onClick={async () => {
                      // an edit by a person takes the AI mark off, which would load the pictures the AI had put in
                      const body = c.ai ? linkOutsidePictures(editing.body) : editing.body;
                      await edit.mutateAsync({ id: idea.id, commentId: c.id, body });
                      setEditing(null);
                    }}
                  >
                    Save
                  </button>
                  <button type="button" className="is-btn is-btn-sm" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <MarkdownRenderer untrusted={c.ai}>{c.body}</MarkdownRenderer>
            )}
          </div>
        </div>
      ))}
      <div style={{ marginTop: 14 }}>
        <textarea
          className="is-textarea"
          rows={3}
          value={body}
          aria-label="Write a comment"
          placeholder={idea.stage === 'shipped' ? 'Comments stay open after shipping.' : 'Write a comment…'}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && post()}
        />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
          <button
            type="button"
            className="is-btn is-btn-primary"
            onClick={post}
            disabled={!body.trim() || add.isPending}
          >
            Comment
          </button>
          {error && <span className="is-muted">{error}</span>}
        </div>
      </div>
    </div>
  );
}

const ACTIVITY_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'stage', label: 'Stage' },
  { id: 'assumptions', label: 'Assumptions' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'page', label: 'Page text' },
  { id: 'ai', label: 'By AI' },
  { id: 'links', label: 'Project and links' },
];

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d
    .toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    })
    .toUpperCase();
}

/** A text an activity entry kept, or nothing. */
const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

/** The changed lines of a page edit; an entry from before they were kept has only the start of each text. */
function changedLines(entry: IdeaActivityEntry): ['-' | '+', string][] {
  const kept = entry.meta?.lines;
  if (Array.isArray(kept)) return kept as ['-' | '+', string][];
  const before = textOf(entry.meta?.from).split('\n');
  const after = textOf(entry.meta?.to).split('\n');
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  const side = (lines: string[], sign: '-' | '+') =>
    lines
      .slice(start, lines.length - end)
      .filter((l) => l.trim())
      .map((l): ['-' | '+', string] => [sign, l]);
  return [...side(before, '-'), ...side(after, '+')];
}

/** "edited +2 −1" and, on request, the lines themselves. */
function Diff({ entry }: { entry: IdeaActivityEntry }) {
  const [open, setOpen] = useState(false);
  if (entry.kind !== 'page' || (!entry.meta?.from && !entry.meta?.to)) return null;
  const lines = changedLines(entry);
  const counts = Array.isArray(entry.meta?.lines)
    ? { added: lines.filter(([s]) => s === '+').length, removed: lines.filter(([s]) => s === '-').length }
    : lineDiffCounts(textOf(entry.meta?.from), textOf(entry.meta?.to));
  return (
    <>
      <span className="is-diff-count is-diff-count-add">+{counts.added}</span>
      <span className="is-diff-count is-diff-count-del">−{counts.removed}</span>
      {lines.length > 0 && (
        <button type="button" className="is-link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide changes' : 'Show changes'}
        </button>
      )}
      {open && (
        <ul className="is-diff" aria-label="Changed lines">
          {keyed(lines, ([sign, line]) => sign + line).map(([key, [sign, line]]) => (
            <li key={key} className={sign === '-' ? 'is-diff-del' : 'is-diff-add'}>
              <span className="is-sr">{sign === '-' ? 'Removed: ' : 'Added: '}</span>
              {line}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The text that lost a clash of two saves, kept whole with its entry. */
function SetAside({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const copy = useCopy();
  return (
    <>
      <button type="button" className="is-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide the text' : 'Show the text'}
      </button>
      <button type="button" className="is-link" onClick={() => copy(text)}>
        Copy the text
      </button>
      {open && <pre className="is-diff">{text}</pre>}
    </>
  );
}

const ACTIVITY_KINDS: Record<string, { word: string; icon: IdeaIconName; tint: string; ink: string }> = {
  stage: { word: 'Stage', icon: 'inbox', tint: '#FEF6E7', ink: '#7A5A06' },
  readiness: { word: 'Readiness', icon: 'target', tint: '#E6F2EA', ink: '#1F5A31' },
  assumption: { word: 'Assumption', icon: 'target', tint: '#E6F2EA', ink: '#1F5A31' },
  evidence: { word: 'Evidence', icon: 'clipboard', tint: '#E8F1FA', ink: '#244E78' },
  page: { word: 'Page', icon: 'edit', tint: '#F1F3F1', ink: '#3A4A3E' },
  log: { word: 'Research log', icon: 'log', tint: '#E8F1FA', ink: '#244E78' },
  vote: { word: 'Demand', icon: 'thumb', tint: '#F1F3F1', ink: '#3A4A3E' },
  created: { word: 'Created', icon: 'bulb', tint: '#FEF6E7', ink: '#7A5A06' },
  merge: { word: 'Merged', icon: 'merge', tint: '#FEF6E7', ink: '#7A5A06' },
  project: { word: 'Project', icon: 'folder', tint: '#F1F3F1', ink: '#3A4A3E' },
  link: { word: 'Linked', icon: 'link', tint: '#F1F3F1', ink: '#3A4A3E' },
  ai: { word: 'AI', icon: 'sparkle', tint: '#EFE8FB', ink: '#5B3AA6' },
  workspace: { word: 'Workspace', icon: 'folder', tint: '#F1F3F1', ink: '#3A4A3E' },
  outcome: { word: 'Outcome', icon: 'target', tint: '#FEF6E7', ink: '#7A5A06' },
};
const STAGE_WORDS = new Set(['inbox', 'exploring', 'ready', 'building', 'parked', 'shipped', 'archived']);
const STATE_WORDS = new Set(['untested', 'testing', 'validated', 'disproved', 'low', 'medium', 'high']);

// the answer to "did it work?" after shipping is stored as a stage entry and moves no stage
const kindOf = (entry: IdeaActivityEntry) =>
  entry.kind === 'stage' && typeof entry.meta?.outcome === 'string' ? 'outcome' : (entry.kind ?? '');
const OUTCOME_WORDS: Record<string, string> = { worked: 'Worked', partly: 'Partly', no: 'Did not work' };

/** A before or after value as a chip: a stage pill for a stage, a coloured chip for an assumption state. */
function ValueChip({ value }: { value: string }) {
  if (STAGE_WORDS.has(value)) return <StagePill stage={value as IdeaStage} />;
  if (STATE_WORDS.has(value))
    return <span className={`is-value-chip is-value-${value}`}>{value[0].toUpperCase() + value.slice(1)}</span>;
  return <span className="is-value-chip">{value}</span>;
}

/** What an activity row says, in the pieces it is drawn from. */
interface ActivityParts {
  subject: string;
  from?: string;
  to?: string;
  /** The test ticket the row is about. */
  ticket?: string;
}

/** The entries told by what they kept alone: the answer after shipping, the readiness, the project. */
function keptParts(entry: IdeaActivityEntry): ActivityParts | null {
  const meta = entry.meta ?? {};
  if (kindOf(entry) === 'outcome')
    return { subject: 'after shipping', to: OUTCOME_WORDS[String(meta.outcome)] ?? String(meta.outcome) };
  // the words of the readiness badge, not the stored state names
  if (entry.kind === 'readiness') {
    const name = (state: unknown) => READINESS_LABELS[state as ReadinessState] ?? String(state);
    return { subject: '', from: name(meta.from), to: name(meta.to) };
  }
  // project names have spaces in them, so they are never cut out of the label
  if (entry.kind === 'project' && typeof meta.from === 'string' && typeof meta.to === 'string')
    return { subject: '', from: meta.from, to: meta.to };
  return null;
}

/** Newer assumption entries name their assumption (IP-8, IW-4): “They pay” Untested → Testing, added “They pay”. */
function namedParts(entry: IdeaActivityEntry): ActivityParts | null {
  const meta = entry.meta ?? {};
  const text = typeof meta.assumptionText === 'string' ? meta.assumptionText.trim() : '';
  const named = entry.kind === 'assumption' && text ? /^Assumption (marked as \w+|.+)$/.exec(entry.label) : null;
  if (!named) return null;
  const cut = text.length > 60 ? `${text.slice(0, 60)}…` : text;
  const quoted = `“${cut}”`;
  if (typeof meta.impactFrom === 'string' && typeof meta.impactTo === 'string')
    return { subject: `impact of ${quoted}`, from: meta.impactFrom, to: meta.impactTo };
  if (named[1].startsWith('marked as') && typeof meta.to === 'string' && meta.to)
    return { subject: quoted, from: typeof meta.from === 'string' ? meta.from || undefined : undefined, to: meta.to };
  return { subject: `${named[1]} ${quoted}` };
}

const kindName = (k: string) => `${k[0].toUpperCase()}${k.slice(1)}`;

/** The row of a research log entry, from its label. */
function logParts(label: string): ActivityParts | null {
  const deleted = /^Log entry deleted \((\w+)\)$/.exec(label);
  if (deleted) return { subject: `entry deleted · ${kindName(deleted[1])}` };
  const added = /^Log entry \((\w+)\):(.*)$/s.exec(label);
  if (!added) return null;
  // the excerpt may be cut inside "**so**": a marker left without its pair goes too
  const words = plainText(keepWords(added[2].trimStart(), { open: '[', lead: '!', tail: /(?!\()/y }));
  return { subject: `${kindName(added[1])} · ${words.replace(/(^|\s)[*_`~]+(?=\w)/g, '$1')}` };
}

/** The entries whose label is read: a test ticket, a mark, a log entry, a saved file. */
function labelParts(entry: IdeaActivityEntry, label: string): ActivityParts | null {
  const test = /^Test ticket (\S+) created for /.exec(label);
  if (test) return { subject: 'Linked', ticket: test[1] };
  const marked = /^Assumption marked as (\w+)$/.exec(label);
  if (marked) return { subject: 'marked as', to: marked[1] };
  const log = entry.kind === 'log' ? logParts(label) : null;
  if (log) return log;
  const path = entry.meta?.path;
  return entry.kind === 'workspace' && typeof path === 'string' ? { subject: `Saved ${path}` } : null;
}

/**
 * Splits an activity label into the subject and the before → after values it names, and marks text the server cut
 * ("… real cost at t" becomes "… real cost at t…").
 */
export function activityParts(entry: IdeaActivityEntry): ActivityParts {
  let label = entry.label;
  // the server keeps the first 60 characters of a quote or of an entry's text
  label = label.replace(/“([^”]{60})”/g, '“$1…”').replace(/^(Log entry \([a-z]+\): )(.{60})$/s, '$1$2…');
  const word = ACTIVITY_KINDS[kindOf(entry)]?.word;
  const meta = entry.meta ?? {};
  const kept = keptParts(entry) ?? namedParts(entry);
  if (kept) return kept;
  if (entry.kind !== 'page' && typeof meta.from === 'string' && typeof meta.to === 'string' && meta.to) {
    // what the board did by itself says why ("ALP-3 is Done: shipped"); the stages beside it already say what
    if (entry.author === 'system' && label.includes(': '))
      return { subject: label.slice(0, label.lastIndexOf(': ')), from: meta.from || undefined, to: meta.to };
    const subject = label
      .replace(/^[^:]*:\s*/, '')
      .replace(/\S+\s*→\s*\S+/, '')
      .trim();
    return { subject, from: meta.from || undefined, to: meta.to };
  }
  const read = labelParts(entry, label);
  if (read) return read;
  if (word && label.toLowerCase().startsWith(word.toLowerCase()))
    label = label.slice(word.length).replace(/^[:\s]+/, '');
  // evidence quotes what was written, which is markdown: the row shows its words
  return {
    subject: ['evidence', 'comment', 'assumption', 'log'].includes(entry.kind ?? '') ? plainText(label) : label,
  };
}

/** The time of a change: how long ago for today's, the clock time under an earlier day. */
function changeTime(iso: string): string {
  return dayLabel(iso) === 'Today'
    ? relativeTime(iso)
    : new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const ACTIVITY_PAGE = 30;

/** Activity: who changed what, and when. Read-only, grouped by day, with filters. */
export function IdeaActivityTab({ idea }: { idea: Idea }) {
  const [filter, setFilter] = useState('all');
  const [shown, setShown] = useState(ACTIVITY_PAGE);
  const activity = useIdeaActivity(idea.id, filter === 'all' ? undefined : filter);
  const all = activity.data?.items ?? [];
  const items = all.slice(0, shown);
  const counts = activity.data?.counts ?? {};
  const groups: { day: string; items: IdeaActivityEntry[] }[] = [];
  items.forEach((i) => {
    const day = dayLabel(i.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(i);
    else groups.push({ day, items: [i] });
  });

  return (
    <div data-testid="activity-tab">
      <div className="is-tool-title">
        <h3>Activity</h3>
        {activity.data && (
          <span className="is-muted">
            {plural(counts.all ?? 0, 'change')} · {idea.id}
          </span>
        )}
      </div>
      <div className="is-filters">
        {ACTIVITY_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className="is-chip"
            aria-pressed={filter === f.id}
            onClick={() => {
              setFilter(f.id);
              setShown(ACTIVITY_PAGE);
            }}
          >
            {f.id === 'ai' && <IdeaIcon name="sparkle" size={12} />}
            {f.label} {counts[f.id] ? <small>{counts[f.id]}</small> : null}
          </button>
        ))}
      </div>
      {activity.isLoading && <Skeleton label="Loading activity" />}
      {activity.isError && (
        <div className="is-empty" role="alert">
          <h3>Could not load the activity</h3>
          <button type="button" className="is-btn is-btn-sm" onClick={() => activity.refetch()}>
            Try again
          </button>
        </div>
      )}
      {activity.isSuccess && all.length === 0 && (
        <div className="is-empty">
          <h3>No activity yet</h3>
          <div>Moves between stages, assumption changes, evidence and edits will show up here.</div>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.day} className="is-activity-day">
          <div className="is-label" style={{ margin: '14px 0 6px' }}>
            {g.day} · {plural(g.items.length, 'change')}
          </div>
          {g.items.map((i) => {
            const k = i.ai
              ? ACTIVITY_KINDS.ai
              : (ACTIVITY_KINDS[kindOf(i)] ?? {
                  word: '',
                  icon: 'info' as IdeaIconName,
                  tint: '#F1F3F1',
                  ink: '#3A4A3E',
                });
            const parts = activityParts(i);
            return (
              <div key={i.id} className="is-activity-row">
                <span className="is-activity-icon" style={{ background: k.tint, color: k.ink }}>
                  <IdeaIcon name={parts.ticket ? 'flask' : k.icon} size={15} />
                </span>
                <div className="is-activity-main">
                  <div className="is-activity-line">
                    {parts.ticket ? (
                      <b>Test ticket</b>
                    ) : (
                      (ACTIVITY_KINDS[kindOf(i)]?.word ?? '') && <b>{ACTIVITY_KINDS[kindOf(i)].word}</b>
                    )}
                    {parts.subject && (
                      <span className="is-activity-subject" title={i.label}>
                        {parts.subject}
                      </span>
                    )}
                    {parts.ticket && <span className="is-act-ticket">{parts.ticket}</span>}
                    {parts.from && <ValueChip value={parts.from} />}
                    {parts.from && parts.to && <IdeaIcon name="arrowRight" size={12} color="#9AA8A0" />}
                    {parts.to && <ValueChip value={parts.to} />}
                    {i.ai && (
                      <span className="is-advice-chip">
                        <IdeaIcon name="sparkle" size={11} />
                        By AI
                      </span>
                    )}
                    {i.kind === 'page' && typeof i.meta?.text === 'string' && i.meta.text ? (
                      <SetAside text={i.meta.text} />
                    ) : (
                      <Diff entry={i} />
                    )}
                  </div>
                </div>
                <span className="is-activity-who" title={who(i.author)}>
                  {i.ai || i.author === 'system' ? (
                    <span className="is-log-ai-avatar" aria-hidden="true">
                      <IdeaIcon name={i.ai ? 'sparkle' : 'rocket'} size={12} />
                    </span>
                  ) : (
                    <Avatar name={i.author ?? '?'} size={22} />
                  )}
                  <span className="is-sr">{who(i.author)}</span>
                </span>
                <span className="is-muted is-activity-time" title={absoluteTime(i.at)}>
                  {changeTime(i.at)}
                </span>
              </div>
            );
          })}
        </section>
      ))}
      {all.length > shown && (
        <button
          type="button"
          className="is-btn is-btn-sm"
          style={{ marginTop: 12 }}
          onClick={() => setShown((n) => n + ACTIVITY_PAGE)}
        >
          Show {Math.min(ACTIVITY_PAGE, all.length - shown)} earlier changes
        </button>
      )}
    </div>
  );
}
