import { useRef, useState, type ReactNode } from 'react';
import {
  useIdeaAiStatus,
  useIdeaDigest,
  type IdeaDigest,
  useRunDigest,
  useUpdateIdeaAiSettings,
  type DigestItem,
  type DigestTarget,
} from '../../api/ideaAi';
import { ideaRuleError } from '../../api/ideas';
import { relativeTime } from '../../utils/relativeTime';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useToast } from '../Toast';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';
import { useProjectRights } from './ideaRights';
import { AiChip } from './ideaShared';

const AMBER = '#7A5A06';
const BLUE = '#244E78';
/** The icon and its colour for each kind of finding. */
const LOOK: Record<string, [IdeaIconName, string]> = {
  stale: ['clock', AMBER],
  merge: ['merge', AMBER],
  tests: ['flask', BLUE],
  parked: ['calendar', BLUE],
  waiting: ['inbox', AMBER],
};
/** The kinds whose ideas are in the Inbox. */
const IN_INBOX = new Set(['parked', 'waiting']);

/** A digest is shown for a little over a week: the next one replaces it. */
const SHOWN_MS = 8 * 86400000;

const HIDDEN_KEY = 'ideaDigestHidden';

function hiddenIds(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Remembers in this browser what was closed with Hide (the newest 50). */
function rememberHidden(id: string) {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenIds().filter((x) => x !== id), id].slice(-50)));
  } catch {
    // no storage: it stays closed until the page is loaded again
  }
}

/** "2 ideas are stale (…): A, B." → the count in bold, the rest as written. */
function DigestLine({ text }: { text: string }) {
  const m = /^(\d+ (?:ideas?|pairs?|tests?|parked ideas?))(.*)$/s.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      <b>{m[1]}</b>
      {m[2]}
    </>
  );
}

/** The sentence the AI added under the findings, if any (the digest text ends with it after a blank line). */
function digestNote(text: string): string | null {
  const parts = text.trim().split(/\n\s*\n/);
  const last = parts[parts.length - 1]?.trim() ?? '';
  return parts.length > 1 && !last.startsWith('- ') ? last : null;
}

const money = (n: number) => (n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);

/** What the digest's one sentence from the AI cost, in words. */
function costText({ cost, ai }: IdeaDigest) {
  if (cost > 0) return money(cost);
  return ai ? 'cost not reported' : 'no AI cost';
}

/**
 * Whether the card shows this digest: a list of findings, still new and not hidden. A digest of an older app is the
 * AI's own text, with no finding to follow.
 */
function isCurrent(digest: IdeaDigest | null, hidden: string[]): digest is IdeaDigest {
  return (
    !!digest?.text.startsWith('**Weekly digest**') &&
    Date.now() - new Date(digest.createdAt).getTime() < SHOWN_MS &&
    !hidden.includes(digest.id)
  );
}

/**
 * Whether the small card has something for this person: the next digest for who may write one, or the switch for the
 * owner until they hide it.
 */
function mayUse(on: boolean, rights: { write: boolean; own: boolean }, hidden: boolean) {
  return on ? rights.write : rights.own && !hidden;
}

/** The findings whose list is unfolded, kept while the window is open. */
const UNFOLDED = new Set<string>();

/** One finding. Review opens what it is about; with several of them it unfolds their list. */
function Finding({
  item,
  onOpenInbox,
  onOpen,
}: {
  item: DigestItem;
  onOpenInbox: (ideaId?: string) => void;
  onOpen: (target: DigestTarget) => void;
}) {
  const targets = item.targets ?? [];
  const key = `${item.kind} ${targets.map((t) => t.id).join()}`;
  const [unfolded, setUnfolded] = useState(() => UNFOLDED.has(key));
  const unfold = (open: boolean) => {
    if (open) UNFOLDED.add(key);
    else UNFOLDED.delete(key);
    setUnfolded(open);
  };
  const [icon, color] = LOOK[item.kind] ?? ['info', AMBER];
  let button: ReactNode = null;
  if (IN_INBOX.has(item.kind)) {
    button = (
      <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenInbox(targets[0]?.id)}>
        Open Inbox
      </button>
    );
  } else if (targets.length > 0) {
    button = (
      <button
        type="button"
        className="is-btn is-btn-sm"
        aria-expanded={targets.length > 1 ? unfolded : undefined}
        onClick={() => (targets.length > 1 ? unfold(!unfolded) : onOpen(targets[0]))}
      >
        Review
      </button>
    );
  }
  return (
    <div className="is-digest-row" data-kind={item.kind}>
      <IdeaIcon name={icon} size={15} color={color} />
      <div className="is-digest-text">
        <DigestLine text={item.text} />
        {unfolded && (
          <ul className="is-digest-targets">
            {targets.map((t) => (
              <li key={t.id}>
                <button type="button" className="is-link" onClick={() => onOpen(t)}>
                  {t.type === 'ticket' ? `${t.id} · ${t.title}` : t.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {button}
    </div>
  );
}

/**
 * The weekly digest, shown on the Idea Space home and in the Inbox. A digest is not a notification.
 *
 * With no digest to show, the home shows nothing and the Inbox one line: weekly grooming is off (and can be turned on),
 * or on and when the next digest comes. With AI help off there is no card at all.
 */
export function DigestCard({
  projectId,
  place,
  onOpenInbox,
  onOpenIdea,
  onOpenTicket,
}: {
  /** The project, or null for the ideas with no project. */
  projectId: string | null;
  place: 'home' | 'inbox';
  /** Goes to the Inbox, to this idea when it can. */
  onOpenInbox: (ideaId?: string) => void;
  onOpenIdea: (id: string) => void;
  onOpenTicket: (id: string) => void;
}) {
  const toast = useToast();
  const status = useIdeaAiStatus(projectId).data;
  const digest = useIdeaDigest(projectId).data;
  const run = useRunDigest(projectId);
  const settings = useUpdateIdeaAiSettings(projectId);
  const rights = useProjectRights(projectId);
  const [hidden, setHidden] = useState(hiddenIds);
  // the button that was pressed goes away: the keyboard goes on from the one in its place
  const turnedOn = useRef(false);
  // undefined: still loading
  if (!status || digest === undefined || status.state === 'off') return null;

  const hide = (id: string) => {
    rememberHidden(id);
    setHidden([...hidden, id]);
  };
  const writeNow = (className: string, writing = 'Writing…') => (
    <button
      type="button"
      className={className}
      ref={(el) => {
        if (el && turnedOn.current) {
          turnedOn.current = false;
          el.focus();
        }
      }}
      // not `disabled`, which would drop the keyboard to the page
      aria-disabled={run.isPending}
      onClick={() => {
        if (run.isPending) return;
        run.mutate(undefined, {
          onError: (e) => toast.error('Could not write the digest', ideaRuleError(e).message),
        });
      }}
    >
      {run.isPending ? writing : 'Write it now'}
    </button>
  );
  const chip = (
    <span className="is-digest-chip">
      <IdeaIcon name="sparkle" size={12} />
      Weekly digest
    </span>
  );

  if (!isCurrent(digest, hidden)) {
    const on = status.settings.weeklyGrooming;
    const offer = `off:${projectId ?? ''}`;
    if (place === 'home' || !mayUse(on, rights, hidden.includes(offer))) return null;
    return (
      <div className="is-digest is-digest-slim" data-testid="digest-card">
        {chip}
        <span className="is-grow">
          <b>Weekly grooming is {on ? 'on' : 'off'}.</b>{' '}
          {on
            ? 'The next digest is written on Monday at 9:00.'
            : 'Turn it on for a digest every Monday at 9:00. The AI adds one sentence to it, within the daily cap.'}
        </span>
        {on ? (
          writeNow('is-btn is-btn-sm')
        ) : (
          <>
            <button
              type="button"
              className="is-btn is-btn-sm"
              disabled={settings.isPending}
              onClick={() => {
                turnedOn.current = true;
                settings.mutate(
                  { weeklyGrooming: true },
                  {
                    onError: (e) => {
                      turnedOn.current = false;
                      toast.error('Could not turn it on', ideaRuleError(e).message);
                    },
                  },
                );
              }}
            >
              Turn on
            </button>
            <button type="button" className="is-btn is-btn-ghost is-btn-sm" onClick={() => hide(offer)}>
              Hide
            </button>
          </>
        )}
      </div>
    );
  }

  const note = digestNote(digest.text);
  const created = new Date(digest.createdAt);
  const day = created.toLocaleDateString('en-GB', { weekday: 'long' });
  const when = `${day} ${created.getHours()}:${String(created.getMinutes()).padStart(2, '0')}`;
  const cost = costText(digest);
  return (
    <div className="is-digest" data-testid="digest-card">
      <div className="is-digest-head">
        {chip}
        <span className="is-muted" title={relativeTime(digest.createdAt)}>
          {when} · {run.isPending ? 'writing a new one…' : cost}
          {digest.ideasRead > 0 && ` · read ${digest.ideasRead} ${digest.ideasRead === 1 ? 'idea' : 'ideas'}`}
        </span>
      </div>
      {digest.items.length === 0 && <div className="is-digest-row">Nothing needs attention this week.</div>}
      {digest.items.map((item) => (
        <Finding
          key={item.kind}
          item={item}
          onOpenInbox={onOpenInbox}
          onOpen={(t) => (t.type === 'ticket' ? onOpenTicket(t.id) : onOpenIdea(t.id))}
        />
      ))}
      {digest.ai && note && (
        <div className="is-digest-note">
          <AiChip />
          <MarkdownRenderer untrusted docs={projectId ? { projectId } : undefined}>
            {note}
          </MarkdownRenderer>
        </div>
      )}
      <div className="is-digest-foot">
        Shown on the Idea Space home and in the Inbox. A digest is not a notification; nobody is pinged.{' '}
        <button type="button" className="is-digest-do" onClick={() => hide(digest.id)}>
          Hide
        </button>{' '}
        closes it
        {rights.write && (
          <>
            ; {writeNow('is-digest-do', 'a new one is being written')}
            {!run.isPending && ' makes a new one'}
          </>
        )}
        .
      </div>
    </div>
  );
}
