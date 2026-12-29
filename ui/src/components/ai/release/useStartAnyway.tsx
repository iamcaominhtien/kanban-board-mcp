/** A run a person starts on a ticket that still waits for another one: the board asks first, then starts it. */
import { useCallback, useState, type ReactNode } from 'react';
import { releaseApi } from '../../../api/aiReleases';
import { extractError } from '../../../api/extractError';
import { getTicket } from '../../../api/tickets';
import type { Ticket } from '../../../types';
import type { TicketBlocker } from '../../../types/aiReleases';
import { useAiBoardState } from '../aiUi';
import { useReadOnly } from '../questions/useReadOnly';
import { NO_RIGHT } from './releaseLogic';
import { Button, Dialog } from './releaseParts';

const COULD_NOT = "Couldn't start it. Nothing was changed.";
const statusOf = (error: unknown) => (error as { response?: { status?: number } }).response?.status ?? 0;

/** Whether a blocker still holds up a ticket that is in no release at work. One that was deleted holds up nothing. */
async function isOpen(key: string): Promise<boolean> {
  try {
    const { status } = await getTicket(key);
    return status !== 'done' && status !== 'wont_do';
  } catch (error) {
    if (statusOf(error) === 404) return false;
    throw error;
  }
}

/** The ticket a run is for; `blockedBy` is read when it is not known here, the project is the one on the screen. */
export type Startable = Pick<Ticket, 'id'> & Partial<Pick<Ticket, 'blockedBy' | 'projectId'>>;

/** The first ticket this one waits for, null when it waits for none. */
export async function firstOpenBlocker(ticket: Startable): Promise<TicketBlocker | null> {
  const blockedBy = ticket.blockedBy ?? (await getTicket(ticket.id)).blockedBy;
  if (!blockedBy?.length) return null;
  const release = await releaseApi.ofTicket(ticket.id);
  // in a release a blocker is over when it has joined, whatever its status says
  if (release?.waitsFor) return release.waitsFor[0] ?? null;
  for (const key of blockedBy) {
    if (await isOpen(key)) return { key, here: false };
  }
  return null;
}

function StartAnywayWindow({
  ticketKey,
  blocker,
  onCancel,
  onStart,
}: Readonly<{ ticketKey: string; blocker: TicketBlocker; onCancel: () => void; onStart: () => void }>) {
  return (
    <Dialog
      title={`${ticketKey} waits for ${blocker.key}. Start anyway?`}
      onClose={onCancel}
      buttons={
        <>
          <Button focus onClick={onCancel}>
            Cancel
          </Button>
          <Button primary onClick={onStart}>
            Start anyway
          </Button>
        </>
      }
    >
      <p className="rl-muted">
        {blocker.here
          ? `${blocker.key} has not joined the release and is not Done yet.`
          : `${blocker.key} is not Done yet.`}
      </p>
    </Dialog>
  );
}

/** Why the start failed; `again` starts once more, when that can help. */
export interface StartProblem {
  text: string;
  again?: () => void;
}

/** What a button that starts a run needs. */
export interface StartAnyway {
  /** Asks when the ticket waits for another one, else starts at once. */
  start: () => Promise<void>;
  busy: boolean;
  problem: StartProblem | null;
  /** The question; it has to be on the page. */
  window: ReactNode;
  asking: boolean;
  /** Why this person cannot start anything here; empty: they can. */
  off: string;
}

/** `run` starts it; without a ticket nothing is asked. `onProblem` is told of a failure when the button has no room for `problem`. */
export function useStartAnyway(
  ticket: Startable | null,
  run: () => Promise<unknown>,
  onProblem?: (problem: StartProblem) => void,
): StartAnyway {
  const [blocker, setBlocker] = useState<TicketBlocker | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<StartProblem | null>(null);

  const { projectId } = useAiBoardState();
  const off = useReadOnly(ticket?.projectId || projectId) ? NO_RIGHT : '';
  const attempt = async (what: () => Promise<unknown>, again: () => void) => {
    setProblem(null);
    setBusy(true);
    try {
      await what();
    } catch (error) {
      const said = [400, 403, 404, 409, 422].includes(statusOf(error));
      const failed = said ? { text: extractError(error) } : { text: COULD_NOT, again };
      setProblem(failed);
      onProblem?.(failed);
    }
    setBusy(false);
  };
  const go = (): Promise<void> => attempt(run, () => void go());
  const refuse = () => {
    setProblem({ text: off });
    onProblem?.({ text: off });
    return Promise.resolve();
  };
  const ask = (): Promise<void> =>
    attempt(
      async () => {
        const found = ticket && (await firstOpenBlocker(ticket));
        if (found) setBlocker(found);
        else await run();
      },
      () => void ask(),
    );
  const start = off ? refuse : ask;
  const cancel = useCallback(() => setBlocker(null), []);
  const window = blocker && ticket && (
    <StartAnywayWindow
      ticketKey={ticket.id}
      blocker={blocker}
      onCancel={cancel}
      onStart={() => {
        cancel();
        void go();
      }}
    />
  );
  return { start, busy, problem, window, asking: !!blocker, off };
}
