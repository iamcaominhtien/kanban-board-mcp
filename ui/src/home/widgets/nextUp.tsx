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
  const [asked, setAsked] = useState<string | null>(null);
  const [started, setStarted] = useForAWhile<Started>();
  const [why, setWhy] = useForAWhile<{ words: string; key: string }>();
  const [busy, setBusy] = useState(false);
  const still = useRef(false);
  const focusBack = useFocusBack('.wg-hit');

  // the board's answer wins: a question about a ticket that is not next any more is not asked further
  const gone = asked !== null && !busy && next?.key !== asked;
  useEffect(() => {
    if (!gone || !asked) return;
    focusBack();
    setAsked(null);
    setWhy({ words: 'It is not next any more.', key: asked });
  }, [gone, asked, focusBack, setWhy]);

  const start = async (key: string, team: Team) => {
    if (still.current) return;
    still.current = true;
    // the question goes away with the focus on it
    focusBack();
    setBusy(true);
    try {
      await client.post(`/tickets/${key}/ai/run`, { teamId: team.id }, { timeout: 15_000 });
      setStarted({ key, team: team.name });
    } catch (error) {
      setWhy({ words: `Not started: ${detailOf(error) ?? 'the board did not answer.'}`, key });
    }
    still.current = false;
    setBusy(false);
    setAsked(null);
  };
  const ask = (key: string) => {
    setStarted(null);
    setWhy(null);
    setAsked(key);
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
  off: boolean;
  onStart: () => void;
  onKeep: () => void;
}

function Confirm({ ticket, team, off, onStart, onKeep }: ConfirmProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
  }, []);
  const escape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onKeep();
  };
  return (
    <>
      <Head right={ticket}>Start with {team.name}?</Head>
      <span className="wg-s">It uses your Claude plan.</span>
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
function Under({ next, why }: { next: NextTicket; why: string | null }) {
  if (why) return <Why words={why} className="w-200" />;
  if (!next.team) {
    return (
      <span className="wg-s low">{next.teams ? 'Pick its team in the app.' : 'No team can take it: set one up.'}</span>
    );
  }
  return <span className="wg-s low">{capital(next.priority)}, nothing blocks it</span>;
}

function Started({ snapshot, started }: { snapshot: WidgetProps['snapshot']; started: Started }) {
  const line = useRef<HTMLOutputElement>(null);
  // the buttons are gone: the words that say so take the focus they left
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    line.current?.setAttribute('tabindex', '-1');
    line.current?.focus();
  }, []);
  // said only once the board lists it there
  const moved = snapshot?.columns.find((c) => c.status === 'in-progress')?.tickets.some((t) => t.key === started.key);
  return (
    <>
      <Head right={started.key}>Next up</Head>
      <span className="wg-grow" />
      <output ref={line} className="wg-b">
        {started.team} started.
      </output>
      <span className="wg-s">{moved ? 'The card moved to In progress.' : 'The run is on its way.'}</span>
    </>
  );
}

/** The first ticket nothing blocks, and starting it after a question. */
export function NextUp(props: WidgetProps) {
  const { snapshot } = props;
  const next = snapshot?.nextUp ?? null;
  const starting = useStart(next);
  const { asked, started } = starting;
  const confirming = asked !== null && next?.key === asked && next.team ? next : null;
  const team = next?.team;

  // under another ticket the reason says which one it is about
  const failed = starting.why;
  const why = failed && failed.key !== next?.key ? `${failed.key}: ${failed.words}` : (failed?.words ?? null);

  let body;
  let open: (() => void) | undefined;
  if (started) body = <Started snapshot={snapshot} started={started} />;
  else if (confirming?.team) {
    const to = confirming.team;
    const go = () => void starting.start(confirming.key, to);
    body = (
      <Confirm ticket={confirming.key} team={to} off={props.off || starting.busy} onStart={go} onKeep={starting.keep} />
    );
  } else if (next) {
    if (team) open = () => starting.ask(next.key);
    else if (next.teams) open = opener(props, next.key);
    body = (
      <>
        <Art size="2x1">{ARROW_ART}</Art>
        <Head>Next up</Head>
        <span className="wg-b b-20 up-8 w-200">{next.title}</span>
        <Under next={next} why={why} />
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
      title={confirming || started ? undefined : next?.title}
      empty={!next && !started}
      onOpen={open}
      openLabel={team ? 'Start the next ticket' : 'Open Next up'}
    >
      {body}
    </Frame>
  );
}
