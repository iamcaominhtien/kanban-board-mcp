/**
 * "How it goes" on a ticket a team works on (design/detail: team.ticket.*): what the team last said or did, or what the
 * board knows without asking it, and the button "Ask the team".
 */
import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { assistApi, assistKeys, useCheckinLine } from '../../api/assist';
import { SEND_NOW } from '../../api/sendNow';
import boardAiFace from '../../assets/boardai_work.webp';
import { useOnline } from '../../hooks/useOnline';
import type { Checkin, CheckinLine } from '../../types/assist';
import { AiAvatar } from '../ai/aiUi';
import { LineIcon } from '../ui/LineIcon';
import { clockText, untilText } from './roundText';
import { teamName } from './suggestionText';
import './howItGoes.css';

const NOT_LIVE = 'The team was not asked: the question did not reach it. Try again in a minute.';
const WAITS = 'The team waits for an answer. Write it in a comment below.';
const KNEW = 'The board knew this, so the team was not asked.';

/** After so many minutes without an answer the board says so. */
const NO_ANSWER_MINUTES = 15;

/** How long a question that did not get through is still news. */
const NOT_LIVE_MINUTES = 10;

/** Who says the line, when, and what; `note` stands under it. */
export interface Told {
  face: 'team' | 'board' | 'outside';
  who: string;
  when: string;
  words: string;
  note?: string;
}

const clock = (iso: string | null | undefined) => (iso ? clockText(new Date(iso)) : '');

const minutes = (n: number) => `${n} minute${n === 1 ? '' : 's'}`;

const minutesSince = (iso: string, now: Date) => Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** A step without its closing period, to go on after it with a comma. */
const unended = (text: string) => (text.endsWith('.') ? text.slice(0, -1) : text);

const going = (line: CheckinLine) =>
  !!line.run && !['finished', 'failed', 'cancelled', 'timed_out'].includes(line.run.state);

/** What the board knows that makes a question needless, as a sentence; null when nothing does now. */
function known(line: CheckinLine, now: Date): string | null {
  if (line.explains === 'question') return 'It asked you a question and waits for your answer.';
  if (line.explains === 'paused') return 'The team is paused.';
  // the command that runs now, which may not be the one the check-in saw
  if (line.explains !== 'command' || !line.commandSince) return null;
  return `A command has been running for ${minutes(minutesSince(line.commandSince, now))}.`;
}

/** What a press came to when the board put no question to the team: why, as sentences; null when it asked. */
export function notAsked(row: Pick<Checkin, 'state' | 'reason'>, line: CheckinLine | undefined, now: Date) {
  if (row.state !== 'not_needed') return null;
  if (row.reason === 'not_live') return NOT_LIVE;
  if (row.reason === 'ended' || !row.reason) return 'The team was not asked: its run ended.';
  const why = line && known({ ...line, explains: row.reason }, now);
  return why ? `${why} ${KNEW}` : KNEW;
}

/** Whether the run went on after a silence and has a step newer than what its team last said. */
function outdated({ checkin, moved, answered, lastStep }: CheckinLine): boolean {
  if (checkin?.state !== 'no_answer' || !moved || !lastStep) return false;
  return Date.parse(lastStep.at) > Date.parse(answered?.answeredAt ?? '');
}

/** The last thing the team said, else the last thing it did. */
function lastHeard(line: CheckinLine): { when: string; words: string } {
  const answered = line.answered;
  if (answered?.answer && !outdated(line)) return { when: clock(answered.answeredAt), words: answered.answer };
  if (line.lastStep) return { when: clock(line.lastStep.at), words: sentence(line.lastStep.text) };
  return { when: 'now', words: 'It has no step yet.' };
}

/** The line of a run that is over. */
function ended(line: CheckinLine): string {
  return line.tasks ? `The run ended. ${line.tasks} ${line.tasksOf} are ticked.` : 'The run ended.';
}

function noAnswer(line: CheckinLine, askedAt: string): Told {
  const since = `no answer from the ${teamName(line.team ?? '')} since ${clock(askedAt)}.`;
  const step = line.lastStep ? ` Its last step: ${unended(line.lastStep.text)}, ${clock(line.lastStep.at)}.` : '';
  const noticed = new Date(Date.parse(askedAt) + NO_ANSWER_MINUTES * 60_000);
  return { face: 'board', who: 'Board AI', when: clockText(noticed), words: `${since}${step}` };
}

/** An AI from outside by the name of its program; one that sent none keeps the board's word for it. */
const yours = (label: string) => (label.startsWith('Outside AI') ? label : `Your ${label}`);

/** What "How it goes" says about the ticket at `now`. */
export function told(line: CheckinLine, now: Date): Told {
  if (line.outside) {
    const words = `last sign of life ${minutes(minutesSince(line.outside.lastSeen, now))} ago.`;
    return { face: 'outside', who: yours(line.outside.label), when: clock(line.outside.lastSeen), words };
  }
  const who = teamName(line.team ?? '');
  if (!going(line)) return { face: 'team', who, when: clock(line.run?.endedAt), words: ended(line) };
  const latest = line.checkin;
  if (latest?.state === 'no_answer' && !line.moved) return noAnswer(line, latest.askedAt);
  const knows = latest?.state === 'not_needed' ? known(line, now) : null;
  if (knows) return { face: 'team', who, when: 'now', words: knows, note: KNEW };
  const heard: Told = { face: 'team', who, ...lastHeard(line) };
  if (line.off === 'waits') return { ...heard, note: WAITS };
  const lost = latest?.reason === 'not_live' && minutesSince(latest.askedAt, now) < NOT_LIVE_MINUTES;
  return lost ? { ...heard, note: NOT_LIVE } : heard;
}

/** Why "Ask the team" cannot be pressed; null when it can. */
export function whyOff(line: CheckinLine, online: boolean): string | null {
  if (!online) return 'Not connected';
  switch (line.off) {
    case 'no_right':
      return 'You can read this project, not change it';
    case 'outside':
      return 'It works in your own window, so the board cannot ask it';
    case 'no_run':
      return 'No team works on this ticket now';
    case 'not_started':
      return 'The team has not started yet';
    case 'waits':
      return 'The team already waits for your answer';
    case 'limit':
      return line.limitUntil
        ? `Held back by your limit until ${untilText(new Date(line.limitUntil))}`
        : 'Held back by your limit';
    default:
      return null;
  }
}

function Face({ face }: { face: Told['face'] }) {
  if (face === 'board') {
    return (
      <span className="hig-face" aria-hidden="true">
        <img src={boardAiFace} alt="" />
      </span>
    );
  }
  return (
    <span className="hig-ai" aria-hidden="true">
      <AiAvatar size={40} round />
    </span>
  );
}

/**
 * Takes the focus when it appears: after a press that failed, the next thing to press. Never from somebody who has
 * moved on, say to the comment they are writing.
 */
function takeFocus(button: HTMLButtonElement | null) {
  const at = document.activeElement;
  if (at === document.body || at?.closest('.hig')) button?.focus();
}

/** The section; nothing for a ticket no team or outside AI works or worked on. */
export function HowItGoes({ ticketId }: Readonly<{ ticketId: string }>) {
  const online = useOnline();
  const askButton = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const { data: line, dataUpdatedAt } = useCheckinLine(ticketId);
  const ask = useMutation({
    mutationFn: () => assistApi.askTeam(ticketId),
    ...SEND_NOW,
    onSettled: () => queryClient.invalidateQueries({ queryKey: assistKeys.checkin(ticketId) }),
  });
  if (!line || (!line.run && !line.outside)) return null;
  const said = told(line, new Date());
  const why = whyOff(line, online);
  const busy = ask.isPending || (line.checkin?.state === 'asked' && line.off !== 'no_run');
  return (
    <section className="hig" aria-label="How it goes" data-testid="how-it-goes">
      {!online && (
        <p className="hig-note hig-warn">
          <LineIcon name="warning" size={13} />
          <span className="hig-grow">
            Not connected. This is what the board last said, at {clockText(new Date(dataUpdatedAt))}.
          </span>
        </p>
      )}
      {/* no second try to offer while asking is off */}
      {ask.isError && !why && (
        <p className="hig-note hig-bad" role="alert">
          <LineIcon name="warning" size={13} />
          <span className="hig-grow">Couldn&apos;t ask the team. Nothing was changed.</span>
          <button
            ref={takeFocus}
            type="button"
            className="hig-link"
            onClick={() => {
              // this button goes with the message: the focus moves on before it does
              askButton.current?.focus();
              ask.mutate();
            }}
          >
            Try again
          </button>
        </p>
      )}
      <h3 className="hig-title">How it goes</h3>
      <div className="hig-say">
        <Face face={said.face} />
        <div className="hig-words">
          <p>
            <b>
              {said.who}, {said.when}:
            </b>{' '}
            {said.words}
          </p>
          {said.note && <p className="hig-under">{said.note}</p>}
        </div>
      </div>
      <div className="hig-acts">
        <button
          ref={askButton}
          type="button"
          className="hig-btn"
          aria-disabled={busy || !!why}
          aria-busy={busy}
          onClick={() => !busy && !why && ask.mutate()}
        >
          {busy ? 'Asking' : 'Ask the team'}
        </button>
        {why ? <span className="hig-why">{why}.</span> : <span className="hig-plan">Uses your Claude plan</span>}
      </div>
    </section>
  );
}
