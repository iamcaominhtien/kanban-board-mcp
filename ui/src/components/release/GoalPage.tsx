/** The goal of a release as a page (issue #495), drawn from design/detail/goal.html. */
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { chosenActor } from '../../api/actorHeader';
import { useOnline } from '../../hooks/useOnline';
import type { Release } from '../../types/aiReleases';
import { AiBoardContext } from '../ai/aiUi';
import { hourWords, personWords } from '../ai/code/checksLogic';
import { NO_RIGHT, LOST, RELEASE_CHIP } from '../ai/release/releaseLogic';
import { Note, StateChip } from '../ai/release/releaseParts';
import { GoalFields } from './GoalFields';
import { useSettledWords } from './GoalPoints';
import { GoalSide } from './GoalSide';
import { closedWhy, draftPill, openPoints, type Pill } from './goalLogic';
import { useGoalActions } from './useGoal';
import './goal.css';

const PAUSES = 'A change of the goal pauses the release.';

/** How long "Plan it" can be taken back. */
export const PLAN_UNDO_MS = 10_000;
/** How long the line about somebody else's answer stays. */
const CHANGED_MS = 10_000;

/** Who else has just answered a point, for the line that says so. */
function useAnsweredByOther(release: Release): string | null {
  const me = chosenActor() ?? 'user';
  const [by, setBy] = useState<string | null>(null);
  const seen = useRef(new Set(release.points.filter((p) => p.answer).map((p) => p.id)));
  useEffect(() => {
    for (const point of release.points) {
      if (!point.answer) seen.current.delete(point.id);
      else if (!seen.current.has(point.id)) {
        seen.current.add(point.id);
        if (point.answer.by !== me) setBy(point.answer.by);
      }
    }
  }, [release.points, me]);
  useEffect(() => {
    if (!by) return;
    const timer = globalThis.setTimeout(() => setBy(null), CHANGED_MS);
    return () => globalThis.clearTimeout(timer);
  }, [by]);
  return by;
}

function Pills({ release, planning }: Readonly<{ release: Release; planning: boolean }>) {
  const { state } = release;
  if (state === 'draft') {
    const pill = draftPill(release, planning);
    return <StateChip chip={pill} mark={pill.text} />;
  }
  const approved: Pill | null =
    state === 'running' || state === 'ready' || state === 'handed_over' ? { text: 'Approved', tone: 'ok' } : null;
  return (
    <>
      {approved && <StateChip chip={approved} mark="approved" />}
      <StateChip chip={RELEASE_CHIP[state]} mark={state} />
    </>
  );
}

interface GoalPageProps {
  release: Release;
  /** When the board last answered, as milliseconds. */
  since: number;
  nav: ReactNode;
  /** "Plan it" was pressed and its 10 seconds have passed. */
  onPlanned: () => void;
  onSeePlan: () => void;
}

/** The goal page of one release: its texts on the left, the PM on the right. */
export function GoalPage({ release, since, nav, onPlanned, onSeePlan }: Readonly<GoalPageProps>) {
  const { openAiPage } = useContext(AiBoardContext);
  const actions = useGoalActions(release.key);
  const online = useOnline();
  const answeredBy = useAnsweredByOther(release);
  const [planning, setPlanning] = useState(false);
  const planned = useRef(onPlanned);
  planned.current = onPlanned;
  useEffect(() => {
    if (!planning) return;
    const timer = globalThis.setTimeout(() => planned.current(), PLAN_UNDO_MS);
    return () => globalThis.clearTimeout(timer);
  }, [planning]);

  const side = useRef<HTMLDivElement>(null);
  const inSide = useRef(false);
  const wasPlanning = useRef(false);
  // "Ask the PM", its answer and "Undo" replace what was pressed: the focus stays in the column
  useEffect(() => {
    const undone = wasPlanning.current && !planning;
    wasPlanning.current = planning;
    if (!inSide.current || document.activeElement !== document.body) return;
    const wanted = undone ? '.gl-plan button' : '.gl-done-box button, .gl-option, .gl-row button, .gl-plan button';
    side.current?.querySelector<HTMLElement>(wanted)?.focus({ preventScroll: true });
  }, [release.asking, release.said, planning]);

  const draft = release.state === 'draft';
  useSettledWords(release.key, draft);
  const off = !online || !release.canChange;
  const read = off || planning || closedWhy(release.state) !== null;
  const needsYou = draft && openPoints(release) > 0;

  return (
    <div className={`gl-home${needsYou ? ' gl-needs-you' : ''}`}>
      <div className="gl-head">
        {!online && <Note tone="warn">Not connected. This is what the board last said, at {hourWords(since)}.</Note>}
        {!release.canChange && <Note icon="lock">{NO_RIGHT}</Note>}
        {nav}
        <div className="gl-title">
          <h1>
            Release {release.version}, {release.title}
          </h1>
          <span className="gl-row">
            <Pills release={release} planning={planning} />
          </span>
        </div>
      </div>
      <div className="gl-main">
        <GoalFields
          release={release}
          read={read}
          actions={actions}
          warn={release.state === 'running' || release.state === 'paused' ? PAUSES : null}
        />
      </div>
      <div
        className="gl-side"
        ref={side}
        onFocus={() => {
          inSide.current = true;
        }}
        onBlur={(e) => {
          // a part that goes away takes the focus with it and names no next place
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) inSide.current = false;
        }}
      >
        {answeredBy && <Note>{personWords(answeredBy)} answered a point just now.</Note>}
        <GoalSide
          release={release}
          off={off}
          offlineWhy={online ? null : LOST}
          planning={planning}
          actions={actions}
          onPlan={() => setPlanning(true)}
          onUndoPlan={() => setPlanning(false)}
          onSeePlan={onSeePlan}
          onOpenTeams={() => openAiPage?.()}
        />
      </div>
    </div>
  );
}
