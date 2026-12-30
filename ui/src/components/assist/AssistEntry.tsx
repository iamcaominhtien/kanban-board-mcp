import { useAssistState, useBoardActions, useHealth } from '../../api/assist';
import type { HealthPanel } from '../../types/assist';
import { LineIcon } from '../ui/LineIcon';
import { clockText, dayText, isRunning } from './roundText';
import { SparkleIcon } from '../ai/aiUi';
import { shortcutLabel, useAssist } from './AssistContext';
import { featureBlock } from './assistUi';
import './assist.css';

/**
 * Header "Ask AI ⌘J" (A1). Hidden when chat is turned off (I12); disabled with the reason on hover (I1, I2).
 * @param props.compact - Only the sparkle, for a bar with little room (a phone's Docs page bar).
 */
export function AskAiButton({ compact = false }: { compact?: boolean } = {}) {
  const ctx = useAssist();
  const st = useAssistState(ctx?.projectId);
  if (!ctx || !st.data) return null;
  const chat = st.data.features.find((f) => f.key === 'chat');
  if (chat && !chat.on) return null;
  const block = st.data.boardAi.state === 'unavailable' ? featureBlock(st.data, 'chat') : null;
  return (
    <button
      type="button"
      className={compact ? 'as-header-btn as-header-btn-icon' : 'as-header-btn'}
      onClick={ctx.toggle}
      disabled={!!block}
      title={block ? `${block.reason}. Fix in AI Team.` : 'Ask the Board AI'}
      aria-label={compact ? 'Ask AI' : undefined}
      data-testid="ask-ai-button"
      aria-pressed={ctx.open}
    >
      <SparkleIcon size={compact ? 17 : 13} />
      {!compact && (
        <>
          {' '}
          Ask AI <span className="as-kbd">{shortcutLabel()}</span>
        </>
      )}
    </button>
  );
}

/** What the chip says about the rounds, with the mark that goes with it (desk.chip.*). */
function chipState(panel: HealthPanel | undefined, waits: number) {
  const full = panel?.rounds.find((r) => r.kind === 'full' && r.endedAt);
  const at = (time: string) => clockText(new Date(time));
  if (panel?.schedule.on === false) return { icon: 'pause' as const, said: 'Off on this board', off: true };
  if (panel && isRunning(panel.rounds)) return { busy: true, said: 'Looking at the board' };
  if (full?.error && full.endedAt)
    return { icon: 'warning' as const, said: `The round at ${at(full.endedAt)} did not finish` };
  if (!waits && panel?.nextLook) return { said: `All quiet. Next look at ${at(panel.nextLook)}.` };
  return {
    said: full?.endedAt ? `Last check ${dayText(new Date(full.endedAt))} at ${at(full.endedAt)}` : 'Not checked yet',
  };
}

/** Header "Board AI" chip: opens the page; shows how many things wait for a yes and how the rounds stand. */
export function BoardHealthChip() {
  const ctx = useAssist();
  const st = useAssistState(ctx?.projectId);
  const enabled =
    !!st.data &&
    !!st.data.features.find((f) => f.key === 'health' && f.on) &&
    st.data.boardAi.state !== 'not_configured';
  const actions = useBoardActions(enabled ? ctx?.projectId : null);
  const panel = useHealth(enabled ? (ctx?.projectId ?? '') : '');
  if (!ctx || !enabled) return null;
  // the number is what waits for a yes, as on the page
  const waits = actions.data?.items.filter((i) => i.state === 'suggested').length ?? 0;
  const state = chipState(panel.data, waits);
  const n = state.off ? 0 : waits;
  return (
    <button
      type="button"
      className="ai-chip"
      style={{
        height: 30,
        padding: '0 11px',
        border: '1px solid #E3E8E5',
        background: n ? '#FFF4E5' : '#F6FAF7',
        color: n ? '#9A5B12' : '#2E6F40',
        cursor: 'pointer',
        fontFamily: 'inherit',
      }}
      onClick={() => ctx.setHealthOpen(true)}
      data-testid="board-health-chip"
      title={state.said}
    >
      {state.busy && <span className="bh-spin" aria-hidden="true" />}
      {state.icon && <LineIcon name={state.icon} size={12} />} Board AI{n ? ` · ${n}` : ''}
    </button>
  );
}
