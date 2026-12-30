import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { assistApi, useAssistState, useBoardActions, useDesk, useHealth } from '../../api/assist';
import { createBatcher } from '../../hooks/invalidationBatcher';
import { topicsOf } from '../../hooks/invalidationTopics';
import { subscribeSSE } from '../../hooks/sseEvents';
import { extractError } from '../../api/extractError';
import type { BoardAction, BoardRound, Desk, HealthPanel, Insight, InsightChip } from '../../types/assist';
import { AiBoardContext } from '../ai/aiUi';
import { buildLogLink } from '../aiteam/logAddress';
import { AskBar, BoardSettings, ChoseOff, FirstLook, TeamsSay } from './BoardDesk';
import { BoardHead } from './BoardHead';
import { headBefore, headOf } from './boardHead';
import { Line, Skeleton } from './deskParts';
import { useAssist } from './AssistContext';
import { TicketPill } from './assistUi';
import {
  AskOnce,
  kept,
  SuggestionCards,
  SuggestionOpen,
  SuggestionsAbsent,
  useOnline,
  waiting,
} from './BoardSuggestions';
import { useSuggestionAnswers } from './useSuggestionAnswers';
import { PickButton } from './PickButton';
import { clockText, dayText, isRunning, lastFull } from './roundText';
import './assist.css';
import './boardHealth.css';
import { LineIcon } from '../ui/LineIcon';

const SEEN_KEY = (pid: string) => `kb-health-toast-${pid}`;

/** Text with ticket keys turned into pills. */
export function WithPills({ text, prefix, beforeOpen }: { text: string; prefix?: string; beforeOpen?: () => void }) {
  const re = new RegExp(`\\b(${prefix ?? '[A-Z][A-Z0-9]{1,5}'}-\\d+)\\b`, 'g');
  const parts: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<TicketPill key={`${m.index}`} id={m[1]} beforeOpen={beforeOpen} />);
    last = m.index + m[1].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

const SNOOZES = [
  { id: '1', text: '1 hour' },
  { id: '4', text: '4 hours' },
  { id: '24', text: 'Until tomorrow' },
  { id: '168', text: 'For a week' },
];

const SLEEPS: Record<string, string> = {
  '1': 'for 1 hour',
  '4': 'for 4 hours',
  '24': 'until tomorrow',
  '168': 'for a week',
};

/** One finding: the ticket, one sentence, and Snooze and Dismiss (or Restore). */
function InsightRow({
  ins,
  asked,
  offline,
  onChanged,
  onLeave,
}: {
  ins: Insight;
  /** Why the buttons are off, when the connection is lost. */
  offline?: string;
  /** A suggestion about its ticket waits above. */
  asked: boolean;
  /** Reads the list again; `said` is what happened to the finding. */
  onChanged: (said?: string) => void;
  onLeave: () => void;
}) {
  const ctx = useAssist();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, said?: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged(said);
    } catch (e) {
      setError(extractError(e));
    } finally {
      setBusy(false);
    }
  };
  const restorable = ins.state === 'snoozed' || ins.state === 'dismissed';
  const ticket = ins.ticketId;
  const name = ticket ?? ins.title;
  return (
    <li className="bai-row" data-testid={`insight-${ins.kind}`}>
      <div className="bai-grow">
        <p>
          {ticket && !ins.title.includes(ticket) && (
            <>
              <button
                type="button"
                className="bai-key"
                title={`Open ${ticket}`}
                onClick={() => {
                  onLeave();
                  ctx?.onOpenTicket(ticket);
                }}
              >
                {ticket}
              </button>{' '}
            </>
          )}
          <span className="bai-name">
            <WithPills text={ins.title} beforeOpen={onLeave} />
          </span>
        </p>
        <p className="bai-muted bai-small">
          {restorable ? sleepsText(ins) : ins.detail}
          {asked && ' I ask above.'}
        </p>
        {error && (
          <p className="bai-small bai-name" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="bai-acts">
        {restorable ? (
          <button
            type="button"
            className="bai-btn"
            aria-label={`Restore: ${ins.title}`}
            title={offline}
            aria-disabled={busy || !!offline}
            onClick={() => !busy && !offline && void run(() => assistApi.insight(ins.id, 'restore'))}
          >
            Restore
          </button>
        ) : (
          <>
            <PickButton
              name="Snooze"
              label={`Snooze: ${ins.title}`}
              className="bai-btn"
              options={SNOOZES}
              onChoose={(h) =>
                void run(() => assistApi.insight(ins.id, 'snooze', Number(h)), `${name} sleeps ${SLEEPS[h]}.`)
              }
            >
              <LineIcon name="clock" size={13} /> Snooze
            </PickButton>
            <button
              type="button"
              className="bai-btn"
              aria-label={`Dismiss: ${ins.title}`}
              title={offline}
              aria-disabled={busy || !!offline}
              onClick={() =>
                !busy &&
                !offline &&
                void run(
                  () => assistApi.insight(ins.id, 'dismiss'),
                  `${name} is dismissed. It comes back only if it gets worse.`,
                )
              }
            >
              Dismiss
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** Why a finding is not in the list. */
function sleepsText(ins: Insight): string {
  if (ins.state === 'snoozed') {
    if (!ins.snoozedUntil) return 'Sleeps for now.';
    const until = new Date(ins.snoozedUntil);
    const day = dayText(until);
    return `Sleeps until ${day === 'today' ? clockText(until) : day.replace(/^on /, '')}.`;
  }
  const at = new Date(ins.updatedAt);
  const month = at.toLocaleDateString('en-GB', { month: 'long' });
  return `Dismissed on ${at.getDate()} ${month}. It comes back only if it gets worse.`;
}

/** What the last full round has to say about itself: it failed, or it had to do without AI. */
function RoundNote({
  panel,
  onRetry,
  onConnect,
  onUsage,
}: {
  panel: HealthPanel;
  onRetry: () => void;
  onConnect: () => void;
  onUsage: () => void;
}) {
  const retry = useRef<HTMLButtonElement>(null);
  const last = lastFull(panel.rounds);
  const failed = !!last?.error;

  useEffect(() => {
    if (failed) retry.current?.focus();
  }, [failed]);

  if (panel.paused && !failed) {
    return (
      <Line tone="warn">
        This project is paused. I look, and I change nothing by myself until it goes on. Your yes still counts.
      </Line>
    );
  }
  if (!last?.endedAt) return null;
  if (failed) {
    // the AI part failed, or the round itself did: then nothing may have been counted
    const why =
      last.ai === 'used'
        ? `Couldn't finish the AI part of the round at ${clockText(new Date(last.endedAt))}. What I counted is here. Nothing is lost.`
        : last.error;
    return (
      <Line
        tone="bad"
        after={
          <button ref={retry} type="button" className="bai-link" onClick={onRetry}>
            Try again
          </button>
        }
      >
        {why}
      </Line>
    );
  }
  return <LeftOutNote panel={panel} ai={last.ai} onConnect={onConnect} onUsage={onUsage} />;
}

/** Whether the AI is left out because nobody is signed in. */
const noAccount = (panel: HealthPanel) =>
  lastFull(panel.rounds)?.ai === 'not_ready' && !!panel.notReady && panel.notReady.account;

/** Why the last round did without AI, when that is something the person can act on or wait for. */
function LeftOutNote({
  panel,
  ai,
  onConnect,
  onUsage,
}: {
  panel: HealthPanel;
  ai: BoardRound['ai'];
  onConnect: () => void;
  onUsage: () => void;
}) {
  // nothing to say once somebody has signed in: the next round can ask
  if (ai === 'not_ready' && panel.notReady) {
    // signing in helps, or something else is missing and the server says what
    if (!panel.notReady.account) return <Line tone="warn">{panel.notReady.why} Until then I only count.</Line>;
    return (
      <Line
        tone="warn"
        after={
          <button type="button" className="bai-link" onClick={onConnect}>
            Connect an account
          </button>
        }
      >
        No Claude account is connected, so I can only count. Your yes, no and Undo still work.
      </Line>
    );
  }
  if (ai === 'limit') {
    const next = panel.nextFull ? new Date(panel.nextFull) : null;
    return (
      <Line
        tone="warn"
        after={
          <button type="button" className="bai-link" onClick={onUsage}>
            See what you keep
          </button>
        }
      >
        Held back by your limit. I counted without AI.
        {next && ` It is tried again ${dayText(next)} at ${clockText(next)}.`}
      </Line>
    );
  }
  return null;
}

/** The four numbers of the daily digest. */
function Numbers({ digest }: { digest: NonNullable<HealthPanel['digest']> }) {
  return (
    <section className="bai-stack" data-testid="health-digest">
      <h2 className="bai-home-h2">Yesterday in numbers</h2>
      <dl className="bai-facts">
        {(
          [
            ['Done', digest.done.length],
            ['In progress', digest.inProgress.length],
            ['Blocked', digest.blocked.length],
            ['Docs pages out of date', digest.stalePages ?? 0],
          ] as const
        ).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** "1 snoozed, 2 dismissed", which opens both lists beside the page. */
function HiddenLink({ panel, onOpen }: { panel: HealthPanel; onOpen: () => void }) {
  const words = (
    [
      ['snoozed', panel.snoozed.length],
      ['dismissed', panel.dismissed.length],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([name, n]) => `${n} ${name}`)
    .join(', ');
  if (!words) return null;
  return (
    <button type="button" className="bai-link" data-hidden-link onClick={onOpen}>
      {words}
    </button>
  );
}

/** When the person looked at the desk before this time; a first look shows the last day. */
const DAY_MS = 24 * 3600 * 1000;
/**
 * Notes the visit and returns where "Done for you" starts: the person's visit before this one. Null until the answer
 * is there, so that nothing is read with the visit that was just noted.
 */
function useVisit(projectId: string): string | null {
  const [since, setSince] = useState<string | null>(null);
  const noted = useRef<string>('');
  useEffect(() => {
    if (!projectId || noted.current === projectId) return;
    noted.current = projectId;
    const dayAgo = () => new Date(Date.now() - DAY_MS).toISOString();
    assistApi.visit(projectId).then(
      (seen) => setSince(seen.since ?? dayAgo()),
      () => setSince(dayAgo()),
    );
  }, [projectId]);
  return since;
}

/** How long "Checked just now" stands. */
const NEWS_MS = 10000;

/**
 * How many suggestions a full round brought while the page was open, for ten seconds after it ended. `end`: when the
 * last full round ended; undefined while that is not known.
 */
function useNews(items: BoardAction[] | undefined, end: string | null | undefined): number {
  const seen = useRef<{ ids: Set<string>; end: string | null } | null>(null);
  const [news, setNews] = useState(0);
  useEffect(() => {
    if (!items || end === undefined) return;
    const ids = items.filter((i) => i.state === 'suggested').map((i) => i.id);
    const was = seen.current;
    const fresh = was ? ids.filter((id) => !was.ids.has(id)).length : 0;
    // suggestions are written before their round ends: they are held against what was there at the end before
    if (was && (was.end === end || !fresh)) return;
    seen.current = { ids: new Set(ids), end };
    if (fresh) setNews(fresh);
  }, [items, end]);
  useEffect(() => {
    if (!news) return;
    const timer = setTimeout(() => setNews(0), NEWS_MS);
    return () => clearTimeout(timer);
  }, [news]);
  return news;
}

/**
 * A held Enter presses one button of the page, not also the one that takes its place: opening, answering and
 * going on to the next suggestion move the focus to a button each time.
 */
function pressOnce(e: Event) {
  const { key, repeat, target } = e as KeyboardEvent;
  if (repeat && key === 'Enter' && target instanceof HTMLButtonElement) e.preventDefault();
}

/** The keys that answer the first suggestion, or move to it, while the focus is on the heading of the page. */
function headingKey(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const page = (e.currentTarget as HTMLElement).closest('dialog');
  const key = e.key.toLowerCase();
  // the newest row may have nothing to undo: the first one that has
  const row =
    key === 'u'
      ? page?.querySelector<HTMLElement>('[data-row="done"] [data-key="u"]')?.closest<HTMLElement>('[data-row]')
      : page?.querySelector<HTMLElement>('[data-row="ask"]');
  if (!row) return;
  if (key === 'arrowdown') {
    // the answer of the row first: a ticket key stands before it in the row
    (row.querySelector<HTMLButtonElement>('[data-key="y"]') ?? row.querySelector('button'))?.focus();
  } else if (key === 'y' || key === 'n' || key === 'u') {
    row.querySelector<HTMLButtonElement>(`[data-key="${key}"]:not([data-leads])`)?.click();
  } else return;
  e.preventDefault();
  e.stopPropagation();
}

/** Whether the board has nothing to tell yet: no full round, and no look found anything. */
function noneYet(panel: HealthPanel): boolean {
  return !lastFull(panel.rounds) && !panel.digest && !panel.needsAction.length;
}

/** The findings: what is stuck, late or missing, and the way to those put away. */
function Found({
  panel,
  asked,
  offline,
  hiddenOpen,
  onHidden,
  onChanged,
  onLeave,
}: {
  panel: HealthPanel;
  /** The tickets a suggestion waits for. */
  asked: ReadonlySet<string>;
  offline?: string;
  hiddenOpen: boolean;
  onHidden: () => void;
  onChanged: () => void;
  onLeave: () => void;
}) {
  const placed = useRef<string[]>([]);
  const rows = kept(panel.needsAction, placed.current);
  useEffect(() => {
    placed.current = rows.map((row) => row.id);
  });
  const [said, setSaid] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  // the button of a finding goes with its row: the focus stays in the list
  useEffect(() => {
    if (said && document.activeElement === document.body) section.current?.querySelector('button')?.focus();
  }, [said, panel.needsAction]);
  const wasOpen = useRef(hiddenOpen);
  useEffect(() => {
    // closing the list of those put away gives the focus back to what opened it
    if (wasOpen.current && !hiddenOpen) section.current?.querySelector<HTMLElement>('[data-hidden-link]')?.focus();
    wasOpen.current = hiddenOpen;
  }, [hiddenOpen]);
  return (
    <section className="bai-stack" ref={section}>
      <div className="bai-top">
        <h2 className="bai-home-h2">What I found</h2>
        <span className="bai-count" data-testid="found-count">
          {panel.foundTotal ? `${rows.length} of ${panel.foundTotal}` : rows.length}
        </span>
      </div>
      {rows.length ? (
        <ul className="bai-rows">
          {rows.map((ins) => (
            <InsightRow
              key={ins.id}
              ins={ins}
              offline={offline}
              asked={!!ins.ticketId && asked.has(ins.ticketId)}
              onChanged={(words) => {
                setSaid(words ?? null);
                onChanged();
              }}
              onLeave={onLeave}
            />
          ))}
        </ul>
      ) : (
        <p className="bai-muted">Nothing is stuck, late or missing.</p>
      )}
      <p>
        <HiddenLink panel={panel} onOpen={onHidden} /> {said && <output className="bai-small bai-name">{said}</output>}
      </p>
    </section>
  );
}

/** The findings put away, each with the way back; it stands where the right column is. */
function Hidden({
  panel,
  offline,
  onClose,
  onChanged,
  onLeave,
}: {
  panel: HealthPanel;
  offline?: string;
  onClose: () => void;
  onChanged: () => void;
  onLeave: () => void;
}) {
  const rows = [...panel.snoozed, ...panel.dismissed];
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    section.current?.querySelector('button')?.focus();
  }, [rows.length]);
  return (
    <section className="bai-stack" ref={section} data-testid="hidden-findings">
      <h2 className="bai-home-h2">Snoozed and dismissed</h2>
      <ul className="bai-rows">
        {rows.map((ins) => (
          <InsightRow key={ins.id} ins={ins} offline={offline} asked={false} onChanged={onChanged} onLeave={onLeave} />
        ))}
      </ul>
      <div>
        <button type="button" className="bai-btn" onClick={onClose}>
          Close
        </button>
      </div>
    </section>
  );
}

/** Why nothing is asked and changed here, or why the AI is left out, above the lists. */
function Notes({
  panel,
  desk,
  running,
  counted,
  offline,
  readOnly,
  onRetry,
  onConnect,
  onUsage,
  onSettings,
}: {
  panel: HealthPanel;
  desk: Desk;
  running: boolean;
  /** "Check the board now" was pressed on a board that is off. */
  counted: boolean;
  /** When the board last said something, while the connection is lost. */
  offline: number | null;
  readOnly: boolean;
  onRetry: () => void;
  onConnect: () => void;
  onUsage: () => void;
  onSettings: () => void;
}) {
  const off = desk.mode === 'off' && !!desk.chosen;
  return (
    <>
      {offline !== null && (
        <Line tone="warn">Not connected. This is what the board last said, at {clockText(new Date(offline))}.</Line>
      )}
      {readOnly && (
        <Line icon="lock">You can read this project, not change it. A member who can change it answers here.</Line>
      )}
      {off && counted && (
        <output className="bai-small bai-name">Counted just now, without AI. Nothing was changed.</output>
      )}
      {!off && desk.chosen && desk.aiOn === false && (
        <Line
          testId="no-ai"
          after={
            <button type="button" className="bai-link" onClick={onSettings}>
              Turn it on in Settings
            </button>
          }
        >
          AI help with the round is off. I count what is stuck and late, and I do not tag or link.
        </Line>
      )}
      {!running && !off && <RoundNote panel={panel} onRetry={onRetry} onConnect={onConnect} onUsage={onUsage} />}
    </>
  );
}

/** How long the settings take to close. */
const CLOSE_MS = 180;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * The page "Board AI": today in three lines, what needs a yes, what was done, what the teams say and what was found,
 * with the settings of its round. Before somebody chose for the project it shows the first look.
 */
export function BoardHealthPanel({ onClose }: { onClose: () => void }) {
  const ctx = useAssist();
  const projectId = ctx?.projectId ?? '';
  const { openAiTab } = useContext(AiBoardContext);
  const panel = useHealth(projectId);
  const actions = useBoardActions(projectId);
  const refetchActions = actions.refetch;
  const since = useVisit(projectId);
  const desk = useDesk(projectId, since);
  const refetchDesk = desk.refetch;
  // a yes, a no and an undo change the lines of today too
  const reread = useCallback(async () => {
    await Promise.all([refetchActions(), refetchDesk()]);
  }, [refetchActions, refetchDesk]);
  const answers = useSuggestionAnswers(reread);
  const { openId, asking, close: closeSuggestion, cancelAsk } = answers;
  const [hidden, setHidden] = useState(false);
  const online = useOnline();
  const [settings, setSettings] = useState<'closed' | 'open' | 'closing'>('closed');
  const [pressing, setPressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counted, setCounted] = useState(false);
  // what had the focus before the page: it gets it back
  const [asker] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      const free = !document.activeElement || document.activeElement === document.body;
      if (free && asker instanceof HTMLElement && asker.isConnected) asker.focus();
    },
    [asker],
  );
  const retry = useRef<HTMLButtonElement>(null);
  const loadFailed = (!panel.data && panel.isError) || (!desk.data && desk.isError);
  useEffect(() => {
    if (loadFailed) retry.current?.focus();
  }, [loadFailed]);
  const news = useNews(actions.data?.items, panel.data && (lastFull(panel.data.rounds)?.endedAt ?? null));
  const title = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLDialogElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const refetch = panel.refetch;

  useEffect(() => {
    if (!projectId) return;
    void assistApi.healthSeen(projectId);
    try {
      localStorage.setItem(SEEN_KEY(projectId), new Date().toISOString());
    } catch {
      /* storage unavailable */
    }
  }, [projectId]);

  useEffect(() => {
    const dialog = page.current;
    // the keys of the two lists work from the heading of "Needs your yes" and from the title
    const onKey = (e: KeyboardEvent) => {
      pressOnce(e);
      const at = e.target as HTMLElement;
      if (at === title.current || at.matches('[data-testid="needs-yes"] h2')) headingKey(e);
    };
    dialog?.addEventListener('keydown', onKey);
    return () => dialog?.removeEventListener('keydown', onKey);
  }, []);

  const read = !!panel.data && !!desk.data && (!!actions.data || actions.isError);
  const focused = useRef(false);
  useEffect(() => {
    // the heading of "Needs your yes" takes the focus, unless "Try again" already has it
    const dialog = page.current;
    if (!dialog) return;
    const free = !dialog.contains(document.activeElement) || document.activeElement === title.current;
    if (!free || focused.current) return;
    focused.current = read;
    (dialog.querySelector<HTMLElement>('[data-testid="needs-yes"] h2') ?? title.current)?.focus();
  }, [read]);

  // a round that starts or ends somewhere else shows at once
  useEffect(
    () =>
      subscribeSSE((data) => {
        if (!data.includes(projectId)) return;
        if (data.includes('board_ai.round')) void refetch();
        // a round writes its suggestions before it ends, and another window may answer one
        if (data.includes('board_ai.round') || data.includes('board_ai.action')) void reread();
      }),
    [projectId, refetch, reread],
  );

  // while a suggestion is open, a change of a ticket can change what it says; such an announcement names no project,
  // and a run sends many
  useEffect(() => {
    if (!openId) return;
    const burst = createBatcher(() => void refetchActions());
    const stop = subscribeSSE((data) => {
      if (topicsOf(data)?.includes('tickets')) burst.push(['tickets']);
    });
    return () => {
      burst.cancel();
      stop();
    };
  }, [openId, refetchActions]);

  useEffect(() => {
    if (settings !== 'closing') return;
    const timer = setTimeout(() => setSettings('closed'), reducedMotion() ? 0 : CLOSE_MS);
    return () => clearTimeout(timer);
  }, [settings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc closes what lies on top: the question, the open suggestion, the settings, then the panel
      if (asking) return cancelAsk();
      if (openId) return closeSuggestion();
      if (hidden) return setHidden(false);
      if (settings !== 'open') return onClose();
      gear.current?.focus();
      setSettings('closing');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [settings, hidden, onClose, asking, openId, cancelAsk, closeSuggestion]);

  const p = panel.data;
  const running = pressing || isRunning(p?.rounds ?? []);
  const opened = actions.data?.items.find((i) => i.id === openId);
  const nextUp = actions.data?.items.find((i) => i.id !== openId && i.state === 'suggested');
  const asked = new Set(waiting(actions.data, answers).map((i) => i.ticketId));
  const d = desk.data;
  const firstLook = !!d && d.chosen === null;

  const logHref = buildLogLink(projectId, { filters: { member: 'board-ai' }, entry: null });
  const check = async () => {
    if (running) return;
    setPressing(true);
    setSettings('closed');
    setHidden(false);
    closeSuggestion();
    setError(null);
    try {
      await assistApi.runHealth(projectId);
      await Promise.all([refetch(), reread()]);
      setCounted(desk.data?.mode === 'off');
    } catch (e) {
      setError(extractError(e));
    } finally {
      setPressing(false);
    }
  };

  const offline = online ? undefined : 'Not connected';
  const canChange = actions.data?.canChange ?? false;
  const off = !!d && d.mode === 'off' && !!d.chosen;
  const waits = actions.data ? waiting(actions.data, answers).filter((i) => i.state === 'suggested').length : 0;
  const first = !!p && noneYet(p) && !running;
  const head =
    p && d
      ? headOf({ project: ctx?.projectName ?? '', panel: p, desk: d, running, news, waiting: waits, first })
      : headBefore(ctx?.projectName ?? '');
  const openSettings = () => {
    closeSuggestion();
    setSettings('open');
  };
  const leaveFor = (tab: 'accounts' | 'usage') => {
    onClose();
    openAiTab?.(tab);
  };
  const quiet = !p?.foundTotal && !p?.needsAction.length;

  let found: ReactNode = null;
  if (p && d) {
    found = (
      <Found
        panel={p}
        asked={asked}
        offline={offline}
        hiddenOpen={hidden}
        onHidden={() => setHidden(true)}
        onChanged={() => void refetch()}
        onLeave={onClose}
      />
    );
    if (off && !counted) found = <ChoseOff desk={d} onSettings={openSettings} />;
    else if (quiet && !waits) {
      found = (
        <div className="bai-stack">
          <h2 className="bai-home-h2">Nothing to do here</h2>
          <p>I tell you when a ticket is stuck or late, or when something needs your yes.</p>
          <p>
            <HiddenLink panel={p} onOpen={() => setHidden(true)} />
          </p>
        </div>
      );
    }
  }

  return (
    <div
      className="ai-overlay bh-over"
      style={{ zIndex: 1050 }}
      // only a click beside the page closes it
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      {/* not modal: the chat beside it stays usable, and what closes on a key knows it by data-over-board */}
      <dialog ref={page} open className="bai bh-panel" aria-label="Board AI" data-testid="board-health" data-over-board>
        <div className="bai-home is-ai">
          <BoardHead
            head={head}
            news={news > 0}
            titleRef={title}
            onClose={onClose}
            ways={
              // the first look is a page of its own: nothing but its three choices and the way out
              !firstLook && (
                <>
                  <button
                    type="button"
                    className={settings !== 'open' ? 'is-here' : 'bai-link'}
                    aria-current={settings !== 'open' ? 'page' : undefined}
                    onClick={() => {
                      setHidden(false);
                      setSettings('closed');
                      closeSuggestion();
                    }}
                  >
                    Today
                  </button>
                  <a className="bai-link" href={logHref}>
                    Log
                  </a>
                  <button
                    ref={gear}
                    type="button"
                    className={settings === 'open' ? 'is-here' : 'bai-link'}
                    aria-expanded={settings === 'open'}
                    onClick={() => {
                      closeSuggestion();
                      setSettings((v) => (v === 'open' ? 'closing' : 'open'));
                    }}
                  >
                    Settings
                  </button>
                  <button
                    type="button"
                    className="bai-btn"
                    title={offline ?? 'A full round: it may tidy, and uses your Claude plan'}
                    aria-disabled={running || !!offline}
                    onClick={() => !offline && void check()}
                  >
                    {running && <span className="bai-spin" aria-hidden="true" />}
                    {running ? 'Checking the board' : 'Check the board now'}
                  </button>
                  {p?.usesPlan && !noAccount(p) && <span className="bai-plan">Uses your Claude plan</span>}
                </>
              )
            }
          />
          {error && <Line tone="bad">{error}</Line>}
          {p && settings !== 'closed' && (
            <div
              className={settings === 'closing' ? 'bh-schedule is-closing' : 'bh-schedule'}
              data-testid="health-settings"
            >
              <div>
                <BoardSettings
                  projectId={projectId}
                  mode={d?.mode ?? null}
                  cfg={p.schedule}
                  nextFull={p.nextFull}
                  canChange={canChange}
                  onSaved={async () => {
                    await Promise.all([refetch(), refetchDesk()]);
                  }}
                  onError={setError}
                />
              </div>
            </div>
          )}
          {opened && settings === 'closed' && (
            <SuggestionOpen
              key={opened.id}
              next={nextUp}
              item={opened}
              canChange={canChange}
              paused={p?.paused ?? false}
              updatedAt={actions.dataUpdatedAt}
              answers={answers}
              onLeave={onClose}
              onSettings={openSettings}
            />
          )}
          {firstLook && settings === 'closed' && (
            <FirstLook
              projectId={projectId}
              canChange={d.canChange}
              noTeam={d.noTeam}
              nextFull={d.day.nextFull}
              onChosen={async () => {
                await Promise.all([refetch(), refetchDesk()]);
                // the button that was pressed goes with the first look
                title.current?.focus();
              }}
            />
          )}
          {/* held until the desk answered: a board nobody chose for starts with the first look */}
          {p && d && settings === 'closed' && !opened && !firstLook && (
            <SuggestionCards
              data={actions.data}
              checked={!!lastFull(p.rounds)?.endedAt}
              quiet={quiet}
              paused={p.paused ?? false}
              answers={answers}
              onLeave={onClose}
              onSettings={openSettings}
              since={since ?? undefined}
              logHref={logHref}
              off={off}
              held={
                !actions.data && (actions.isError || actions.isPending) ? (
                  <SuggestionsAbsent failed={actions.isError} onRetry={() => void refetchActions()} />
                ) : undefined
              }
              before={
                <Notes
                  panel={p}
                  desk={d}
                  running={running}
                  counted={counted}
                  offline={online ? null : actions.dataUpdatedAt || panel.dataUpdatedAt}
                  readOnly={!d.canChange || actions.data?.canChange === false}
                  onRetry={() => void check()}
                  onConnect={() => leaveFor('accounts')}
                  onUsage={() => leaveFor('usage')}
                  onSettings={openSettings}
                />
              }
              after={found}
              side={
                hidden ? (
                  <Hidden
                    panel={p}
                    offline={offline}
                    onClose={() => setHidden(false)}
                    onChanged={() => void refetch()}
                    onLeave={onClose}
                  />
                ) : (
                  <>
                    <TeamsSay desk={d} noAccount={noAccount(p)} first={first} onLeave={onClose} />
                    {!off && !first && p.digest && <Numbers digest={p.digest} />}
                  </>
                )
              }
              swapSide={hidden}
            />
          )}
          {!read && !loadFailed && !firstLook && <Skeleton />}
          {loadFailed && (
            <Line
              tone="bad"
              after={
                <button
                  ref={retry}
                  type="button"
                  className="bai-link"
                  onClick={() => void Promise.all([refetch(), refetchDesk()])}
                >
                  Try again
                </button>
              }
            >
              Couldn&apos;t load the desk of Board AI.
            </Line>
          )}
          {d && !firstLook && settings === 'closed' && (
            <AskBar
              off={offline ?? (p && noAccount(p) ? 'No Claude account is connected' : undefined)}
              onAsk={(text) => {
                onClose();
                // from the desk a new chat opens, about this project
                ctx?.ask({ scope: 'project', text, fresh: true });
              }}
            />
          )}
        </div>
        {asking && <AskOnce asking={asking} answers={answers} />}
      </dialog>
    </div>
  );
}

/** "Board AI checked the board" toast with what it counted, Open and Snooze all; gone after ten seconds. */
export function BoardHealthToast() {
  const ctx = useAssist();
  const projectId = ctx?.projectId ?? '';
  const st = useAssistState(projectId);
  // the round whose toast was closed: the next round brings its own
  const [closed, setClosed] = useState<string | null>(null);
  const last = st.data?.lastCheck ?? null;
  const unseen = st.data?.unseenInsights ?? 0;
  const enabled = !!st.data?.health.badgeToast;
  const answered = !!st.data;
  // a full round that found nothing new is over with: what a later look finds brings no toast
  useEffect(() => {
    if (!answered || !last || unseen) return;
    try {
      const seen = localStorage.getItem(SEEN_KEY(projectId));
      if (!seen || seen < last) localStorage.setItem(SEEN_KEY(projectId), last);
    } catch {
      /* storage unavailable */
    }
  }, [answered, projectId, last, unseen]);
  let seenAt: string | null = null;
  try {
    seenAt = localStorage.getItem(SEEN_KEY(projectId));
  } catch {
    seenAt = null;
  }
  const shown =
    !!ctx &&
    !ctx.healthOpen &&
    enabled &&
    !!last &&
    closed !== `${projectId}:${last}` &&
    !!unseen &&
    !(seenAt && seenAt >= last);
  // only the line of counts is read from the desk
  const [since] = useState(() => new Date().toISOString());
  const desk = useDesk(projectId, shown ? since : null);
  const done = useCallback(() => {
    try {
      if (last) localStorage.setItem(SEEN_KEY(projectId), last);
    } catch {
      /* storage unavailable */
    }
    setClosed(`${projectId}:${last}`);
  }, [projectId, last]);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(done, NEWS_MS);
    return () => clearTimeout(timer);
  }, [shown, done]);
  if (!ctx || !shown) return null;
  return (
    <div
      className="ai-root as-tile"
      style={{
        position: 'fixed',
        right: 24,
        bottom: 24,
        zIndex: 1200,
        width: 380,
        boxShadow: '0 12px 32px rgba(30,42,34,0.18)',
      }}
      role="status"
      data-testid="health-toast"
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <span style={{ color: '#2E6F40', fontWeight: 800 }}>
          <LineIcon name="check" size={14} />
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700 }}>Board AI checked the board</div>
          <div className="ai-hint">
            {desk.data?.line ?? `${unseen} thing${unseen !== 1 ? 's need' : ' needs'} attention.`}
          </div>
        </div>
        <button type="button" className="ai-icobtn" aria-label="Close" onClick={done}>
          <LineIcon name="close" size={14} />
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="ai-btn ai-btn-primary ai-btn-sm"
          onClick={() => {
            done();
            ctx.setHealthOpen(true);
          }}
        >
          Open
        </button>
        <button
          type="button"
          className="ai-btn ai-btn-sm"
          onClick={async () => {
            done();
            await assistApi.snoozeAll(projectId);
          }}
        >
          Snooze all
        </button>
      </div>
    </div>
  );
}

const ChipsContext = createContext<Record<string, InsightChip>>({});

/** Insight chips by ticket, for board cards. */
export function InsightChipsProvider({ chips, children }: { chips: InsightChip[]; children: ReactNode }) {
  const map: Record<string, InsightChip> = {};
  for (const c of chips) map[c.ticketId] = c;
  return <ChipsContext.Provider value={map}>{children}</ChipsContext.Provider>;
}

/** The insight chip on a card ("Stuck 6 days"; hover shows why) (A1). */
export function CardInsightChip({ ticketId }: { ticketId: string }) {
  const chip = useContext(ChipsContext)[ticketId];
  const ctx = useAssist();
  if (!chip) return null;
  return (
    <div style={{ display: 'flex' }}>
      <button
        type="button"
        className="as-insight-chip"
        title={chip.why}
        data-testid="card-insight-chip"
        onClick={(e) => {
          e.stopPropagation();
          ctx?.setHealthOpen(true);
        }}
      >
        <LineIcon name="sparkle" size={13} /> {chip.label}
      </button>
    </div>
  );
}
