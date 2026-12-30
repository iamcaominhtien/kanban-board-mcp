/** "Done today": how many tickets went to Done today. */
import { short } from './format';
import { STARS_DONE } from './moreArt';
import { Drawn } from '../paint/drawings';
import type { WidgetProps } from './types';
import { Art, Empty, Frame } from './Widget';

/** How many tickets went to Done today. */
export function DoneToday(props: WidgetProps) {
  const done = props.snapshot?.doneToday ?? 0;
  const project = props.snapshot?.project;
  const long = done >= 1000;
  return (
    <Frame
      {...props}
      id="done_today"
      name="Done today"
      tone="cypress"
      what="today"
      empty={!done}
      onOpen={
        done && project ? () => props.ask({ command: 'open-column', project: project.id, status: 'done' }) : undefined
      }
      openLabel="Open Done today"
    >
      {done ? (
        <>
          {!long && (
            <Art size="1x1">
              <Drawn
                own={STARS_DONE}
                paint={(d) => (
                  <>
                    {d.small(84, 38, 15)}
                    {d.small(114, 74, 14)}
                  </>
                )}
              />
            </Art>
          )}
          <span className={long ? 'wg-n n-42' : 'wg-n'}>{short(done)}</span>
          <span className="wg-b b-17 low">done today</span>
        </>
      ) : (
        <Empty title="Done today" words="Nothing done yet." />
      )}
    </Frame>
  );
}
