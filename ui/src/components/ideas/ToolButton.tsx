import { useId, useState } from 'react';
import { useIdeaActivity, useIdeaLog } from '../../api/ideas';
import { useTicketWorkspace } from '../../api/tickets';
import type { Idea } from '../../types/idea';
import { formatBytesWhole } from '../../utils/workspaceTree';
import { plural } from '../docs/docsShared';
import { IdeaIcon } from './ideaIcons';

const TOOL = {
  log: { label: 'Research log', icon: 'log' },
  workspace: { label: 'Workspace', icon: 'folder' },
  activity: { label: 'Activity', icon: 'history' },
} as const;

/**
 * One of the three tools in the header of an idea. Hover or focus shows what it holds ("4 entries · 1 finding"),
 * which is asked for only then.
 */
export function ToolButton({
  idea,
  tool,
  pressed,
  onClick,
}: {
  idea: Idea;
  tool: keyof typeof TOOL;
  pressed: boolean;
  onClick: () => void;
}) {
  const [asked, setAsked] = useState(false);
  const tip = useId();
  const log = useIdeaLog(idea.id, asked && tool === 'log');
  const workspace = useTicketWorkspace(idea.id, asked && tool === 'workspace');
  const activity = useIdeaActivity(idea.id, undefined, asked && tool === 'activity');
  const { label, icon } = TOOL[tool];

  let held = '';
  if (tool === 'log') {
    const findings = log.data?.filter((e) => e.kind === 'finding').length;
    held = plural(idea.logCount, 'entry', 'entries') + (findings ? ` · ${plural(findings, 'finding')}` : '');
  } else if (tool === 'workspace') {
    const ws = workspace.data;
    if (ws && !ws.enabled) held = 'not set up';
    else if (ws)
      held = ws.exists
        ? `${plural(ws.fileCount, 'file')} · ${formatBytesWhole(ws.totalBytes)}`
        : // one that was there and was removed by hand is not one still to be made
          ws.made
          ? 'the folder is gone'
          : 'no folder yet';
  } else if (activity.data) held = plural(activity.data.counts.all ?? 0, 'change');

  return (
    <span className="is-tool-btn" onMouseEnter={() => setAsked(true)} onFocus={() => setAsked(true)}>
      <button
        type="button"
        className="is-tool"
        aria-pressed={pressed}
        aria-label={label}
        aria-describedby={tip}
        onClick={onClick}
        data-testid={`tab-${tool}`}
      >
        <IdeaIcon name={icon} size={17} />
      </button>
      <span className="is-tool-tip" role="tooltip" id={tip}>
        {held ? `${label} — ${held}` : label}
      </span>
    </span>
  );
}
