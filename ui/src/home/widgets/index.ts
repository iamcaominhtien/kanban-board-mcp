/** The widgets Home can draw: one line each. A widget gets the answer Home was drawn from and its size. */
import { NewTicket, OpenBoard } from './boardWidgets';
import { Apps, Overdue, Review, Tokens } from './countWidgets';
import { Checks, WaitingOn } from './listWidgets';
import { ReadyToClose } from './readyToClose';
import type { WidgetKind } from './types';
import { ClaudeUsage } from './usage';
import { YourTurn } from './yourTurn';

export const WIDGETS: readonly WidgetKind[] = [
  { id: 'your_turn', name: 'Your turn', group: 'you', sizes: ['2x2'], component: YourTurn },
  { id: 'checks', name: 'Checks', group: 'work', sizes: ['2x1'], component: Checks },
  { id: 'ready_to_close', name: 'Ready to close', group: 'you', sizes: ['2x1'], component: ReadyToClose },
  { id: 'waiting_on', name: 'Waiting on someone', group: 'you', sizes: ['2x1'], component: WaitingOn },
  { id: 'claude_usage', name: 'Claude usage', group: 'cost', sizes: ['2x1'], component: ClaudeUsage },
  { id: 'review', name: 'Review', group: 'you', sizes: ['1x1'], component: Review },
  { id: 'overdue', name: 'Overdue', group: 'work', sizes: ['1x1'], component: Overdue },
  { id: 'tokens', name: 'Tokens this week', group: 'cost', sizes: ['2x1'], component: Tokens },
  { id: 'apps', name: 'Apps', group: 'pc', sizes: ['1x1'], component: Apps },
  { id: 'open_board', name: 'Open board', group: 'board', sizes: ['2x1', '1x1'], component: OpenBoard },
  { id: 'new_ticket', name: 'New ticket', group: 'board', sizes: ['1x1'], component: NewTicket },
];

/** The widget with this id, `undefined` for one this version does not draw: its place stays free. */
export const widgetOf = (id: string): WidgetKind | undefined => WIDGETS.find((w) => w.id === id);
