/** "Next up": the ticket to start next. A click asks with which team, then starts its run. */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { client } from '../../api/client';
import type { NextTicket } from '../types';
import { detailOf } from './detail';
import { opener } from './open';
import type { WidgetProps } from './types';
import { useFocusBack } from './useFocusBack';
import { Art, Empty, Frame, Head, Why } from './Widget';
import { ARROW_ART } from './moreArt';
import { WHY_MS } from './yourTurn';

type Team = NonNullable<NextTicket['team']>;

interface Started {
  key: string;
  team: string;
  paused: boolean;
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Words about one ticket that go by themselves after six seconds. */
function useForAWhile<T>(): [T | null, (value: T | null) => void] {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (!value) return undefined;
    const timer = setTimeout(() => setValue(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return [value, setValue];
}

/** What a click on the widget does: it asks, then starts, then says what came of it. */
function useStart(next: NextTicket | null) {
  // the ticket and the team the question named: neither may change under the click
  const [asked, setAsked] = useState<{ key: string; team: Team } | null>(null);
  const [started, setStarted] = useForAWhile<Started>();
  const [why, setWhy] = useForAWhile<{ words: string; key: string }>();
  const [busy, setBusy] = useState(false);
  const still = useRef(false);
  const focusBack = useFocusBack('.wg-hit');

  // the board's answer wins: a question about a ticket that is not next any more is not asked further
  const gone = asked !== null && !busy && (next?.key !== asked.key || next.team?.id !== asked.team.id);
  useEffect(() => {
    if (!gone || !asked) return;
    focusBack();
    setAsked(null);
    const words = next?.key === asked.key ? 'Its team changed: ask again.' : 'It is not next any more.';
    setWhy({ words, key: asked.key });
  }, [gone, asked, next?.key, focusBack, setWhy]);

  const start = async (key: string, team: Team) => {
    if (still.current) return;
    still.current = true;
    // the question goes away with the focus on it
    focusBack();
    setBusy(true);
    try {
      await client.post(`/tickets/${key}/ai/run`, { teamId: team.id }, { timeout: 15_000 });
      setStarted({ key, team: team.name, paused: Boolean(team.paused) });
    } catch (error) {
      setWhy({ words: `Not started: ${detailOf(error) ?? 'the board did not answer.'}`, key });
    }
    still.current = false;
    setBusy(false);
    setAsked(null);
  };
  const ask = (key: string, team: Team) => {
    setStarted(null);
    setWhy(null);
    setAsked({ key, team });
  };
  const keep = () => {
    focusBack();
    setAsked(null);
  };
  return { asked, started, why, busy, ask, keep, start };
}

interface ConfirmProps {
  ticket: string;
  team: Team;
  /** What else "Start" does or where, if anything. */
  also: string;
  off: boolean;
  onStart: () => void;
  onKeep: () => void;
}

function Confirm({ ticket, team, also, off, onStart, onKeep }: ConfirmProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
  }, []);
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    onKeep();
  };
  return (
    <>
      <Head right={ticket}>Start with {team.name}?</Head>
      <span className="wg-s">It uses your Claude plan.</span>
      {also && (
        <span className="wg-s wg-one" title={also}>
          {also}
        </span>
      )}
      <span className="wg-grow" />
      <span className="wg-btns">
        <button ref={button} type="button" className="an" disabled={off} onClick={onStart} onKeyDown={escape}>
          Start
        </button>
        <button type="button" className="an an-soft" disabled={off} onClick={onKeep} onKeyDown={escape}>
          Not now
        </button>
      </span>
    </>
  );
}

/** The line under the title: why it did not start, why it cannot, or what makes it next. */
function Under({ next, why, project }: { next: NextTicket; why: string | null; project: string | null }) {
  if (why) return <Why words={why} className="wg-two-lines" />;
  if (!next.team) {
    return (
      <span className="wg-s low">{next.teams ? 'Pick its team in the app.' : 'No team can take it: set one up.'}</span>
    );
  }
  return (
    <span className="wg-s wg-one low w-200">
      {capital(next.priority)}, {project ? `in ${project}` : 'nothing blocks it'}
    </span>
  );
}

function afterwards(paused: boolean, held: boolean, moved: boolean | undefined): string {
  if (paused) return 'When AI is resumed.';
  if (held) return 'When the usage limit opens.';
  return moved ? 'The card moved to In progress.' : 'The run is on its way.';
}

function Started({ snapshot, started }: { snapshot: WidgetProps['snapshot']; started: Started }) {
  const line = useRef<HTMLOutputElement>(null);
  // the buttons are gone: the words that say so take the focus they left
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    line.current?.setAttribute('tabindex', '-1');
    line.current?.focus();
  }, []);
  // every new run is queued for a moment: only the board's waiting list says that the usage limit holds it
  const held = snapshot?.queue?.some((q) => q.key === started.key && q.reason === 'limit') ?? false;
  // said only once the board lists it there
  const moved = snapshot?.columns.find((c) => c.status === 'in-progress')?.tickets.some((t) => t.key === started.key);
  return (
    <>
      <Head right={started.key}>Next up</Head>
      <span className="wg-grow" />
      <output ref={line} className="wg-b">
        {started.team} {held || started.paused ? 'will start it.' : 'started.'}
      </output>
      <span className="wg-s">{afterwards(started.paused, held, moved)}</span>
    </>
  );
}

/** The name of the ticket's project, when it is not the one Home shows. */
function otherProjectOf(snapshot: WidgetProps['snapshot'], next: NextTicket | null): string | null {
  if (!next?.projectId || next.projectId === snapshot?.project?.id) return null;
  return snapshot?.projects.find((p) => p.id === next.projectId)?.name ?? null;
}

/** What else "Start" does or where, if anything. The line may be cut: who loses the ticket comes first. */
function alsoWords(next: NextTicket | null, elsewhere: string | null): string {
  return [
    next?.assignee && `Takes it off ${next.assignee}.`,
    next?.team?.paused && 'Paused: starts later.',
    elsewhere && `In ${elsewhere}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Why it did not start. Under another ticket the reason says which one it is about. */
function reasonFor(failed: { words: string; key: string } | null, next: NextTicket | null): string | null {
  if (!failed) return null;
  return failed.key === next?.key ? failed.words : `${failed.key}: ${failed.words}`;
}

/** The first ticket nothing blocks, and starting it after a question. */
export function NextUp(props: WidgetProps) {
  const { snapshot } = props;
  const next = snapshot?.nextUp ?? null;
  const starting = useStart(next);
  const { asked, started } = starting;
  const confirming = asked !== null && next?.key === asked.key && next.team?.id === asked.team.id ? asked : null;
  const team = next?.team;
  // another project's ticket is named with its project
  const elsewhere = otherProjectOf(snapshot, next);
  const also = alsoWords(next, elsewhere);
  const why = reasonFor(starting.why, next);

  let body;
  let open: (() => void) | undefined;
  if (started) {
    open = opener(props, started.key);
    body = <Started snapshot={snapshot} started={started} />;
  } else if (confirming) {
    const go = () => void starting.start(confirming.key, { ...confirming.team, paused: team?.paused });
    body = (
      <Confirm
        ticket={confirming.key}
        team={confirming.team}
        also={also}
        off={props.off || starting.busy}
        onStart={go}
        onKeep={starting.keep}
      />
    );
  } else if (next) {
    if (team) open = () => starting.ask(next.key, team);
    // with no team to start it, the ticket is where one is picked or set up
    else open = opener(props, next.key);
    body = (
      <>
        <Art size="2x1">{ARROW_ART}</Art>
        <Head>Next up</Head>
        <span className="wg-b b-20 up-8 w-200">{next.title}</span>
        <Under next={next} why={why} project={elsewhere} />
      </>
    );
  } else {
    body = (
      <>
        {why && <Why words={why} />}
        <Empty title="Next up" words="No ticket waits to start." />
      </>
    );
  }

  return (
    <Frame
      {...props}
      id="next_up"
      name="Next up"
      tone={started ? 'work' : 'butter'}
      what="the next ticket"
      face={`${confirming?.key}/${started?.key}/${next?.key}`}
      title={confirming || started ? undefined : (why ?? next?.title)}
      empty={!next && !started}
      onOpen={open}
      openLabel={team && !started ? 'Start the next ticket' : 'Open Next up'}
    >
      {body}
    </Frame>
  );
}
