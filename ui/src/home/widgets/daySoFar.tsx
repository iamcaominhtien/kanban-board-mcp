/** "Day so far": a line for each team, when it worked and when it waited for the person. */
import { timeline } from './moreArt';
import type { WidgetProps } from './types';
import { Art, Empty, Frame, Head } from './Widget';

/** The lines the widget has room for. */
const ROWS = 3;

/** Today's work and waiting, a line for each team. */
export function DaySoFar(props: WidgetProps) {
  const day = props.snapshot?.day;
  const rows = day?.rows ?? [];
  const project = props.snapshot?.project;
  const hidden = rows.slice(ROWS).map((r) => r.name);
  return (
    <Frame
      {...props}
      id="day_so_far"
      name="Day so far"
      tone="navy"
      what="today"
      title={hidden.length ? `Also: ${hidden.join(', ')}` : undefined}
      empty={!rows.length}
      onOpen={rows.length && project ? () => props.ask({ command: 'open-board', project: project.id }) : undefined}
      openLabel="Open Day so far"
    >
      {day && rows.length ? (
        <>
          <Art size="4x1">{timeline(day.from, rows.slice(0, ROWS), props.now)}</Art>
          <Head right={<span className="t-yellow">yellow: waited for you</span>}>Day so far</Head>
          <span className="sr">{rows.map((r) => r.name).join(', ')}</span>
        </>
      ) : (
        <Empty title="Day so far" words="Nothing happened today yet." />
      )}
    </Frame>
  );
}
