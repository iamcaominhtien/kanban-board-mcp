/** How long the texts of the log are kept: nothing is emptied before a person says yes (design/detail/log.md). */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { isAxiosError } from 'axios';
import type { Keep, LogCare, Preview } from '../../api/aiLog';
import { personName } from '../assist/suggestionText';
import { DaysList } from './DaysList';
import { EmptyAsk } from './EmptyAsk';
import { keptWords } from './logCareWords';

export const DAYS = [30, 90, 180, 365];
const SAID_MS = 10_000;
const LOST = "Couldn't save this. Everything stays as it is.";
export const NOT_ADMIN = 'Only an admin of this project can decide this';

export interface KeepActions {
  preview: (days: number) => Promise<Preview>;
  keep: (days: number, wouldEmpty: number) => Promise<unknown>;
  reload: () => unknown;
}

interface Props {
  care: LogCare;
  offline: boolean;
  actions: KeepActions;
}

/** What to say for a while, and whether it went wrong. */
interface Said {
  text: string;
  bad?: boolean;
  /** A choice of this person was kept. */
  saved?: boolean;
}

function useSaid() {
  const [said, setSaid] = useState<Said | null>(null);
  useEffect(() => {
    if (!said || said.bad) return;
    const timer = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(timer);
  }, [said]);
  return [said, setSaid] as const;
}

/** Says who changed the choice while it was on the screen. */
export function useTheirChange(keep: Keep, you: string, mine: boolean, say: Dispatch<SetStateAction<Said | null>>) {
  const seen = useRef(keep.confirmedAt);
  useEffect(() => {
    if (seen.current === keep.confirmedAt) return;
    seen.current = keep.confirmedAt;
    const by = keep.confirmedBy;
    if (mine) return;
    if (by && by !== you) say({ text: `Changed just now by ${personName(by, you)}.` });
    // a save that failed here says that everything stays as it was, which is not so any more
    else say((said) => (said?.bad ? null : said));
  }, [keep.confirmedAt, keep.confirmedBy, you, mine, say]);
}

/** A choice of days: saved at once when nothing more goes, asked first when texts may be emptied sooner. */
export function useChoice(keep: Keep, actions: KeepActions) {
  const [asked, setAsked] = useState<{ days: number; preview: Preview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useSaid();
  const failed = () => setSaid({ text: LOST, bad: true });
  const save = async (days: number, wouldEmpty: number) => {
    const longer = keep.days !== null && keep.days > 0 && days > keep.days;
    setBusy(true);
    setSaid(null);
    try {
      await actions.keep(days, wouldEmpty);
      const text = longer ? 'Saved. What is emptied already does not come back.' : 'Saved.';
      setSaid({ text, saved: true });
    } catch (error) {
      // the number that was agreed to is not the number any more: the question comes again, with the new one
      if (isAxiosError(error) && error.response?.status === 409) await ask(days);
      else failed();
    }
    setBusy(false);
  };
  async function ask(days: number) {
    try {
      setAsked({ days, preview: await actions.preview(days) });
    } catch {
      failed();
    }
  }
  const choose = async (days: number) => {
    const current = keep.days;
    if (days === current) return;
    const sooner = days > 0 && (current === null || current === 0 || days < current);
    if (sooner) return ask(days);
    try {
      const wouldEmpty = days === 0 ? 0 : (await actions.preview(days)).wouldEmpty;
      await save(days, wouldEmpty);
    } catch {
      failed();
    }
  };
  const yes = () => {
    if (!asked) return;
    setAsked(null);
    void save(asked.days, asked.preview.wouldEmpty);
  };
  return { asked, busy, said, setSaid, choose, yes, no: () => setAsked(null) };
}

/**
 * Where the focus goes as the design's states say: to the button of a number just picked or to "Try again", and to the
 * list of days once a choice is kept.
 */
export function useKeepFocus<T extends HTMLElement>(keep: Keep, said: Said | null, picked: number | null) {
  const box = useRef<T>(null);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (picked !== null) primary.current?.focus();
  }, [picked]);
  useEffect(() => {
    if (said?.bad) primary.current?.focus();
    if (said?.saved) box.current?.querySelector<HTMLButtonElement>('.lg-pick > button')?.focus();
  }, [said, keep.days]);
  return { box, primary };
}

/** Why the buttons of the days do nothing, or nothing. */
export function whyOff(care: LogCare, offline: boolean): string {
  if (offline) return 'Not connected';
  return care.canChange ? '' : NOT_ADMIN;
}

/** What a choice came to. */
export function SaidLine({ said }: Readonly<{ said: Said | null }>) {
  if (!said) return null;
  if (!said.bad) return <output className="lg-small lg-strong lg-said">{said.text}</output>;
  return (
    <p className="lg-small lg-strong" role="alert">
      {said.text}
    </p>
  );
}

/** The dialog of a choice that waits for its yes, over whatever shows it. */
export function Question({ keep, choice }: Readonly<{ keep: Keep; choice: ReturnType<typeof useChoice> }>) {
  if (!choice.asked) return null;
  const { days, preview } = choice.asked;
  return (
    <EmptyAsk
      days={days}
      instead={keep.days && keep.days > days ? keep.days : undefined}
      preview={preview}
      onNo={choice.no}
      onYes={choice.yes}
    />
  );
}

/** The question while nobody said yes, and the choice once somebody did. */
export function LogKeep({ care, offline, actions }: Readonly<Props>) {
  const { keep, you } = care;
  const choice = useChoice(keep, actions);
  const [picked, setPicked] = useState<number | null>(null);
  useTheirChange(keep, you, choice.busy, choice.setSaid);
  const off = whyOff(care, offline);
  const { box, primary } = useKeepFocus<HTMLElement>(keep, choice.said, picked);
  const question = <Question keep={keep} choice={choice} />;
  if (keep.days === null) {
    const days = picked ?? keep.suggested;
    const label = choice.said?.bad ? 'Try again' : `Empty after ${days} days`;
    return (
      <section className="lg-care-card is-plan" data-testid="log-keep" ref={box}>
        <h2 className="lg-h2">Nothing is deleted. Keep for {days} days?</h2>
        <p>
          If you say yes, the text of an entry of this project is emptied for good after {days} days. Who, what and when
          stay. Refusals keep their text for 365 days. Until you answer, everything stays.
        </p>
        <SaidLine said={choice.said} />
        <div className="lg-row">
          <button
            type="button"
            ref={primary}
            className="lg-btn lg-primary"
            aria-disabled={!!off || choice.busy}
            title={off || undefined}
            onClick={() => !off && !choice.busy && void choice.choose(days)}
          >
            {choice.busy ? <span className="lg-spin" aria-hidden="true" /> : null}
            {label}
          </button>
          <DaysList value={days} options={DAYS} off={off} onPick={setPicked} />
        </div>
        {care.canChange ? null : <p>{NOT_ADMIN}. Until then everything stays.</p>}
        {question}
      </section>
    );
  }
  const words = keptWords(keep, you);
  return (
    <section className="lg-care" data-testid="log-keep" ref={box}>
      <h2 className="lg-h2">{words.title}</h2>
      <p>{words.body}</p>
      <SaidLine said={choice.said} />
      <div className="lg-row">
        <DaysList value={keep.days} options={[...DAYS, 0]} off={off} onPick={(d) => void choice.choose(d)} />
      </div>
      {care.canChange ? null : <p>{NOT_ADMIN}.</p>}
      {question}
    </section>
  );
}
