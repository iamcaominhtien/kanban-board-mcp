/** Which canvases are open in the windows of this browser, so that work going on in one is not taken for work left behind. */

export interface OpenHere {
  /** Whether another window had the canvas open when this one opened it. `false` where the browser cannot tell. */
  elsewhere: Promise<boolean>;
  /** This window closed the canvas. A window that goes away does so by itself. */
  leave: () => void;
}

/** Say that this window has a canvas open. */
export function openHere(canvasId: string): OpenHere {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return { elsewhere: Promise.resolve(false), leave: () => undefined };
  const name = `kanban-canvas-open:${canvasId}`;
  let leave = () => undefined as void;
  const left = new Promise<void>((done) => (leave = done));
  const elsewhere = locks
    .query()
    .then((all) => !!all.held?.some((l) => l.name === name))
    .catch(() => false);
  void elsewhere.then(() => locks.request(name, { mode: 'shared' }, () => left)).catch(() => undefined);
  return { elsewhere, leave };
}
