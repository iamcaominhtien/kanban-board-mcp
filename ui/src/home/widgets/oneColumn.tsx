/** "One column": In progress or the column it was asked for, its first three tickets and who is on each. */
import type { Status } from '../types';
import { listed } from './cardsOf';
import { short } from './format';
import type { WidgetProps } from './types';
import { Empty, Frame, Head } from './Widget';

const NAMES: Record<string, string> = {
  todo: 'To do',
  'in-progress': 'In progress',
  review: 'Review',
  testing: 'Testing',
  done: 'Done',
};

/** The tickets of the column. */
export function OneColumn(props: WidgetProps) {
  const project = props.snapshot?.project;
  const status = (props.column ?? 'in-progress') as Status;
  const column = props.snapshot?.columns.find((c) => c.status === status);
  const cards = listed(props.snapshot, status).slice(0, 3);
  const some = Boolean(column?.total);
  return (
    <Frame
      {...props}
      id="one_column"
      name="One column"
      tone="cream"
      what="the column"
      empty={!some}
      onOpen={project ? () => props.ask({ command: 'open-column', project: project.id, status }) : undefined}
      openLabel="Open One column"
    >
      {column && some ? (
        <>
          <Head right={short(column.total)}>{column.name}</Head>
          <i className={`wg-col-bar bar-${status}`} />
          <span className="wg-list">
            {cards.map(({ card }) => (
              <span key={card.key} className="wg-card" title={card.title}>
                <b>{card.title}</b>
                {card.whoName && <span>{card.whoName}</span>}
              </span>
            ))}
          </span>
        </>
      ) : (
        <Empty title={column?.name ?? NAMES[status] ?? 'One column'} words="No ticket is in this column." />
      )}
    </Frame>
  );
}
