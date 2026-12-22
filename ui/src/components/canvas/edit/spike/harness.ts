/**
 * What run.mjs puts in the browser: the editing modules on `window.kb`, and a small editor over an overlay, to try
 * selecting, dragging, resizing and typing against a frame that runs nothing. Not part of the app.
 */
import { toComponent } from '../component';
import { freeze } from '../freeze';
import { detachStyle, dropIndex, overlayBox } from '../geometry';
import { moveKbEdits } from '../kbEdits';
import { applyLive, byId } from '../live';
import { clickable, kindOf, mustAsk, WHY, written } from '../rules';
import { annotate, History, move, setStyle, setText, type Change } from '../source';
import { followTyping } from '../textInput';

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

interface Options {
  frame: HTMLIFrameElement;
  /** Lies exactly over the frame as it is shown; takes every pointer event. */
  overlay: HTMLElement;
  zoom: number;
  source: string;
}

/** The editor prototype: custom handles, drawn in the page that holds the frame. */
function mount({ frame, overlay, zoom, source }: Options) {
  const doc = frame.contentDocument!;
  const history = new History(source);
  const times = { drag: [] as number[], commit: [] as number[] };
  let selected: HTMLElement | null = null;

  const div = (css: string) => {
    const el = document.createElement('div');
    el.style.cssText = css;
    overlay.appendChild(el);
    return el;
  };
  const box = div('position:absolute;box-sizing:border-box;border:1px solid #1d4ed8;pointer-events:none;display:none');
  box.id = 'box';
  const handles = HANDLES.map((name) => {
    const h = div('position:absolute;width:8px;height:8px;background:#fff;border:1px solid #1d4ed8;display:none');
    h.dataset.handle = name;
    h.style.cursor = `${name}-resize`;
    return h;
  });
  const input = document.createElement('input');
  input.id = 'typing';
  input.style.cssText = 'position:absolute;display:none;font:inherit';
  overlay.appendChild(input);

  function draw() {
    const show = selected ? 'block' : 'none';
    box.style.display = show;
    handles.forEach((h) => (h.style.display = show));
    if (!selected) return;
    const b = overlayBox({ x: 0, y: 0 }, selected.getBoundingClientRect(), zoom);
    Object.assign(box.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px` });
    for (const h of handles) {
      const n = h.dataset.handle!;
      const x = n.includes('w') ? b.x : n.includes('e') ? b.x + b.width : b.x + b.width / 2;
      const y = n.includes('n') ? b.y : n.includes('s') ? b.y + b.height : b.y + b.height / 2;
      h.style.left = `${x - 4}px`;
      h.style.top = `${y - 4}px`;
    }
  }

  const idOf = (el: Element) => Number(el.getAttribute('data-kb-id'));

  function select(el: HTMLElement | null) {
    selected = el;
    draw();
  }

  /** Write a change into the page text and show it. */
  function commit(make: (source: string) => Change) {
    const start = performance.now();
    const change = make(history.source);
    history.push(change);
    applyLive(doc, change.live);
    doc.body.getBoundingClientRect();
    draw();
    times.commit.push(performance.now() - start);
    return change;
  }

  const point = (e: PointerEvent | MouseEvent) => {
    const r = overlay.getBoundingClientRect();
    return { x: (e.clientX - r.x) / zoom, y: (e.clientY - r.y) / zoom };
  };

  /** A child of a flex or grid box that is still in the flow is reordered by dragging; anything else is shifted. */
  function reorders(el: HTMLElement) {
    const parent = el.parentElement!;
    const view = doc.defaultView!;
    return (
      /flex|grid/.test(view.getComputedStyle(parent).display) &&
      !/absolute|fixed/.test(view.getComputedStyle(el).position) &&
      parent.hasAttribute('data-kb-id') &&
      parent.children.length > 1
    );
  }

  overlay.addEventListener('pointerdown', (down) => {
    if (down.target === input) return;
    const handle = (down.target as HTMLElement).dataset.handle;
    const from = point(down);
    if (!handle) {
      const hit = doc.elementFromPoint(from.x, from.y)?.closest<HTMLElement>('[data-kb-id]');
      select(hit && hit !== doc.body && hit !== doc.documentElement ? hit : null);
    }
    const el = selected;
    if (!el) return;
    const was = el.getAttribute('style');
    const size = { width: el.offsetWidth, height: el.offsetHeight };
    let moved = false;
    let by = { x: 0, y: 0 };
    overlay.setPointerCapture(down.pointerId);
    const onMove = (e: PointerEvent) => {
      const start = performance.now();
      const to = point(e);
      by = { x: to.x - from.x, y: to.y - from.y };
      moved ||= Math.abs(by.x) + Math.abs(by.y) > 2;
      if (!moved) return;
      if (handle) {
        if (/[ew]/.test(handle)) el.style.width = `${size.width + (handle.includes('w') ? -by.x : by.x)}px`;
        if (/[ns]/.test(handle)) el.style.height = `${size.height + (handle.includes('n') ? -by.y : by.y)}px`;
      } else el.style.translate = `${by.x}px ${by.y}px`;
      draw();
      times.drag.push(performance.now() - start);
    };
    const onUp = (e: PointerEvent) => {
      overlay.removeEventListener('pointermove', onMove);
      overlay.removeEventListener('pointerup', onUp);
      if (!moved) return;
      const preview = { width: el.style.width, height: el.style.height };
      if (was === null) el.removeAttribute('style');
      else el.setAttribute('style', was);
      const id = idOf(el);
      if (handle) {
        for (const prop of ['width', 'height'] as const) {
          if (preview[prop] && el.style[prop] !== preview[prop]) commit((s) => setStyle(s, id, prop, preview[prop]));
        }
      } else if (reorders(el)) {
        const parent = el.parentElement!;
        const others = Array.from(parent.children).filter((c) => c !== el);
        const index = dropIndex(
          others.map((c) => c.getBoundingClientRect()),
          point(e),
        );
        commit((s) => move(s, id, idOf(parent), index));
        // Elements are numbered again after a move: find the one that moved
        select(parent.children[index] as HTMLElement);
      } else commit((s) => setStyle(s, id, 'translate', `${Math.round(by.x)}px ${Math.round(by.y)}px`));
    };
    overlay.addEventListener('pointermove', onMove);
    overlay.addEventListener('pointerup', onUp);
  });

  let stopTyping = () => {};
  overlay.addEventListener('dblclick', () => {
    const el = selected;
    if (!el || el.children.length) return;
    const b = overlayBox({ x: 0, y: 0 }, el.getBoundingClientRect(), zoom);
    Object.assign(input.style, { display: 'block', left: `${b.x}px`, top: `${b.y + b.height + 4}px` });
    input.value = el.textContent ?? '';
    input.focus();
    let text = input.value;
    stopTyping = followTyping(input, (t) => {
      text = t;
      el.textContent = t;
      draw();
    });
    const done = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Enter') return;
      stopTyping();
      input.removeEventListener('keydown', done);
      input.removeEventListener('blur', done);
      input.style.display = 'none';
      commit((s) => setText(s, idOf(el), text));
    };
    input.addEventListener('keydown', done);
    input.addEventListener('blur', done);
  });

  return {
    history,
    times,
    select,
    commit,
    selected: () => selected,
    /** Take the selection out of the flow without moving it. */
    detach() {
      const el = selected!;
      const style = detachStyle(el);
      for (const [prop, value] of Object.entries(style)) commit((s) => setStyle(s, idOf(el), prop, value));
    },
  };
}

const kb = {
  annotate,
  byId,
  clickable,
  freeze,
  kindOf,
  moveKbEdits,
  mount,
  mustAsk,
  setStyle,
  setText,
  toComponent,
  WHY,
  written,
};

declare global {
  interface Window {
    kb: typeof kb;
  }
}
window.kb = kb;
