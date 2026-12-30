/** The mark "Chosen for you" on a ticket, and the list of choices behind it (design/detail/rules.md, `rules.mark.*`). */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { changeJoined, chosenKey, useChosen } from '../../../api/aiChosen';
import { extractError } from '../../../api/extractError';
import { questionsApi } from '../../../api/questions';
import { subscribeSSE } from '../../../hooks/sseEvents';
import type { Choice } from '../../../types/aiChosen';
import { useEscape } from '../questions/useEscape';
import { andWords } from '../release/releaseLogic';
import { Button, focusNow, Note, TextLink } from '../release/releaseParts';
import '../release/release.css';
import './chosen.css';

/** How long "Changed: …" stays. */
const CHANGED_MS = 10_000;

/** "KAN-205, and KAN-206, 207 and 208 build on it" */
export function buildOnWords({
  on,
  builders,
  joined,
  changeTicket,
}: Pick<Choice, 'on' | 'builders' | 'joined' | 'changeTicket'>): string {
  // what had joined was built on the choice before: only the ticket for the change is about this one
  if (joined && changeTicket) return `${changeTicket} is the ticket for this change`;
  if (!builders.length) return `${on} is built on it`;
  const rest = builders.map((key, at) => (at ? key.slice(key.lastIndexOf('-') + 1) : key));
  return `${on}, and ${andWords(rest)} ${builders.length === 1 ? 'builds' : 'build'} on it`;
}

/** What the last change came to. */
type Said =
  | { changed: string; builders: string[] }
  | { made: string; version: string | null; title: string; on: string }
  | { failed: string };

function ChangedNote({ said, onOpen }: Readonly<{ said: Said; onOpen: (key: string) => void }>) {
  if ('failed' in said) return <Note tone="bad">{said.failed}</Note>;
  if ('made' in said)
    return (
      <>
        <Note tone="warn">{said.on} has joined already, so it does not go back.</Note>
        <TextLink onClick={() => onOpen(said.made)}>
          New in {said.version}: {said.title}
        </TextLink>
      </>
    );
  const verb = said.builders.length === 1 ? 'takes' : 'take';
  const takes = said.builders.length ? ` ${andWords(said.builders)} ${verb} the new choice.` : '';
  return (
    <Note icon="check">
      Changed: {said.changed}.{takes}
    </Note>
  );
}

/** The question again, with the choice taken marked; picking another one changes it. */
function Again({
  choice,
  busy,
  onPick,
  onKeep,
}: Readonly<{ choice: Choice; busy: boolean; onPick: (key: string) => void; onKeep: () => void }>) {
  return (
    <div className="ch-point">
      <h4>{choice.question}</h4>
      {choice.options.map((option) => {
        const taken = option.key === choice.chosenKey;
        return (
          <button
            key={option.key}
            type="button"
            className="ch-option"
            aria-pressed={taken}
            disabled={busy}
            ref={taken ? focusNow : undefined}
            onClick={() => (taken ? onKeep() : onPick(option.key))}
          >
            <b>{option.label}</b>
            {taken && <span>Chosen for you.</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The mark on a ticket; nothing when no choice was taken for it. */
export function ChosenForYou({
  ticketId,
  onOpen,
  variant = 'mark',
  change: changeable = 'on',
  empty = 'No question was answered for you. Any choices the plan made itself are in the comments of this release.',
}: Readonly<{
  ticketId: string;
  onOpen: (key: string) => void;
  /** `mark`: a link that opens the list; `page`: the list itself, as a part of the release page. */
  variant?: 'mark' | 'page';
  /** Whether a choice can be changed from here: `off` shows the link without doing anything, `none` leaves it out. */
  change?: 'on' | 'off' | 'none';
  /** What the page variant says with no choice in its list. */
  empty?: string;
}>) {
  const paged = variant === 'page';
  const qc = useQueryClient();
  const { data, isError } = useChosen(ticketId);
  const [unfolded, setUnfolded] = useState(false);
  const open = paged || unfolded;
  const [again, setAgain] = useState<string | null>(null);
  const [asked, setAsked] = useState<{ choice: Choice; key: string } | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // the choice asked about again; none once it has left the list
  const asking = data?.find((c) => c.questionId === again) ?? null;
  useEscape(ref, (e) => {
    // on the page the list itself cannot be closed: Esc then leaves the page
    if (!open || (paged && !asking)) return;
    // one step back: the question, then the list; the ticket stays open
    e.preventDefault();
    e.stopPropagation();
    if (asking) {
      setAgain(null);
      // the list comes back: the focus with it
      requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('.ch-list button')?.focus());
    } else setUnfolded(false);
    setAsked(null);
  });
  useEffect(() => {
    if (unfolded) ref.current?.querySelector<HTMLButtonElement>('.ch-list button')?.focus();
  }, [unfolded]);
  useEffect(
    () =>
      subscribeSSE((message) => {
        if (message.includes('question')) void qc.invalidateQueries({ queryKey: chosenKey(ticketId) });
      }),
    [qc, ticketId],
  );
  useEffect(() => {
    if (!said || !('changed' in said)) return undefined;
    const timer = window.setTimeout(() => setSaid(null), CHANGED_MS);
    return () => window.clearTimeout(timer);
  }, [said]);

  // the line of what a change came to stays when the choice has left the list
  if (!paged && !data?.length && !said) return null;

  const change = async (choice: Choice, key: string) => {
    const label = choice.options.find((o) => o.key === key)?.label ?? key;
    setBusy(true);
    try {
      if (choice.joined) {
        const { changeTicket } = await changeJoined(choice.questionId, key);
        const title = `Change: ${choice.question} → ${label}`;
        setSaid({ made: changeTicket, version: choice.version, title, on: choice.joinedOn ?? choice.on });
      } else {
        await questionsApi.answer(choice.questionId, { key });
        setSaid({ changed: label, builders: choice.builders });
      }
      setAgain(null);
    } catch (error) {
      setSaid({ failed: extractError(error) });
    }
    setAsked(null);
    setBusy(false);
    void qc.invalidateQueries({ queryKey: chosenKey(ticketId) });
  };
  const pick = (choice: Choice, key: string) => {
    setSaid(null);
    // a release that was handed over goes back to Running: ask first
    if (choice.joined && choice.prNumber !== null) setAsked({ choice, key });
    else void change(choice, key);
  };

  return (
    <div className="rl rl-stack ch" ref={ref}>
      {!paged && (
        <div>
          <button type="button" className="rl-link" aria-expanded={open} onClick={() => setUnfolded(!open)}>
            Chosen for you
          </button>
        </div>
      )}
      {open && (
        <>
          <h3>Chosen for you, easy to change</h3>
          {paged && data?.length === 0 && <p className="rl-muted">{empty}</p>}
          {paged && !data && isError && <p className="rl-muted">Couldn&apos;t load what was chosen.</p>}
          {/* the question takes the list's place */}
          <ul className="ch-list" hidden={asking !== null}>
            {(data ?? []).map((choice) => (
              <li key={choice.questionId}>
                <div>
                  <b>{choice.choice}</b>
                  <span className="rl-muted">{buildOnWords(choice)}</span>
                  {choice.final && (
                    <span className="rl-muted">{choice.version} is released, so this choice does not change.</span>
                  )}
                </div>
                {choice.canChange && changeable !== 'none' && (
                  <TextLink
                    why={changeable === 'off' ? 'Not connected' : null}
                    onClick={() => {
                      setSaid(null);
                      setAgain(asking === choice ? null : choice.questionId);
                    }}
                  >
                    Change
                  </TextLink>
                )}
              </li>
            ))}
          </ul>
          {asking && (
            <Again
              key={asking.questionId}
              choice={asking}
              busy={busy}
              onPick={(key) => pick(asking, key)}
              onKeep={() => setAgain(null)}
            />
          )}
          {asked && (
            <div className="ch-point">
              <p>
                The release goes back to Running. Do not merge pull request #{asked.choice.prNumber} before the new
                ticket is in.
              </p>
              <div className="ch-row">
                <Button focus onClick={() => setAsked(null)}>
                  Keep it
                </Button>
                <Button primary busy={busy} onClick={() => void change(asked.choice, asked.key)}>
                  Change the choice
                </Button>
              </div>
            </div>
          )}
          {said && <ChangedNote said={said} onOpen={onOpen} />}
        </>
      )}
    </div>
  );
}
