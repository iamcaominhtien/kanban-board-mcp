/** "One column": In progress, its first three tickets and who is on each. */
import { listed } from './cardsOf';
import { short } from './format';
import type { WidgetProps } from './types';
import { Empty, Frame, Head } from './Widget';

/** The tickets of In progress. */
export function OneColumn(props: WidgetProps) {
  const project = props.snapshot?.project;
  const column = props.snapshot?.columns.find((c) => c.status === 'in-progress');
  const cards = listed(props.snapshot, 'in-progress').slice(0, 3);
  const some = Boolean(column?.total);
  return (
    <Frame
      {...props}
      id="one_column"
      name="One column"
      tone="cream"
      what="the column"
      empty={!some}
      onOpen={
        project ? () => props.ask({ command: 'open-column', project: project.id, status: 'in-progress' }) : undefined
      }
      openLabel="Open One column"
    >
      {column && some ? (
        <>
          <Head right={short(column.total)}>{column.name}</Head>
          <i className="wg-col-bar bar-in-progress" />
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
        <Empty title="In progress" words="No ticket is in this column." />
      )}
    </Frame>
  );
}
