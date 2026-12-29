/** "Board": the project's columns with the first three tickets of each. */
import { short } from './format';
import type { WidgetProps } from './types';
import { Empty, Frame } from './Widget';

/** The board at a glance. */
export function BoardGlance(props: WidgetProps) {
  const project = props.snapshot?.project;
  const all = props.snapshot?.columns ?? [];
  const some = all.some((c) => c.total > 0);
  return (
    <Frame
      {...props}
      id="board"
      name="Board"
      tone="cream"
      what="the board"
      empty={!some}
      onOpen={project ? () => props.ask({ command: 'open-board', project: project.id }) : undefined}
      openLabel="Open Board"
    >
      {some && project ? (
        <>
          <span className="wg-b wg-b-one b-19">{project.name}</span>
          <span className="wg-cols">
            {all.map((c) => (
              <span key={c.status} className="wg-col">
                <span className="wg-col-h">
                  <b>{c.name}</b>
                  <b>{short(c.total)}</b>
                </span>
                <i className={`wg-col-bar bar-${c.status}`} />
                {c.tickets.slice(0, 3).map((t) => (
                  <span key={t.key} className="wg-card" title={t.title}>
                    <b>{t.title}</b>
                  </span>
                ))}
              </span>
            ))}
          </span>
        </>
      ) : (
        <Empty title="Board" words="This project has no tickets." />
      )}
    </Frame>
  );
}
