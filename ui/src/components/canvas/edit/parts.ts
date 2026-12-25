/** What the panels beside the plane may ask of the open frame, and what they are told about it. */
import type { Decls, Side } from './arrange';
import type { Make } from './session';

/** One undo step that several changes go into, such as the letters typed in one field. */
export interface OneStep {
  tag?: number;
}

/** A value somebody set that the frame does not show. */
export interface Fight {
  els: HTMLElement[];
  decls: Decls;
  /** `lost`: the frame shows another value. `won`: "Use my value" helped. `never`: nothing set here can win. */
  state: 'lost' | 'won' | 'never';
  tag?: number;
}

export interface PartsApi {
  /** Select these parts; the first is the one the frame scrolls to. */
  select: (els: Element[], show?: boolean) => void;
  /** Outline a part thinly, as the pointer over it would. */
  point: (el: Element | null) => void;
  /** Outline parts that a change would reach. */
  mark: (els: Element[]) => void;
  /**
   * Set the look of some parts. The frame keeps running, also when it draws them itself.
   * Resolves `false` when somebody else has the frame, so nothing was tried.
   */
  look: (els: Element[], decls: Decls | ((el: HTMLElement) => Decls), step?: OneStep) => Promise<boolean>;
  /** Show a look without writing it down; `null` puts the parts back. */
  show: (els: Element[], decls: Record<string, string> | null) => void;
  /** Whether `write` would ask first, because the frame draws one of these itself. */
  asks: (els: Element[]) => boolean;
  /** Change what is written in some parts, after the question when the frame draws them itself. */
  write: (
    els: Element[],
    make: (els: HTMLElement[]) => Make,
    step?: OneStep,
    then?: (els: HTMLElement[]) => void,
  ) => void;
  rename: (el: Element, name: string) => void;
  place: (els: Element[], parent: Element, before: Element | null) => void;
  align: (side: Side) => void;
  gaps: (across: boolean) => void;
  group: () => void;
  ungroup: () => void;
  hide: (els: Element[], on: boolean) => void;
  lock: (els: Element[], on: boolean) => void;
  stack: (front: boolean) => void;
  copy: () => boolean;
  cut: () => void;
  paste: () => void;
  duplicate: () => void;
  erase: () => void;
  freely: (on: boolean) => void;
  picture: (el: Element) => void;
  /** Make the value win over the frame's own style. */
  force: () => void;
  undoTo: (tag: number) => void;
  /** Why something cannot be done with what is selected; nothing when it can. */
  why: (what: 'group' | 'ungroup' | 'gaps' | 'align' | 'stack' | 'paste') => string | undefined;
  menu: (at: { x: number; y: number }, el: Element) => void;
}

/** The open frame as it is now. A new one is told after every change. */
export interface PartsView {
  boardId: string;
  doc: Document;
  /** Everything selected; empty when nothing is. */
  sel: HTMLElement[];
  hover: Element | null;
  fight: Fight | null;
  /** Another number after every change of the page. */
  turn: number;
  api: PartsApi;
}
