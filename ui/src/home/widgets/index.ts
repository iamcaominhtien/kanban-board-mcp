/** The widgets Home can draw: one line each. A widget gets the answer Home was drawn from and its size. */
import { NewTicket, OpenBoard } from './boardWidgets';
import type { WidgetKind } from './types';

export const WIDGETS: readonly WidgetKind[] = [
  { id: 'open_board', name: 'Open board', group: 'board', sizes: ['2x1', '1x1'], component: OpenBoard },
  { id: 'new_ticket', name: 'New ticket', group: 'board', sizes: ['1x1'], component: NewTicket },
];

/** The widget with this id, `undefined` for one this version does not draw: its place stays free. */
export const widgetOf = (id: string): WidgetKind | undefined => WIDGETS.find((w) => w.id === id);
