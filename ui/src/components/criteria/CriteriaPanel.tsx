import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCriteriaState,
  getFindings,
  setFindingState,
  ticketKeys,
  useAddAcceptanceCriterion,
  useDeleteAcceptanceCriterion,
  useUpdateAcceptanceCriterion,
} from '../../api/tickets';
import { useOnline } from '../../hooks/useOnline';
import type { AcceptanceCriterion, Ticket } from '../../types/ticket';
import { AcceptanceCriteriaSection } from '../AcceptanceCriteriaSection';
import { FindingsSection } from './FindingsSection';
import { useTimed } from './useTimed';
import { clock, type KnownState } from './words';

const SKELETON_AFTER_MS = 400;

/** Marks the rows that look different from last time, unless this window changed them. */
function useChangedByOthers<T extends { id: string }>(rows: T[], own: (id: string) => boolean) {
  const changed = useTimed();
  const before = useRef(new Map<string, string>());
  const { mark } = changed;
  useEffect(() => {
    for (const row of rows) {
      const now = JSON.stringify(row);
      const was = before.current.get(row.id);
      before.current.set(row.id, now);
      if (was !== undefined && was !== now && !own(row.id)) mark(row.id);
    }
  }, [rows, own, mark]);
  return changed.ids;
}

/** The ids this window is changing: their new look is not somebody else's doing. */
function useOwn() {
  const [own] = useState(() => new Set<string>());
  const [isOwn] = useState(() => (id: string) => own.delete(id));
  async function send<T>(id: string, change: () => Promise<T>): Promise<T> {
    own.add(id);
    try {
      return await change();
    } catch (refused) {
      own.delete(id); // nothing changed: the next change to it is somebody else's
      throw refused;
    }
  }
  return { send, isOwn };
}

function useLateTrue(value: boolean) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!value) return undefined;
    const timer = window.setTimeout(() => setLate(true), SKELETON_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      setLate(false);
    };
  }, [value]);
  return late && value;
}

const NONE: AcceptanceCriterion[] = [];

/** The criteria of a ticket and the findings of its reviews, wired to the board. */
export function CriteriaPanel({ ticket, onOpenRun }: { ticket: Ticket; onOpenRun: (runId: string) => void }) {
  const client = useQueryClient();
  const add = useAddAcceptanceCriterion();
  const update = useUpdateAcceptanceCriterion();
  const remove = useDeleteAcceptanceCriterion();
  const online = useOnline();
  const [lastOnline, setLastOnline] = useState('');
  useEffect(() => {
    if (!online) setLastOnline(clock(new Date()));
  }, [online]);
  const offlineSince = online ? undefined : lastOnline;

  const criteria = ticket.acceptanceCriteria ?? NONE;
  const stamps = criteria.filter((c) => c.result).map((c) => `${c.id}@${c.result?.at}`);
  const states = useQuery({
    queryKey: [...ticketKeys.detail(ticket.id), 'criteria-state', stamps],
    queryFn: async () => ({ states: await getCriteriaState(ticket.id), stamps }),
    enabled: stamps.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });
  // an answer about an earlier result of a criterion says nothing about the one shown now
  const stateOf = (c: AcceptanceCriterion): KnownState => {
    if (states.isError) return 'unknown';
    if (!states.data?.stamps.includes(`${c.id}@${c.result?.at}`)) return undefined;
    return states.data.states[c.id];
  };

  const findingsKey = [...ticketKeys.detail(ticket.id), 'findings'];
  const findings = useQuery({ queryKey: findingsKey, queryFn: () => getFindings(ticket.id) });
  const loadingFindings = useLateTrue(findings.isPending);
  const own = useOwn();
  const changed = useChangedByOthers(criteria, own.isOwn);
  const ownFindings = useOwn();
  const findingRows = Array.isArray(findings.data) ? findings.data : undefined;
  const changedFindings = useChangedByOthers(findingRows ?? [], ownFindings.isOwn);
  const ticketId = ticket.id;

  return (
    <>
      <AcceptanceCriteriaSection
        key={ticketId}
        acceptanceCriteria={criteria}
        onAdd={(text, check) => add.mutateAsync({ ticketId, text, check: check || undefined })}
        onUpdate={(criterionId, change) =>
          own.send(criterionId, () => update.mutateAsync({ ticketId, criterionId, ...change }))
        }
        onToggle={(criterionId, done) =>
          own.send(criterionId, () => update.mutateAsync({ ticketId, criterionId, done }))
        }
        onDelete={(criterionId) => remove.mutateAsync({ ticketId, criterionId })}
        stateOf={stateOf}
        onOpenRun={onOpenRun}
        changed={changed}
        offlineSince={offlineSince}
        ai={{ projectId: ticket.projectId, ticketId }}
      />
      <FindingsSection
        key={`findings-${ticketId}`}
        findings={findingRows ?? []}
        loading={loadingFindings}
        loadFailed={findings.isError}
        onReload={() => findings.refetch()}
        changed={changedFindings}
        offlineSince={offlineSince}
        onSet={async (id, state) => {
          await ownFindings.send(id, () => setFindingState(ticketId, id, state));
          await client.invalidateQueries({ queryKey: findingsKey });
        }}
      />
    </>
  );
}
