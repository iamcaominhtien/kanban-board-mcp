/** The tickets of a release by their story, each with its state in words. */
import { useState } from 'react';
import type { Release } from '../../../types/aiReleases';
import { stateWords, stoneOf, type Group } from './pageLogic';
import { StoneMark } from './Road';

interface GroupsProps {
  release: Release;
  groups: Group[];
  me: string;
  now: number;
  onOpenTicket: (key: string) => void;
}

function Rows({ group, release, me, now, onOpenTicket }: Readonly<GroupsProps & { group: Group }>) {
  return (
    <ul className="rp-rows">
      {group.tickets.map((t) => (
        <li className="rp-page-row" key={t.key} data-row={t.key}>
          <StoneMark stone={stoneOf(t, release)} named />
          <span className="rp-key">{t.key}</span>
          <span className="rp-ticket">
            {t.deleted ? (
              <span data-row-title={t.key} tabIndex={-1}>
                {t.state === 'in' ? 'Deleted. Its code is in the release.' : 'Deleted'}
              </span>
            ) : (
              <button
                type="button"
                className="rp-title-link"
                data-row-title={t.key}
                onClick={() => onOpenTicket(t.key)}
              >
                {t.title}
              </button>
            )}
          </span>
          <span className="rp-page-state">{stateWords(t, release, me, now)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The groups; a finished one of a large release is opened by its head. */
export function TicketGroups(props: Readonly<GroupsProps>) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setOpened((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <>
      {props.groups.map((group) => {
        const open = !group.folds || opened.has(group.key);
        const head = (
          <>
            <span>{group.name}</span> <span>{open ? group.count : `${group.count}, shown when opened`}</span>
          </>
        );
        return (
          <section className="rp-group" key={group.key} aria-label={group.name}>
            {group.folds ? (
              <button type="button" className="rp-group-head" aria-expanded={open} onClick={() => toggle(group.key)}>
                {head}
              </button>
            ) : (
              <h3 className="rp-group-head">{head}</h3>
            )}
            {open && <Rows {...props} group={group} />}
          </section>
        );
      })}
    </>
  );
}
