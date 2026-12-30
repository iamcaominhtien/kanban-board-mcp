/** The widgets Home can draw: one line each. A widget gets the answer Home was drawn from and its size. */
import { AtWork } from './atWork';
import { Away } from './away';
import { BoardAi } from './boardAi';
import { BoardGlance } from './boardGlance';
import { NewTicket, OpenBoard } from './boardWidgets';
import { ContextUsed } from './contextUsed';
import { DaySoFar } from './daySoFar';
import { DoneToday } from './doneToday';
import { JustNow } from './justNow';
import { NextUp } from './nextUp';
import { OneColumn } from './oneColumn';
import { People } from './people';
import { Release } from './release';
import { Ticket } from './ticket';
import { WaitingToStart } from './waitingToStart';
import { Apps, Overdue, Review, Tokens } from './countWidgets';
import { Checks, WaitingOn } from './listWidgets';
import { ReadyToClose } from './readyToClose';
import type { WidgetKind } from './types';
import { ClaudeUsage } from './usage';
import { YourTurn } from './yourTurn';

export const WIDGETS: readonly WidgetKind[] = [
  { id: 'your_turn', name: 'Your turn', group: 'you', sizes: ['2x2', '3x1', '1x1'], component: YourTurn },
  { id: 'next_up', name: 'Next up', group: 'now', sizes: ['2x1'], component: NextUp },
  { id: 'away', name: 'While you were away', group: 'now', sizes: ['2x1'], component: Away },
  { id: 'ticket', name: 'Ticket', group: 'work', sizes: ['2x1'], component: Ticket },
  { id: 'at_work', name: 'At work', group: 'work', sizes: ['2x1', '2x2'], component: AtWork },
  { id: 'checks', name: 'Checks', group: 'work', sizes: ['2x1'], component: Checks },
  { id: 'waiting_to_start', name: 'Waiting to start', group: 'work', sizes: ['2x1'], component: WaitingToStart },
  { id: 'just_now', name: 'Just now', group: 'now', sizes: ['2x1'], component: JustNow },
  { id: 'day_so_far', name: 'Day so far', group: 'now', sizes: ['4x1'], component: DaySoFar },
  { id: 'ready_to_close', name: 'Ready to close', group: 'you', sizes: ['2x1'], component: ReadyToClose },
  { id: 'waiting_on', name: 'Waiting on someone', group: 'you', sizes: ['2x1'], component: WaitingOn },
  { id: 'claude_usage', name: 'Claude usage', group: 'cost', sizes: ['2x1', '1x1'], component: ClaudeUsage },
  { id: 'review', name: 'Review', group: 'you', sizes: ['1x1', '2x1'], component: Review },
  { id: 'overdue', name: 'Overdue', group: 'work', sizes: ['1x1'], component: Overdue },
  { id: 'tokens', name: 'Tokens this week', group: 'cost', sizes: ['2x1'], component: Tokens },
  { id: 'context', name: 'Context used', group: 'cost', sizes: ['2x1'], component: ContextUsed },
  { id: 'board', name: 'Board', group: 'board', sizes: ['6x2'], component: BoardGlance },
  { id: 'one_column', name: 'One column', group: 'board', sizes: ['2x2'], component: OneColumn },
  { id: 'done_today', name: 'Done today', group: 'work', sizes: ['1x1'], component: DoneToday },
  { id: 'people', name: 'People', group: 'board', sizes: ['2x1'], component: People },
  { id: 'board_ai', name: 'Board AI', group: 'board', sizes: ['2x1'], component: BoardAi },
  { id: 'release', name: 'Release', group: 'work', sizes: ['6x1'], component: Release },
  { id: 'apps', name: 'Apps', group: 'pc', sizes: ['2x1', '1x1'], component: Apps },
  { id: 'open_board', name: 'Open board', group: 'board', sizes: ['2x1', '1x1'], component: OpenBoard },
  { id: 'new_ticket', name: 'New ticket', group: 'board', sizes: ['1x1'], component: NewTicket },
];

/** The widget with this id, `undefined` for one this version does not draw: its place stays free. */
export const widgetOf = (id: string): WidgetKind | undefined => WIDGETS.find((w) => w.id === id);
