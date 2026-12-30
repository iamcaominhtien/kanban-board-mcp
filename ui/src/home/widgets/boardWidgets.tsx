/** The widgets "Open board" and "New ticket": each asks the app, in the project Home shows. */
import { PLUS, WAVES_OPEN, WAVES_OPEN_SMALL } from './art';
import type { WidgetProps } from './types';
import { Art, Frame } from './Widget';

/** What a widget offers when the answer holds no project: nothing otherwise. */
const gone = (snapshot: WidgetProps['snapshot'], ask: WidgetProps['ask']) =>
  snapshot && !snapshot.project ? () => ask({ command: 'new-project' }) : undefined;

/** The widget that opens the board. */
export function OpenBoard({ snapshot, size, state, off, otherProject, ask, retry }: WidgetProps) {
  const wide = size === '2x1';
  const open = () => snapshot?.project && ask({ command: 'open-board', project: snapshot.project.id });
  return (
    <Frame
      id="open_board"
      name="Open board"
      tone="blue"
      {...{ size, state, off, retry }}
      onOpen={open}
      onAdd={gone(snapshot, ask)}
    >
      <Art size={size}>{wide ? WAVES_OPEN : WAVES_OPEN_SMALL}</Art>
      <span className={wide ? 'wg-b wg-b-one b-27 low' : 'wg-b b-20 low'}>Open board</span>
      {otherProject && <span className="wg-s wg-one">{otherProject}</span>}
    </Frame>
  );
}

/** "New ticket": the app's new-ticket window, in Home's project. */
export function NewTicket({ snapshot, size, state, off, otherProject, ask, retry }: WidgetProps) {
  const open = () => snapshot?.project && ask({ command: 'new-ticket', project: snapshot.project.id });
  return (
    <Frame
      id="new_ticket"
      name="New ticket"
      tone="cream"
      {...{ size, state, off, retry }}
      onOpen={open}
      onAdd={gone(snapshot, ask)}
    >
      <Art size={size}>{PLUS}</Art>
      <span className="wg-b b-17 low">New ticket</span>
      {otherProject && <span className="wg-s wg-one">{otherProject}</span>}
    </Frame>
  );
}
