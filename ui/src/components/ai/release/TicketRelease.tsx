import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys, useRelease, useReleaseOfTicket } from '../../../api/aiReleases';
import { extractError } from '../../../api/extractError';
import { useOnline } from '../../../hooks/useOnline';
import type { Ticket } from '../../../types';
import { andWords, type Chip } from './releaseLogic';
import { Button, Note, StateChip, TextLink } from './releaseParts';

const STATUS_CHIP: Record<string, Chip> = {
  backlog: { text: 'Backlog', tone: 'grey' },
  todo: { text: 'To do', tone: 'grey' },
  'in-progress': { text: 'In progress', tone: 'work' },
  review: { text: 'Review', tone: 'work' },
  testing: { text: 'Testing', tone: 'work' },
  done: { text: 'Done', tone: 'ok' },
  wont_do: { text: "Won't do", tone: 'grey' },
};

/** Whether the ticket joins an open release: its code goes nowhere by itself then. */
export function useJoinsRelease(ticketId: string): boolean {
  const { data } = useReleaseOfTicket(ticketId);
  return !!data && data.ticketState !== 'moved_out';
}

/** What the ticket's window does with the ticket's place in the release, for whoever may change the release. */
function PlaceAct({
  releaseKey,
  label,
  act,
}: Readonly<{ releaseKey: string; label: string; act: () => Promise<unknown> }>) {
  const qc = useQueryClient();
  const online = useOnline();
  const canChange = useRelease(releaseKey).data?.canChange;
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const press = async () => {
    setBusy(true);
    setRefused(null);
    try {
      await act();
      await qc.invalidateQueries({ queryKey: releaseKeys.all });
    } catch (err) {
      setRefused(extractError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {refused && <Note tone="bad">{refused}</Note>}
      {canChange && (
        <div className="rl-line">
          <Button small busy={busy} why={online ? null : 'Not connected'} onClick={() => void press()}>
            {label}
          </Button>
        </div>
      )}
    </>
  );
}

/** On a ticket of an open release: which one, and why there is no button Merge. */
export function TicketRelease({ ticket, onOpen }: Readonly<{ ticket: Ticket; onOpen: (key: string) => void }>) {
  const { data } = useReleaseOfTicket(ticket.id);
  if (!data) return null;
  // a moved-out ticket is tried once more from its own window
  if (data.ticketState === 'moved_out')
    return (
      <div className="rl rl-stack" data-testid="ticket-release">
        <div className="rl-line">
          <TextLink onClick={() => onOpen(data.key)}>Release {data.version}</TextLink>
        </div>
        <p>This ticket was moved out of release {data.version}. Its branch stays.</p>
        {ticket.status !== 'done' && ticket.status !== 'wont_do' && (
          <PlaceAct releaseKey={data.key} label="Try once more" act={() => releaseApi.add(data.key, ticket.id)} />
        )}
      </div>
    );
  const words =
    data.ticketState === 'in'
      ? `This ticket is in release ${data.version}. It is not merged by itself, so there is no button Merge here.`
      : `This ticket joins release ${data.version}. It is not merged by itself, so there is no button Merge here.`;
  return (
    <div className="rl rl-stack" data-testid="ticket-release">
      <div className="rl-line">
        <StateChip chip={STATUS_CHIP[ticket.status] ?? STATUS_CHIP.backlog} mark={ticket.status} />
        <TextLink onClick={() => onOpen(data.key)}>Release {data.version}</TextLink>
        {!!data.waitsFor?.length && (
          <span className="rl-muted">Waits for {andWords(data.waitsFor.map((b) => b.key))}</span>
        )}
      </div>
      <Note icon="branch">{words}</Note>
      {data.ticketState === 'waiting' && (
        <PlaceAct releaseKey={data.key} label="Move out" act={() => releaseApi.moveOut(data.key, ticket.id)} />
      )}
    </div>
  );
}
