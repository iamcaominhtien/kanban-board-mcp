/** What a widget of Home is given: the answer Home was drawn from and its size. A widget never reads by itself. */
import type { ComponentType } from 'react';
import type { HomeAction } from '../actions';
import type { WidgetSize } from '../layout';
import type { HomeSnapshot } from '../types';

export interface WidgetProps {
  /** `null` while nothing has been read. */
  snapshot: HomeSnapshot | null;
  size: WidgetSize;
  /** The ticket Ticket was asked to show; without one it picks. */
  ticket?: string;
  /** The status of the column One column was asked to show; In progress without one. */
  column?: string;
  state: 'loading' | 'failed' | 'ready';
  /** The minute it is now, in milliseconds: ages are counted from it. */
  now: number;
  /** When the person came back from the absence the answer tells about, in milliseconds. */
  backAt?: number;
  /** No connection: what acts is off. */
  off: boolean;
  /** A character is asking on Home: "Your turn" only counts, so that one question has one set of buttons. */
  called?: boolean;
  /** The questions put off with "Later". */
  later?: ReadonlySet<string>;
  /** The name of Home's project, when the app shows another one. */
  otherProject: string | null;
  ask: (action: HomeAction) => void;
  retry: () => void;
}

/** One line of the registry. */
export interface WidgetKind {
  id: string;
  name: string;
  group: 'now' | 'you' | 'work' | 'cost' | 'board' | 'pc';
  sizes: readonly WidgetSize[];
  component: ComponentType<WidgetProps>;
}
