/** The right column of the goal page: the PM, what it asks, and "Plan it". */
import { useState, type ReactNode } from 'react';
import { Button, Note, TextLink } from '../ai/release/releaseParts';
import { LineIcon } from '../ui/LineIcon';
import type { GoalPoint, Release } from '../../types/aiReleases';
import { personWords } from '../ai/code/checksLogic';
import { LeftWords, PointCard } from './GoalPoints';
import {
  COULD_NOT_SAVE,
  NO_PM_TEAM,
  WRITE_FIRST,
  closedWhy,
  openPoints,
  planWhy,
  pointsHead,
  takeWords,
  isBusy,
  writtenByHand,
} from './goalLogic';
import type { GoalActions, Saved } from './useGoal';

/** What the right column needs to know and do. */
export interface SideProps {
  release: Release;
  /** Offline, or the person may only read. */
  off: boolean;
  offlineWhy: string | null;
  planning: boolean;
  actions: GoalActions;
  onPlan: () => void;
  onUndoPlan: () => void;
  onSeePlan: () => void;
  onOpenTeams: () => void;
}

function Bubble({ head = 'PM, in my own words', children }: Readonly<{ head?: string; children: ReactNode }>) {
  return (
    <div className="gl-bubble">
      <b className="gl-row">
        <span className="gl-avatar" aria-hidden="true">
          <LineIcon name="asterisk" size={13} />
          <b>
            <LineIcon name="asterisk" size={6} />
          </b>
        </span>
        {head}
      </b>
      {children}
    </div>
  );
}

function PlanIt({ why, onPlan }: Readonly<{ why: string | null; onPlan: () => void }>) {
  return (
    <div className="gl-stack gl-plan">
      <Button primary why={why} onClick={onPlan}>
        Plan it
      </Button>
      {why && <p className="gl-muted">{why}</p>}
    </div>
  );
}

/** Sends something and keeps the sentence of what went wrong. */
function useSend() {
  const [trouble, setTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (call: () => Promise<Saved>) => {
    setBusy(true);
    setTrouble(null);
    const saved = await call();
    setBusy(false);
    if (!saved.ok) setTrouble(saved.said ?? COULD_NOT_SAVE);
    return saved;
  };
  return { trouble, busy, send };
}

function Asking({ release, actions }: Readonly<{ release: Release; actions: GoalActions }>) {
  const { trouble, busy, send } = useSend();
  const again = Boolean(release.said) || release.points.length > 0;
  const waiting = release.asking === 'waiting';
  return (
    <>
      <div className="gl-bubble">
        {waiting ? (
          <output>{release.askingWhy}</output>
        ) : (
          <output className="gl-working">
            <span className="ck-spin" /> PM is reading your goal
          </output>
        )}
        <p className="gl-muted">
          {again ? 'Your lines stay as you wrote them.' : 'You can go on writing. What you change is kept.'}
        </p>
      </div>
      {trouble && <Note tone="bad">{trouble}</Note>}
      <div className="gl-row">
        <Button icon="stop" busy={busy} onClick={() => void send(actions.stop)}>
          Stop
        </Button>
      </div>
      <PlanIt why={planWhy(release)} onPlan={() => undefined} />
    </>
  );
}

/** A question about the goal would join a run that is on the release: it waits for the team. */
function teamWhy(release: Release): string | null {
  return ['planning', 'checking', 'answering'].includes(release.planning?.state ?? '') ? 'Wait for the team' : null;
}

/** The team that is asked: the one asked last, else the first; a choice when there are two or more. */
function useTeam(release: Release) {
  const [chosen, setChosen] = useState<string | null>(null);
  const known = (id: string | null) => release.pmTeams.find((team) => team.id === id)?.id;
  return { team: known(chosen) ?? known(release.askedTeam) ?? release.pmTeams[0]?.id, setChosen };
}

function TeamChoice({
  release,
  team,
  onChoose,
}: Readonly<{ release: Release; team: string; onChoose: (id: string) => void }>) {
  return (
    <label className="gl-own-label">
      Ask the PM of{' '}
      <select className="rl-field" value={team} onChange={(e) => onChoose(e.target.value)}>
        {release.pmTeams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The PM has not written the page yet: nothing written, the sentence alone, or a goal written by hand. */
function NotAsked({ release, actions, onPlan, onOpenTeams }: Readonly<SideProps>) {
  const { trouble, busy, send } = useSend();
  const { team, setChosen } = useTeam(release);
  const empty = !release.goal.goal;
  const byHand = !empty && writtenByHand(release);
  let words = 'I say it back in my own words and ask only what I cannot decide.';
  if (empty) words = 'Write one sentence about what should be true after this release. Then ask me.';
  else if (byHand) words = 'Not asked yet. Ask the PM, or plan it as it is.';

  return (
    <>
      {team ? (
        <>
          <Bubble head="PM">
            <p>{words}</p>
          </Bubble>
          {!empty && (!byHand || release.pmTeams.length > 1) && (
            <TeamChoice release={release} team={team} onChoose={setChosen} />
          )}
          {trouble && <Note tone="bad">{trouble}</Note>}
          <div className="gl-row">
            <Button
              primary={!byHand}
              busy={busy}
              why={empty ? WRITE_FIRST : teamWhy(release)}
              onClick={() => void send(() => actions.ask(team))}
            >
              Ask the PM
            </Button>
          </div>
          {!empty && teamWhy(release) && <p className="gl-muted">{teamWhy(release)}</p>}
        </>
      ) : (
        <Note tone="warn" action={<TextLink onClick={onOpenTeams}>Open the teams</TextLink>}>
          {NO_PM_TEAM}
        </Note>
      )}
      <PlanIt why={planWhy(release)} onPlan={onPlan} />
    </>
  );
}

/** The PM's page: what it said, the points, and "Ask again". */
function Asked(props: Readonly<SideProps>) {
  const { release, off, offlineWhy, actions, onPlan } = props;
  const { trouble, busy, send } = useSend();
  const { team, setChosen } = useTeam(release);
  const open = openPoints(release);
  const failed = release.asking === 'failed';
  const seen = release.points.flatMap((p) => {
    const suggested = p.answer ? undefined : p.options.find((o) => o.suggested);
    return suggested ? [{ point: p.id, question: p.text, label: suggested.label }] : [];
  });
  const [theirs, setTheirs] = useState<GoalPoint[]>([]);
  // as long as that answer stands
  const theirsNow = theirs.filter(({ id, answer }) =>
    release.points.some((p) => p.id === id && p.answer && p.answer.at === answer?.at && p.answer.text === answer.text),
  );
  const takeAll = async () => {
    setTheirs([]);
    const saved = await send(() => actions.takeSuggestions(seen));
    if (!saved.ok) return;
    // this window may have been behind: an answer that was already there is not the one just taken
    const taken = new Map(seen.map(({ point, label }) => [point, label]));
    setTheirs(saved.release.points.filter((p) => p.answer && taken.has(p.id) && p.answer.text !== taken.get(p.id)));
  };
  const written = Boolean(release.said) || release.points.length > 0;
  const take = !off && seen.length > 0 && <TextLink onClick={() => void takeAll()}>{takeWords(seen.length)}</TextLink>;
  const askAgain = () => {
    if (team) void send(() => actions.ask(team));
  };
  const canAsk = !!team && !teamWhy(release);
  return (
    <>
      {failed && (
        <Note tone="bad" action={!off && canAsk && <TextLink onClick={askAgain}>Ask again</TextLink>}>
          The PM’s run failed. What you wrote is kept.
        </Note>
      )}
      {release.said && (
        <Bubble>
          <p>{release.said}</p>
        </Bubble>
      )}
      {release.points.length > 0 && (
        <div className="gl-stack gl-side-new">
          {open > 0 && !off && (
            <div className="gl-row">
              <h2 className="gl-h3 rl-grow">{pointsHead(open)}</h2>
              {open > 1 && take}
            </div>
          )}
          {release.points.map((point, i) => (
            <PointCard
              key={point.id}
              releaseKey={release.key}
              point={point}
              number={i + 1}
              off={off}
              actions={actions}
            />
          ))}
        </div>
      )}
      <LeftWords releaseKey={release.key} points={release.points} />
      {written && open === 0 && (
        <p className="gl-muted">Nothing is open. Smaller choices are taken for you and marked.</p>
      )}
      {!written && !failed && <p className="gl-muted">Not asked yet.</p>}
      {theirsNow.map(({ id, text, answer }) => (
        <Note key={id} action={<TextLink onClick={() => setTheirs([])}>OK</TextLink>}>
          “{text}” was already answered by {personWords(answer?.by ?? '')}. That answer stays: “{answer?.text}”
        </Note>
      ))}
      {trouble && <Note tone="bad">{trouble}</Note>}
      {!off && (
        <div className="gl-row">
          {open === 1 && take}
          {!failed && team && canAsk && (
            <>
              {release.pmTeams.length > 1 && <TeamChoice release={release} team={team} onChoose={setChosen} />}
              <span aria-busy={busy || undefined}>
                <TextLink onClick={askAgain}>Ask again</TextLink>
              </span>
            </>
          )}
        </div>
      )}
      {release.canChange && <PlanIt why={offlineWhy ?? planWhy(release)} onPlan={onPlan} />}
    </>
  );
}

function Draft(props: Readonly<SideProps>) {
  const { release, off, planning, actions, onUndoPlan } = props;
  if (planning) {
    return (
      <>
        {release.said && (
          <Bubble>
            <p>{release.said}</p>
          </Bubble>
        )}
        <div className="gl-done-box">
          <output className="gl-working">
            <span className="ck-spin" /> PM and BA write the plan. You get it once, to approve.
          </output>
          <TextLink focus onClick={onUndoPlan}>
            Undo
          </TextLink>
        </div>
      </>
    );
  }
  if (isBusy(release)) {
    if (!off) return <Asking release={release} actions={actions} />;
    return <p className="gl-muted">PM is at work on this goal.</p>;
  }
  const asked = Boolean(release.said) || release.points.length > 0;
  if (asked || off) return <Asked {...props} />;
  if (release.asking === 'failed') return <Asked {...props} />;
  return <NotAsked {...props} />;
}

/** What stands on the right for the state of the release. */
export function GoalSide(props: Readonly<SideProps>) {
  const { release, onSeePlan } = props;
  const why = closedWhy(release.state);
  if (release.state === 'draft') return <Draft {...props} />;
  if (release.state === 'paused' && release.pauseReason?.code === 'goal') {
    return (
      <>
        <Note tone="warn" icon="pause">
          The goal changed. Read it and approve it again to go on.
        </Note>
        <div className="gl-plan">
          <Button primary onClick={onSeePlan}>
            See the plan
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      {release.said && (
        <Bubble>
          <p>{release.said}</p>
        </Bubble>
      )}
      <p className="gl-muted">{why ?? 'A change of the goal pauses the release.'}</p>
    </>
  );
}
