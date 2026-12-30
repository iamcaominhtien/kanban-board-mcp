/**
 * The parts of the page "Board AI" that the Board health panel did not have: the first look with its three choices, the
 * three lines of the day, what the teams say and the field that asks Board AI (design/detail: firstlook.* and desk.*).
 */
import { useRef, useState, type FormEvent } from 'react';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import type { BoardMode, Desk, DeskTeam, HealthConfig } from '../../types/assist';
import { LineIcon } from '../ui/LineIcon';
import { Face } from './deskParts';
import { TicketPill } from './assistUi';
import { RoundSettings } from './BoardHealthSettings';
import { clockText, dayText } from './roundText';
import { currentActor } from '../notifications/notificationUi';
import './boardHealth.css';

interface Choice {
  mode: BoardMode;
  name: string;
  says: string;
  does: string[];
  cost: string;
}

const CHOICES: Choice[] = [
  {
    mode: 'tell',
    name: 'Only tell me',
    says: 'It looks and suggests. Nothing happens without you.',
    does: [
      'Tells you what is stuck and late',
      'Suggests changes, you say yes or no',
      'Changes nothing by itself',
      'Asks no team',
    ],
    cost: 'Free. No AI is used.',
  },
  {
    mode: 'help',
    name: 'Help me',
    says: 'It does small things you can undo, and asks for the rest.',
    does: [
      'Looks every hour, tidies once a day at 08:00',
      'Adds tags, links tickets, comments on what is missing',
      'Asks you before anything else',
      'Each change has Undo',
      'Asks a team that is quiet how it goes',
    ],
    cost: 'Uses your Claude plan once a day, and when you press “Check the board now”. The same for each question to a team.',
  },
  {
    mode: 'off',
    name: 'Not here',
    says: 'It leaves this board alone.',
    does: [
      'Does not look at this board by itself',
      'Sends no message in the morning',
      'You can still press “Check the board now”',
    ],
    cost: 'Free.',
  },
];

const PROMISE =
  'It never deletes, merges or changes a goal, whatever you choose. You can change this at any time in Settings › Board assistant.';

/** The status of the answer that says somebody else chose first. */
const TAKEN = 409;

const statusOf = (error: unknown) => (error as { response?: { status?: number } }).response?.status;

const firstRound = (at: Date) => `${dayText(at)} at ${clockText(at)}`;

/** "Board AI can look after this board": shown once for a project, until somebody chose. */
export function FirstLook({
  projectId,
  canChange,
  noTeam,
  nextFull,
  onChosen,
}: {
  projectId: string;
  canChange: boolean;
  noTeam: boolean;
  /** When the next full round by the clock comes; null when none will. */
  nextFull: string | null;
  /** Reads the desk again: it leads on from the first look. */
  onChosen: () => Promise<unknown>;
}) {
  const [saving, setSaving] = useState<BoardMode | null>(null);
  const [failed, setFailed] = useState<{ mode: BoardMode; taken: boolean; why: string } | null>(null);
  const choose = async (mode: BoardMode) => {
    setSaving(mode);
    setFailed(null);
    try {
      await assistApi.choose(projectId, mode, true);
      await onChosen();
    } catch (e) {
      setFailed({ mode, taken: statusOf(e) === TAKEN, why: extractError(e) });
    } finally {
      setSaving(null);
    }
  };
  return (
    <section className="bh-section" data-testid="first-look">
      <h3 className="bh-h">Board AI can look after this board</h3>
      <p>
        It finds what is stuck, late or missing. You choose how much it may do. Until you choose, it changes nothing.
      </p>
      {!canChange && (
        <p className="bh-name">
          <LineIcon name="lock" size={13} /> You can read this project, not change it. Somebody who can change it
          chooses here. Until then Board AI looks and changes nothing.
        </p>
      )}
      {failed?.taken && (
        <p className="bh-note bh-note-warn" role="alert">
          Somebody else already chose for this board just now.{' '}
          <button type="button" className="bh-link" onClick={() => void onChosen()}>
            Open Board AI
          </button>
        </p>
      )}
      {failed && !failed.taken && (
        <p className="bh-note bh-note-bad" role="alert">
          Couldn&apos;t save your choice. Nothing was changed. {failed.why}{' '}
          <button type="button" className="bh-link" onClick={() => void choose(failed.mode)}>
            Try again
          </button>
        </p>
      )}
      <ul className="bh-choices">
        {CHOICES.map((c) => (
          <li key={c.mode} className={c.mode === 'help' ? 'bh-card is-done' : 'bh-card'} data-testid={`card-${c.mode}`}>
            <div className="bh-top">
              <h4 className="bh-h">{c.name}</h4>
              {c.mode === 'help' && <span className="bh-plan">Suggested</span>}
            </div>
            <p>{c.says}</p>
            <ul>
              {c.does.map((line) => (
                <li key={line} className="bh-small-text">
                  {line}
                </li>
              ))}
            </ul>
            <p className="bh-small-text">{c.cost}</p>
            {c.mode === 'help' && noTeam && (
              <p className="bh-name">This project has no AI team, so it asks nobody how it goes until there is one.</p>
            )}
            <button
              type="button"
              className={c.mode === 'help' ? 'bh-btn bh-btn-main' : 'bh-btn'}
              aria-label={`Choose: ${c.name}`}
              aria-disabled={!canChange || !!saving}
              onClick={() => canChange && !saving && void choose(c.mode)}
            >
              {saving === c.mode ? 'Saving' : c.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="bh-small-text">
        {PROMISE}
        {nextFull && ` With the first two, the first round is ${firstRound(new Date(nextFull))}.`}
      </p>
    </section>
  );
}

/** The greeting by the clock of the person: morning until 12:00, afternoon until 18:00, else evening. */
export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning.';
  return hour < 18 ? 'Good afternoon.' : 'Good evening.';
}

/** The server writes a time by its own clock: the person reads theirs. */
export function inOwnTime(line: string, day: Desk['day']): string {
  if (day.nextLook && line.startsWith('All quiet.'))
    return `All quiet. Next look at ${clockText(new Date(day.nextLook))}.`;
  if (day.nextFull && line.startsWith('The first full round is '))
    return `The first full round is ${firstRound(new Date(day.nextFull))}.`;
  return line;
}

/** Why there is nothing to do on a board where somebody chose "Not here", and the way back. */
export function ChoseOff({ desk, onSettings }: { desk: Desk; onSettings: () => void }) {
  let who = !desk.chosenBy || desk.chosenBy === currentActor() ? 'You' : desk.chosenBy;
  // the board's own user has no name to say
  if (who === 'user') who = 'Somebody';
  return (
    <div className="bai-stack" data-testid="chose-off">
      <h2 className="bai-home-h2">{who} chose “Not here”</h2>
      <p>
        Turn it on again in{' '}
        <button type="button" className="bai-link" onClick={onSettings}>
          Settings
        </button>
        .
      </p>
    </div>
  );
}

const FACES: Record<string, NonNullable<Parameters<typeof Face>[0]['team']>> = {
  'frontend team': 'frontend',
  'backend team': 'backend',
  'docs team': 'docs',
};

function TeamAnswer({ team, onLeave }: { team: DeskTeam; onLeave: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="bai-say" data-testid="team-answer">
      <Face team={FACES[team.team.toLowerCase()] ?? 'outside'} />
      <div className="bai-grow">
        <p className="bai-name">
          {team.team}, {clockText(new Date(team.at))}, <TicketPill id={team.ticketId} beforeOpen={onLeave} />
        </p>
        <p>“{team.answer}”</p>
        {team.blocked && <p className="bai-small bai-name">It says it cannot go on.</p>}
        {team.question && (
          <p className="bai-small">
            <button
              type="button"
              className="bai-link"
              aria-label={`How I asked the ${team.team} about ${team.ticketId}`}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              How I asked
            </button>
          </p>
        )}
        {open && <p className="bai-small">{team.question}</p>}
      </div>
    </li>
  );
}

/** Why no team has said anything. */
function noAnswer(desk: Desk, noAccount: boolean, first: boolean): string {
  if (desk.mode === 'off') return 'Nothing. It asks nobody while it is off.';
  if (desk.noTeam) return 'This project has no AI team, so there is nobody to ask.';
  if (noAccount) return 'Nothing. No team can work without an account.';
  return first ? 'Nobody was asked yet.' : 'No team was asked in the last day.';
}

/** "What the teams say": the answers of the last day, or why there is none. */
export function TeamsSay({
  desk,
  noAccount,
  first,
  onLeave,
}: {
  desk: Desk;
  /** No account is connected. */
  noAccount?: boolean;
  /** The board has had no round yet. */
  first?: boolean;
  onLeave: () => void;
}) {
  const answers = desk.mode === 'off' || noAccount ? [] : desk.teams;
  return (
    <section className="bai-card is-says is-paper" data-testid="teams-say">
      <div className="bai-top">
        <h2 className="bai-home-h2">What the teams say</h2>
      </div>
      <ul className="bai-talk">
        {answers.map((team) => (
          <TeamAnswer key={team.id} team={team} onLeave={onLeave} />
        ))}
        {!answers.length && <li>{noAnswer(desk, !!noAccount, !!first)}</li>}
      </ul>
    </section>
  );
}

/** The field that opens the chat of Board AI with what was typed. */
export function AskBar({ onAsk, off }: { onAsk: (text: string) => void; off?: string }) {
  const [text, setText] = useState('');
  const why = off ?? (text.trim() ? undefined : 'Write a question first');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (why) return;
    onAsk(text.trim());
    setText('');
  };
  return (
    <form className="bai-bar" onSubmit={submit}>
      <label className="bai-home-h3" htmlFor="bai-ask-field">
        Ask Board AI
      </label>
      <div className="bai-askbox">
        <Face />
        <input
          id="bai-ask-field"
          className="bai-field"
          value={text}
          placeholder="What should I do first today?"
          readOnly={!!off}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="bai-btn bai-btn-primary" title={why} aria-disabled={!!why}>
          Ask
        </button>
      </div>
    </form>
  );
}

/** "On this board" in Settings: the three choices of the first look, so that Board AI can be stopped from there. */
export function OnThisBoard({
  projectId,
  mode,
  canChange,
  onSaved,
  onError,
}: {
  projectId: string;
  mode: BoardMode | null;
  canChange: boolean;
  onSaved: () => Promise<unknown>;
  onError: (message: string | null) => void;
}) {
  const [picked, setPicked] = useState<BoardMode | null>(null);
  // one after the other, so that the choice pressed last is the one that stays
  const queue = useRef(Promise.resolve());
  const save = async (next: BoardMode) => {
    try {
      await assistApi.choose(projectId, next, false);
      await onSaved();
    } catch (e) {
      onError(extractError(e));
    } finally {
      setPicked((now) => (now === next ? null : now));
    }
  };
  const choose = (next: BoardMode) => {
    onError(null);
    setPicked(next);
    queue.current = queue.current.then(() => save(next));
  };
  return (
    <section className="bh-section" data-testid="on-this-board">
      <h3 className="bh-h">On this board</h3>
      <fieldset className="bh-seg" disabled={!canChange}>
        <legend className="bh-sr">On this board</legend>
        {CHOICES.map((c) => (
          <label key={c.mode}>
            <input
              type="radio"
              name="board-mode"
              checked={(picked ?? mode) === c.mode}
              onChange={() => choose(c.mode)}
              // pressing the marked choice again sets everything below as it says
              onClick={() => (picked ?? mode) === c.mode && choose(c.mode)}
            />
            <span>{c.name}</span>
          </label>
        ))}
      </fieldset>
      <p className="bh-small-text">{PROMISE}</p>
    </section>
  );
}

/** The settings of Board AI on one board: the choice, and below it what it may do, how often and how much. */
export function BoardSettings({
  projectId,
  mode,
  cfg,
  nextFull,
  canChange,
  onSaved,
  onError,
}: {
  projectId: string;
  mode: BoardMode | null;
  cfg: HealthConfig;
  nextFull: string | null;
  canChange: boolean;
  onSaved: () => Promise<unknown>;
  onError: (message: string | null) => void;
}) {
  return (
    <>
      <OnThisBoard projectId={projectId} mode={mode} canChange={canChange} onSaved={onSaved} onError={onError} />
      {/* with "Not here" nothing below has an effect */}
      <fieldset className="bh-below" disabled={mode === 'off'}>
        <RoundSettings
          projectId={projectId}
          cfg={cfg}
          nextFull={nextFull}
          canChange={canChange}
          onSaved={onSaved}
          onError={onError}
        />
      </fieldset>
    </>
  );
}
