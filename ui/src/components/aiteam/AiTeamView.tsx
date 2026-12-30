import { useEffect, useState } from 'react';
import { NowTab, type NowActions } from './NowTab';
import { HistoryTab } from './HistoryTab';
import { ResourcesTab } from './ResourcesTab';
import { useKnowledge } from '../../api/aiKnowledge';
import { KnowledgeSection, memoryWaiting } from '../ai/knowledge/KnowledgeSection';
import { OPEN_NEEDS_YOU_EVENT, OPEN_RUN_EVENT, takePendingRun } from './runLink';
import { OPEN_LOG_EVENT } from './logLink';
import { TeamPage } from './TeamPage';
import { FlowTab } from './FlowTab';
import { SteppedInTab } from './SteppedInTab';
import { HealthTab } from './HealthTab';
import { LogTab } from './LogTab';
import { useTouches } from '../../api/aiTouches';
import { OPEN_TIMELINE_EVENT, parseTimelineLink, takePendingTimeline, type TimelineLink } from './timelineLink';
import './aiTeam.css';

type Tab = 'now' | 'flow' | 'history' | 'stepped' | 'health' | 'resources' | 'memory' | 'log';

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'now', label: 'Now', hint: 'What each team is doing, and what needs you' },
  // the map and the timeline of the teams, by scope (the old tab Timeline is a view of it)
  {
    id: 'flow',
    label: 'Flow',
    hint: 'Who took which ticket, who wrote to whom, what waited for you: a Map or a Timeline',
  },
  { id: 'history', label: 'Run history', hint: 'Every run, newest first' },
  // every time a person had to touch the work (KBM-21)
  { id: 'stepped', label: 'You stepped in', hint: 'Each time a person had to touch the work, in the last 7 days' },
  // is the AI team healthy, per team (KBM-22)
  { id: 'health', label: 'Health', hint: 'Whether each team is in good shape' },
  // the machine, the running runs and the limits (KBM-19)
  { id: 'resources', label: 'Resources', hint: 'The machine, the runs on it and its limits' },
  // what the AIs remember, and what waits for a person there (issue #274)
  { id: 'memory', label: 'Memory', hint: 'What the AIs learned on this project' },
  // what every AI did (#538); with #540 it moves to Board AI
  { id: 'log', label: 'Log', hint: 'What every AI did, newest first' },
];

interface Props {
  projectId: string;
  projectName: string;
  onOpenTicket: (ticketId: string) => void;
  onOpenMember: (memberId: string) => void;
}

/** The AI Team view: what the teams are doing now, what they use, what they ran and what they remember. */
export function AiTeamView({ projectId, projectName, onOpenTicket, onOpenMember }: Props) {
  // A run was asked for (a link to its detail): Run history opens on it
  const [runId, setRunId] = useState<string | null>(() => takePendingRun());
  // Flow was asked for ("Open in Timeline" on a ticket, or an address with `?aiteam=flow` / `?aiteam=timeline`): the
  // Flow tab opens on that scope and view
  const [flowLink, setFlowLink] = useState<{ link: TimelineLink; key: number } | null>(() => {
    const link = takePendingTimeline() ?? parseTimelineLink(window.location.search);
    return link ? { link, key: Date.now() } : null;
  });
  const [tab, setTab] = useState<Tab>(() => {
    if (runId) return 'history';
    if (flowLink) return 'flow';
    return new URLSearchParams(window.location.search).get('aiteam') === 'log' ? 'log' : 'now';
  });
  useEffect(() => {
    const open = () => {
      const link = takePendingTimeline();
      if (!link) return;
      setFlowLink({ link, key: Date.now() });
      setTab('flow');
    };
    window.addEventListener(OPEN_TIMELINE_EVENT, open);
    return () => window.removeEventListener(OPEN_TIMELINE_EVENT, open);
  }, []);
  useEffect(() => {
    const open = () => {
      const id = takePendingRun();
      if (!id) return;
      setRunId(id);
      setTab('history');
    };
    window.addEventListener(OPEN_RUN_EVENT, open);
    return () => window.removeEventListener(OPEN_RUN_EVENT, open);
  }, []);
  // A link to a filter or an entry of the log: the tab reads the address again
  const [logKey, setLogKey] = useState(0);
  useEffect(() => {
    const open = () => {
      setTeamId(null);
      setTab('log');
      setLogKey((n) => n + 1);
    };
    window.addEventListener(OPEN_LOG_EVENT, open);
    return () => window.removeEventListener(OPEN_LOG_EVENT, open);
  }, []);
  // Health sends a person to the avoidable touches: the tab opens with that mark chosen
  const [steppedMark, setSteppedMark] = useState<'avoidable' | undefined>(undefined);
  const [steppedKey, setSteppedKey] = useState(0);
  const knowledge = useKnowledge(projectId);
  const touches = useTouches(projectId, '7d');
  // A team page (its roles) replaces tab Now until the person goes back
  const [teamId, setTeamId] = useState<string | null>(null);
  useEffect(() => {
    const open = () => {
      setTeamId(null);
      setTab('now');
    };
    window.addEventListener(OPEN_NEEDS_YOU_EVENT, open);
    return () => window.removeEventListener(OPEN_NEEDS_YOU_EVENT, open);
  }, []);
  const actions: NowActions = {
    onOpenTicket,
    onOpenMember,
    onOpenTeam: setTeamId,
    onOpenResources: () => setTab('resources'),
  };

  return (
    <div className="at-root" data-testid="ai-team-view">
      <div className="at-head">
        <h1 className="at-title">AI Team</h1>
        <span className="at-chip" style={{ background: '#E6F2EA', color: '#1F5A31' }}>
          {projectName}
        </span>
        <div className="at-seg" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              title={t.hint}
              className={tab === t.id ? 'on' : ''}
              onClick={() => {
                setSteppedMark(undefined);
                setTab(t.id);
                if (t.id === 'now' || t.id === 'log') setTeamId(null);
                // leaving Flow forgets the request it was opened with: the tab opens on its default next time
                if (t.id !== 'flow') setFlowLink(null);
              }}
            >
              {t.label}
              {t.id === 'stepped' && touches.data && touches.data.totals.touches > 0 ? (
                <b
                  style={{ fontWeight: 700, color: '#7A5A06' }}
                  title="Times a person stepped in during the last 7 days"
                  data-testid="stepped-tab-count"
                >
                  {touches.data.totals.touches}
                </b>
              ) : null}
              {t.id === 'memory' && knowledge.data && memoryWaiting(knowledge.data) > 0 ? (
                <b
                  style={{ fontWeight: 700, color: '#7A5A06' }}
                  title="Lessons proposed, and memory that may be out of date"
                  data-testid="memory-tab-count"
                >
                  {memoryWaiting(knowledge.data)}
                </b>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {tab === 'log' ? (
        <LogTab key={`${projectId}:${logKey}`} projectId={projectId} onOpenTicket={onOpenTicket} />
      ) : null}
      {tab === 'flow' ? (
        <FlowTab
          key={flowLink?.key ?? 0}
          projectId={projectId}
          projectName={projectName}
          initial={flowLink?.link ?? null}
          onOpenTicket={onOpenTicket}
        />
      ) : tab === 'history' ? (
        <HistoryTab projectId={projectId} runId={runId} onRunChange={setRunId} onOpenTicket={onOpenTicket} />
      ) : tab === 'stepped' ? (
        <SteppedInTab key={steppedKey} projectId={projectId} onOpenTicket={onOpenTicket} initialMark={steppedMark} />
      ) : tab === 'health' ? (
        <HealthTab
          projectId={projectId}
          actions={{
            onOpenTicket,
            onOpenTeam: (id) => {
              setTeamId(id);
              setTab('now');
            },
            onOpenTab: (t, mark) => {
              setSteppedMark(mark);
              setSteppedKey((k) => k + 1);
              setTab(t);
            },
          }}
        />
      ) : tab === 'resources' ? (
        <ResourcesTab projectId={projectId} onOpenTicket={onOpenTicket} />
      ) : tab === 'memory' ? (
        <div style={{ padding: '4px 0 24px', maxWidth: 920 }} data-testid="at-memory">
          <KnowledgeSection projectId={projectId} initialTab="memory" />
        </div>
      ) : teamId ? (
        <TeamPage
          projectId={projectId}
          teamId={teamId}
          onBack={() => setTeamId(null)}
          onOpenTicket={onOpenTicket}
          onOpenMember={onOpenMember}
          onOpenResources={actions.onOpenResources}
        />
      ) : (
        tab !== 'log' && <NowTab projectId={projectId} actions={actions} />
      )}
    </div>
  );
}
