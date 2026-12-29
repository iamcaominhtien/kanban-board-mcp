/** What a widget offers to do with one ticket: the app opens it. */
import type { WidgetProps } from './types';

/** A click that opens `ticket` in the app; the app finds the ticket's own project. */
export const opener =
  ({ snapshot, ask }: Pick<WidgetProps, 'snapshot' | 'ask'>, ticket: string) =>
  () =>
    ask({ command: 'open-ticket', project: snapshot?.project?.id ?? '', ticket });
