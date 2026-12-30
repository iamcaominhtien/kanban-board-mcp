/** The windows of a release: approve without checks, close, add a ticket, accept one as it is. */
import { useId, useState, type KeyboardEvent } from 'react';
import { useOpenReleases } from '../../../api/aiReleases';
import type { Ticket } from '../../../types';
import type { Release, ReleaseTicket } from '../../../types/aiReleases';
import { openSettingsAt } from '../../aiteam/settingsLink';
import { acceptWithout, acceptsHeldFiles, closeWords, findTickets, REASON_FIRST, stopWords } from './releaseLogic';
import { AcceptingFiles } from './HeldFiles';
import { Button, Dialog, Note, TextLink, focusNow } from './releaseParts';

/** What every window gets. Its action answers with why it failed, or null when it worked. */
interface WindowProps {
  release: Release;
  onClose: () => void;
}

/** The commands the board checks with are a setting of the project. */
export const openCommands = () => openSettingsAt({ page: 'ai', setting: 'ai-repos' });

/** Runs the action of a window: it stays open with the reason when that fails. */
function useSend<A extends unknown[]>(send: (...args: A) => Promise<string | null>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const go = async (...args: A) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const why = await send(...args);
    setBusy(false);
    setProblem(why);
  };
  return { busy, problem, go };
}

/** Nothing is checked in this project: only a person can say that the word of the team is enough. */
export function NoChecksWindow({ onClose, onApprove }: Readonly<{ onClose: () => void; onApprove: () => void }>) {
  return (
    <Dialog
      title="Approve without checks?"
      onClose={onClose}
      buttons={
        <>
          <Button focus onClick={onClose}>
            Cancel
          </Button>
          <Button primary onClick={onApprove}>
            Approve anyway
          </Button>
        </>
      }
    >
      <p>The board checks nothing here. Only the team&apos;s own word counts.</p>
      <p>
        <TextLink onClick={openCommands}>Set the commands</TextLink>
      </p>
    </Dialog>
  );
}

/** Asks before a release is closed for good. */
export function CloseWindow({
  release,
  onClose,
  onConfirm,
}: Readonly<WindowProps & { onConfirm: () => Promise<string | null> }>) {
  const { busy, problem, go } = useSend(onConfirm);
  return (
    <Dialog
      title={`Close release ${release.version}?`}
      onClose={onClose}
      buttons={
        <>
          <Button focus onClick={onClose}>
            Keep it
          </Button>
          <Button primary busy={busy} onClick={() => void go()}>
            Close the release
          </Button>
        </>
      }
    >
      {closeWords(release).map((line) => (
        <p key={line}>{line}</p>
      ))}
      {problem && <Note tone="bad">{problem}</Note>}
    </Dialog>
  );
}

/** Asks before the runs of a release are cancelled. */
export function StopWindow({ release, onClose, onStop }: Readonly<WindowProps & { onStop: () => void }>) {
  return (
    <Dialog
      title={`Stop release ${release.version}?`}
      onClose={onClose}
      buttons={
        <>
          <Button focus onClick={onClose}>
            Keep going
          </Button>
          <Button primary onClick={onStop}>
            Stop the run
          </Button>
        </>
      }
    >
      <p>{stopWords(release)}</p>
    </Dialog>
  );
}

/** Takes a ticket as it is; the reason is kept with it. */
export function AcceptWindow({
  release,
  ticket,
  me,
  onClose,
  onAccept,
}: Readonly<
  WindowProps & {
    ticket: ReleaseTicket;
    me: string;
    onAccept: (reason: string, heldMark?: string) => Promise<string | null>;
  }
>) {
  const [reason, setReason] = useState('');
  const { busy, problem, go } = useSend((heldMark?: string) => onAccept(reason.trim(), heldMark));
  const why = reason.trim() ? null : REASON_FIRST;
  // a ticket that is still checked misses nothing yet, but for files that an earlier accept was refused over
  const checking = ticket.state === 'checking' && !acceptsHeldFiles(acceptWithout(ticket, me), ticket.heldFiles);
  const without = checking ? [] : acceptWithout(ticket, me);
  const held = acceptsHeldFiles(without, ticket.heldFiles);
  return (
    <Dialog
      title={`Accept ${ticket.key} anyway?`}
      onClose={onClose}
      buttons={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            key={why ? 'off' : 'on'}
            primary
            busy={busy}
            why={why}
            onClick={() => void go(held ? ticket.heldMark : undefined)}
          >
            Accept anyway
          </Button>
        </>
      }
    >
      {without.length > 0 ? (
        <div>
          <p>It joins release {release.version} although this is missing:</p>
          <ul className="rl-missing">
            {without.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p>It joins release {release.version} without waiting for its checks.</p>
      )}
      {held && <AcceptingFiles files={ticket.heldFiles} />}
      <label className="rl-label">
        <span>Why is it good enough?</span>
        <textarea
          className="rl-field"
          ref={focusNow}
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {why && <p className="rl-muted">Write a reason first. It is kept with the ticket.</p>}
      {problem && <Note tone="bad">{problem}</Note>}
    </Dialog>
  );
}

/** "Accept anyway" on a Go that was held back for its files: a person says that they are fine. */
export function FilesFineWindow({
  said,
  files,
  heldMark,
  onClose,
  onAccept,
}: Readonly<{
  said: string;
  files?: string[];
  heldMark?: string;
  onClose: () => void;
  /** Why it was not accepted, null when it was. */
  onAccept: (heldMark?: string) => Promise<string | null>;
}>) {
  const { busy, problem, go } = useSend(onAccept);
  return (
    <Dialog
      title="Accept these files anyway?"
      onClose={onClose}
      buttons={
        <>
          <Button focus onClick={onClose}>
            Cancel
          </Button>
          <Button primary busy={busy} onClick={() => void go(heldMark)}>
            Accept anyway
          </Button>
        </>
      }
    >
      <p>{said}</p>
      <AcceptingFiles files={files} />
      {problem && <Note tone="bad">{problem}</Note>}
    </Dialog>
  );
}

const ALL_TAKEN = 'Every open ticket is in a release already.';
const noneWords = (words: string, open: number) =>
  open ? `No ticket without a release has “${words}” in its name.` : ALL_TAKEN;

/** Finds a ticket by its name or number and adds it. */
export function AddWindow({
  release,
  allTickets,
  onClose,
  onAdd,
}: Readonly<WindowProps & { allTickets: Ticket[]; onAdd: (key: string) => Promise<string | null> }>) {
  const id = useId();
  const [words, setWords] = useState('');
  const [marked, setMarked] = useState<string | null>(null);
  const { problem, go } = useSend(onAdd);
  const others = useOpenReleases(release.projectId);
  const taken = new Map(
    (others.data ?? [])
      .filter((r) => r.key !== release.key)
      .flatMap((r) => r.tickets.map((key) => [key, r.version] as const)),
  );
  const { found, open } = findTickets(allTickets, release, taken, words);
  const free = found.filter((f) => !f.taken).map((f) => f.ticket.id);
  const at = marked && free.includes(marked) ? marked : null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (at) void go(at);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!free.length) return;
    const first = e.key === 'ArrowDown' ? 0 : free.length - 1;
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next = at ? free[(free.indexOf(at) + step + free.length) % free.length] : free[first];
    setMarked(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  const none = words.trim() ? noneWords(words.trim(), open) : ALL_TAKEN;
  return (
    <Dialog
      title={`Add a ticket to ${release.version}`}
      onClose={onClose}
      buttons={<Button onClick={onClose}>Cancel</Button>}
    >
      {release.state === 'handed_over' && (
        <p>
          The release goes back to Running. Do not merge pull request #{release.prNumber} before the new ticket is in.
        </p>
      )}
      <label className="rl-label">
        <span>Find a ticket</span>
        <input
          className="rl-field"
          ref={focusNow}
          autoComplete="off"
          placeholder="Name or number"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={at ? `${id}-${at}` : undefined}
          value={words}
          onChange={(e) => {
            setWords(e.target.value);
            setMarked(null);
          }}
          onKeyDown={onKeyDown}
        />
      </label>
      {others.isError && (
        <Note tone="bad">Couldn&apos;t load which tickets are taken. The board says it when you choose one.</Note>
      )}
      <div
        className="rl-found"
        id={`${id}-list`}
        role="listbox"
        aria-label="Tickets"
        key={found.length ? 'some' : 'none'}
      >
        {found.map(({ ticket, taken: version }) => (
          <button
            key={ticket.id}
            id={`${id}-${ticket.id}`}
            type="button"
            role="option"
            aria-selected={at === ticket.id}
            aria-disabled={version ? true : undefined}
            className={`rl-option${at === ticket.id ? ' rl-option-marked' : ''}`}
            onClick={version ? undefined : () => void go(ticket.id)}
          >
            <span className="rl-mono rl-muted">{ticket.id}</span>
            <span className="rl-grow">
              {ticket.title}
              {version && <span className="rl-option-cost">In release {version} already</span>}
            </span>
          </button>
        ))}
        {!found.length && <p className="rl-muted">{none}</p>}
      </div>
      {problem && <Note tone="bad">{problem}</Note>}
    </Dialog>
  );
}
