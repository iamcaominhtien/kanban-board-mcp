/** The Properties tab: what is selected in the open frame, the frame itself, or the one thing selected on the plane. */
import type { ReactNode } from 'react';
import type { CanvasArrow, CanvasBoard, CanvasLabel, CanvasNote } from '../../../api/canvases';
import type { OneStep, PartsView } from '../edit/parts';
import { ElementPanel, type PanelDeps } from './ElementPanel';
import { ArrowPanel, FramePanel, LabelPanel, NotePanel, type FrameActions } from './PlanePanel';

/** What the tab is about. */
export type Target =
  | { kind: 'board'; item: CanvasBoard }
  | { kind: 'note'; item: CanvasNote }
  | { kind: 'arrow'; item: CanvasArrow }
  | { kind: 'label'; item: CanvasLabel };

// a number for each element, so that another selection gets fields of its own
const numbers = new WeakMap<Element, number>();
let count = 0;
const numberOf = (el: Element) => {
  if (!numbers.has(el)) numbers.set(el, (count += 1));
  return numbers.get(el);
};

/** The Properties tab. `frame` acts on the frame the target is; `deps` are for the parts of the open frame. */
export function PropertiesTab({
  target,
  view,
  least,
  most,
  frame,
  picture,
  nameOf,
  onPatch,
  onDelete,
  ...deps
}: {
  target: Target;
  /** The open frame, when the target is that. */
  view: PartsView | null;
  least: { w: number; h: number };
  most: number;
  frame: FrameActions;
  picture?: ReactNode;
  nameOf: (id: string) => string;
  /** Change a note, an arrow or a label. */
  onPatch: (part: Record<string, unknown>, step?: OneStep) => void;
  onDelete: () => void;
} & Omit<PanelDeps, 'view'>) {
  if (target.kind === 'note') return <NotePanel note={target.item} onPatch={onPatch} onDelete={onDelete} />;
  if (target.kind === 'label') return <LabelPanel label={target.item} onPatch={onPatch} onDelete={onDelete} />;
  if (target.kind === 'arrow')
    return <ArrowPanel arrow={target.item} nameOf={nameOf} onPatch={onPatch} onDelete={onDelete} />;
  const body = view?.doc.body;
  if (view && body && view.sel.length && view.sel[0] !== body)
    return <ElementPanel key={view.sel.map(numberOf).join()} view={view} {...deps} />;
  return (
    <FramePanel key={target.item.id} board={target.item} least={least} most={most} actions={frame} picture={picture}>
      {view && body && <ElementPanel key={numberOf(body)} view={{ ...view, sel: [body] }} {...deps} />}
    </FramePanel>
  );
}
