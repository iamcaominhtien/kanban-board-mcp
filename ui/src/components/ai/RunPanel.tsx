import { useEffect, useRef, useState, type ReactNode } from 'react';
import { aiApi, isActive, useAiMutation, useTicketRuns } from '../../api/ai';
import type { Ticket } from '../../types';
import type { BoardRun } from '../../types/ai';
import { useToast } from '../Toast';
import { useScheduleList } from '../../api/schedules';
import { useSchedules } from '../schedules/SchedulesContext';
import { CalendarIcon, ChevronIcon, ListIcon, PlayIcon } from '../schedules/schedulesUi';
import { ResumeAllDialog } from './AiKillSwitch';
import { PAUSE_COLOR, PauseGlyph, PausedStrip, clockTime, pausedSummary } from './pausedUi';
import { AccountNote } from './accounts/AccountBanner';
import { SignInAgainButton } from './accounts/SignedOutBanners';
import './accounts/accountsMember.css';
import { AiAvatar, RunStateChip, SparkleIcon, fmtElapsed, secondsSince, useAiBoardState, useNow } from './aiUi';
import { useReadOnly } from './questions/useReadOnly';
import { NO_RIGHT } from './release/releaseLogic';
import { Note, TextLink } from './release/releaseParts';
import { useStartAnyway, type StartAnyway, type StartProblem } from './release/useStartAnyway';
import { LineIcon } from '../ui/LineIcon';
import { useRunStepsCount } from '../../api/runCounters';

// The run view and its parts live in RunView.tsx; the ticket's AI activity in activity/AiActivity.tsx
export { RunView } from './RunView';
export { RunTree as RunSteps } from './run/RunTree';

/** The dot on the Run button while a run is active: it pulses while the AI works. A run that only waits has none. */
function RunDot({ state }: Readonly<{ state: BoardRun['state'] }>) {
  if (!isActive(state) || state === 'queued') return null;
  return (
    <span
      className={state === 'running' || state === 'starting' ? 'ai-pulse' : undefined}
      style={{
        position: 'absolute',
        top: -2,
        right: -2,
        width: 9,
        height: 9,
        borderRadius: '50%',
        background: state === 'needs_input' ? '#5B6F86' : '#2E6F40',
        border: '1.5px solid #fff',
      }}
    />
  );
}

/** Why the run did not start, under the Run button of the ticket. */
function HeaderProblem({ problem }: Readonly<{ problem: StartProblem }>) {
  return (
    <div className="rl rl-start-problem">
      <Note
        tone="bad"
        action={
          problem.again && (
            <TextLink focus onClick={problem.again}>
              Try again
            </TextLink>
          )
        }
      >
        {problem.text}
      </Note>
    </div>
  );
}

/** The menu beside Run. `canRun` is false when no run can start now; `count` is the ticket's schedules. */
function RunMenu({
  count,
  canRun,
  onRun,
  onSchedule,
  onView,
  onClose,
}: Readonly<{
  count: number;
  canRun: boolean;
  onRun: () => void;
  onSchedule: () => void;
  onView: () => void;
  onClose: () => void;
}>) {
  const pick = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <div className="sc-menu ai-root" role="menu" data-testid="run-menu">
      {canRun && (
        <button type="button" role="menuitem" className="ai-mi" data-testid="menu-run-now" onClick={pick(onRun)}>
          <PlayIcon size={14} /> Run now
        </button>
      )}
      <button type="button" role="menuitem" className="ai-mi" data-testid="menu-schedule" onClick={pick(onSchedule)}>
        <CalendarIcon size={14} /> Schedule a run…
      </button>
      <div className="sc-menu-sep" />
      <button
        type="button"
        role="menuitem"
        className="ai-mi"
        data-testid="menu-view-schedules"
        style={{ color: '#5B6B60' }}
        onClick={pick(onView)}
      >
        <ListIcon size={14} /> View schedules for this ticket
        {count > 0 && (
          <span className="ai-tab-count" style={{ marginLeft: 'auto' }}>
            {count}
          </span>
        )}
      </button>
    </div>
  );
}

/**
 * Sparkle Run button for the ticket header, with a pulsing dot while a run is active. Its menu starts a run now,
 * schedules one, or shows the ticket's schedules.
 */
export function RunHeaderButton({ ticket, active, onClick }: { ticket: Ticket; active: boolean; onClick: () => void }) {
  const { runsByTicket, members } = useAiBoardState();
  const { openEditor, viewForTicket } = useSchedules();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLSpanElement>(null);
  const schedules = useScheduleList(ticket.projectId, ticket.id);
  const run = runsByTicket.get(ticket.id);
  const assignee = ticket.assignee ? members.get(ticket.assignee) : undefined;
  const canRun = !!assignee && !(run && isActive(run.state));
  const runMut = useAiMutation(() => aiApi.run(ticket.id));
  const starter = useStartAnyway(ticket, async () => {
    await runMut.mutateAsync(undefined);
    if (!active) onClick();
  });
  const readOnly = useReadOnly(ticket.projectId);
  const count = schedules.data?.items.length ?? 0;
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [menu]);
  const off = canRun && readOnly;
  const runWith = readOnly ? NO_RIGHT : `Start a run with ${assignee?.name}`;
  const runTitle = canRun ? runWith : 'AI runs';
  const border = (on: boolean) => `1px solid ${on ? '#2E6F40' : '#E3E8E5'}`;
  return (
    <span ref={menuRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => {
          // With a team assigned and nothing running, the sparkle is the Run button; it then shows the run
          if (!canRun) onClick();
          else if (!readOnly && !starter.busy) void starter.start();
        }}
        aria-disabled={off || undefined}
        aria-busy={starter.busy || undefined}
        aria-label={canRun ? `Run ${assignee?.name}` : 'AI runs'}
        title={runTitle}
        data-testid="ticket-ai-tab"
        data-can-run={canRun ? 'true' : undefined}
        style={{
          minWidth: 30,
          padding: canRun ? '0 10px' : 0,
          gap: 5,
          fontSize: 12.5,
          fontWeight: 700,
          fontFamily: 'inherit',
          height: 30,
          borderRadius: '8px 0 0 8px',
          border: border(active),
          background: active ? '#F1F8F3' : '#fff',
          color: off ? '#5B6B60' : '#2E6F40',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: off ? 'default' : 'pointer',
        }}
      >
        {starter.busy ? <span className="ck-spin" /> : <SparkleIcon size={14} />}
        {canRun && 'Run'}
      </button>
      <button
        type="button"
        onClick={() => setMenu((v) => !v)}
        aria-label="Run options"
        aria-haspopup="menu"
        aria-expanded={menu}
        title="Run options"
        data-testid="ticket-run-menu"
        style={{
          width: 20,
          height: 30,
          borderRadius: '0 8px 8px 0',
          border: border(menu),
          borderLeft: 'none',
          background: menu ? '#F1F8F3' : '#fff',
          color: '#5B6B60',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <ChevronIcon size={12} />
      </button>
      {run && <RunDot state={run.state} />}
      {off && (
        <span className="rl-run-off">
          <LineIcon name="lock" size={14} /> {NO_RIGHT}
        </span>
      )}
      {starter.window}
      {starter.problem && <HeaderProblem problem={starter.problem} />}
      {menu && (
        <RunMenu
          count={count}
          canRun={canRun && !readOnly}
          onRun={() => void starter.start()}
          onSchedule={() => openEditor({ ticketId: ticket.id, memberId: assignee?.id })}
          onView={() => viewForTicket(ticket.id)}
          onClose={() => setMenu(false)}
        />
      )}
    </span>
  );
}

/** Header chip "Running · 3m 12s" next to the ticket id. */
export function RunHeaderChip({ ticket }: { ticket: Ticket }) {
  const { runsByTicket, members } = useAiBoardState();
  const run = runsByTicket.get(ticket.id);
  useNow(1000, !!run && isActive(run.state));
  if (!run || !isActive(run.state)) return null;
  const ai = members.get(run.memberId);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {ai && <AiAvatar color={ai.color} size={24} />}
      <RunStateChip
        state={run.state}
        suffix={run.state === 'running' ? <span> · {fmtElapsed(secondsSince(run.startedAt))}</span> : undefined}
      />
    </span>
  );
}

/** The strips of the ticket's AI tab: AI paused for the project ("Nothing new starts on this ticket.") and the account signed out. */
export function TicketAiStrips({ ticket }: { ticket: Ticket }) {
  const runs = useTicketRuns(ticket.id);
  const { members: aiMembers, settings } = useAiBoardState();
  const [resumeOpen, setResumeOpen] = useState(false);
  const latest = (runs.data ?? [])[0];
  const team = ticket.assignee ? aiMembers.get(ticket.assignee) : undefined;
  const paused = !!settings?.pausedAll && !!team && !['done', 'wont_do'].includes(ticket.status);
  // the team the ticket is assigned to cannot work either, whether or not it ever ran here
  const runTeam = team ?? (latest ? aiMembers.get(latest.memberId) : undefined);
  const accountOut = runTeam?.accountRef?.status === 'needs_sign_in';
  if (!paused && !accountOut) return null;
  return (
    <>
      {paused && settings && (
        <PausedStrip settings={settings} onResume={() => setResumeOpen(true)}>
          {latest?.state === 'queued' ? 'Its next run is held.' : 'Nothing new starts on this ticket.'}
        </PausedStrip>
      )}
      {accountOut && runTeam?.accountRef && (
        <AccountNote
          tone="error"
          title={`${runTeam.accountRef.name} is signed out`}
          testId="account-signed-out"
          actions={<SignInAgainButton member={runTeam} primary />}
        >
          {runTeam.name} cannot work until the account is signed in again.
        </AccountNote>
      )}
      {resumeOpen && settings && (
        <ResumeAllDialog projectId={settings.projectId} onClose={() => setResumeOpen(false)} />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Board card footer
// ---------------------------------------------------------------------------

/** What starts a run from a card; a person who may only read is told so. */
function CardStart({ starter, children }: Readonly<{ starter: StartAnyway; children: ReactNode }>) {
  const { off } = starter;
  return (
    <>
      <button
        type="button"
        className="ai-link"
        style={{ marginLeft: 'auto', ...(off && { color: '#5B6B60', cursor: 'default' }) }}
        aria-disabled={off ? true : undefined}
        title={off || undefined}
        onClick={() => void starter.start()}
      >
        {children}
      </button>
      {starter.window}
    </>
  );
}

/** The AI line on a board card: run, queued, needs input, failed, summary ready. */
export function CardAiFooter({ ticket }: { ticket: Ticket }) {
  const { runsByTicket, members, settings } = useAiBoardState();
  const run = runsByTicket.get(ticket.id);
  const assignee = ticket.assignee ? members.get(ticket.assignee) : undefined;
  const runMut = useAiMutation(() => aiApi.run(ticket.id));
  const retry = useAiMutation((id: string) => aiApi.retry(id));
  const toast = useToast();
  const failed = ({ text, again }: StartProblem) =>
    toast.error("Couldn't start the run", text, undefined, again && { label: 'Try again', onClick: again });
  const starter = useStartAnyway(ticket, () => runMut.mutateAsync(undefined), failed);
  const restarter = useStartAnyway(ticket, () => retry.mutateAsync(run?.runId ?? ''), failed);
  const live = run?.state === 'running' || run?.state === 'starting';
  useNow(1000, !!live);
  // live from the AI's events, without the whole board rendering again (api/runCounters.ts)
  const steps = useRunStepsCount(run?.runId, run?.stepsCount ?? 0);
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  // Pause all AI: one chip in the banner's colour. A ticket that needs your answer keeps its footer.
  if (settings?.pausedAll && assignee && !['done', 'wont_do'].includes(ticket.status) && run?.state !== 'needs_input') {
    return (
      <div className="ai-card-footer" data-testid="card-ai-paused" title={pausedSummary(settings)}>
        <span className="ai-chip" style={{ background: '#FDF0E6', color: PAUSE_COLOR, gap: 5 }}>
          <PauseGlyph size={11} color={PAUSE_COLOR} />
          {run?.state === 'queued' ? 'Held until resume' : 'AI paused'}
        </span>
        {run?.state === 'cancelled' && run.endedAt && (
          <span className="ai-muted" style={{ marginLeft: 'auto', fontSize: 12 }}>
            stopped {clockTime(run.endedAt)}
          </span>
        )}
      </div>
    );
  }
  if (run && live)
    return (
      <div
        className="ai-card-footer ai-card-footer-running"
        data-testid="card-ai-running"
        style={{ position: 'relative', overflow: 'hidden' }}
      >
        <RunStateChip state={run.state === 'starting' ? 'starting' : 'running'} />
        {run.state === 'starting' ? (
          <span className="ai-muted">Starting…</span>
        ) : (
          <span className="ai-mono" style={{ fontWeight: 600, color: '#2E6F40' }}>
            {fmtElapsed(secondsSince(run.startedAt))}
          </span>
        )}
        <span className="ai-muted" style={{ marginLeft: 'auto' }} data-testid="card-step-hint">
          {run.state === 'starting' ? '' : `step ${steps}`}
        </span>
        {run.state === 'running' && <div className="ai-progress" />}
      </div>
    );
  if (run?.state === 'queued')
    return (
      <div className="ai-card-footer">
        <RunStateChip state="queued" />
        <span className="ai-muted" style={{ marginLeft: 'auto' }} data-testid="card-queue-hint">
          starting soon
        </span>
      </div>
    );
  if (run?.state === 'needs_input')
    return (
      <div className="ai-card-footer ai-card-footer-slate" data-testid="card-ai-question">
        <span style={{ fontWeight: 800 }}>
          <LineIcon name="pause" size={14} />
        </span>
        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Asks{run.question?.to ? ` ${run.question.to}` : ''}: {run.question?.text}
        </span>
      </div>
    );
  if (run && (run.state === 'failed' || run.state === 'timed_out'))
    return (
      <div className="ai-card-footer ai-card-footer-failed" onClick={stop}>
        <RunStateChip state={run.state} />
        <CardStart starter={restarter}>Retry</CardStart>
      </div>
    );
  if (run?.state === 'finished' && ticket.status === 'review')
    return (
      <div
        className="ai-card-footer ai-card-footer-running"
        style={{ color: '#2E6F40', fontWeight: 600 }}
        data-testid="card-summary-ready"
      >
        <LineIcon name="check" size={12} /> Report ready
      </div>
    );
  if (
    ticket.status === 'done' &&
    ticket.completedBy &&
    members.has(ticket.assignee ?? '') &&
    ticket.completedBy === assignee?.name
  )
    return (
      <div className="ai-card-footer ai-card-footer-running" style={{ color: '#2E6F40', fontWeight: 600 }}>
        <LineIcon name="check" size={12} /> AI-completed
      </div>
    );
  // A run that ended (and the ticket still open) is not "not started": say how it ended, and offer another run.
  if (
    run &&
    (run.state === 'finished' || run.state === 'cancelled') &&
    assignee &&
    !['done', 'wont_do', 'review', 'testing'].includes(ticket.status)
  )
    return (
      <div className="ai-card-footer" onClick={stop} data-testid="card-ai-ended">
        <RunStateChip state={run.state} />
        {run.endedAt && <span className="ai-muted">{clockTime(run.endedAt)}</span>}
        <CardStart starter={restarter}>Run again</CardStart>
      </div>
    );
  if (assignee && !['done', 'wont_do', 'review', 'testing'].includes(ticket.status))
    return (
      <div className="ai-card-footer" onClick={stop}>
        <span className="ai-muted">Assigned · not started</span>
        <CardStart starter={starter}>
          Run <LineIcon name="play" size={12} />
        </CardStart>
      </div>
    );
  return null;
}
