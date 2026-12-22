/**
 * What run.mjs puts in the browser: the editing modules on `window.kb`, and a small editor over an overlay, to try
 * selecting, dragging, resizing and typing against a frame that runs nothing. Not part of the app.
 */
import { toComponent } from '../component';
import { freeze } from '../freeze';
import { detachStyle, dropIndex, overlayBox, screenOrder } from '../geometry';
import { moveKbEdits } from '../kbEdits';
import { applyLive, byId } from '../live';
import { clickable, kindOf, mustAsk, WHY, written } from '../rules';
import { annotate, History, insert, move, readPage, remove, setStyle, setText, together, type Change } from '../source';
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
  // As the editor will: the page is read when the frame is entered, not at the first change
  readPage(source);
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
  // More than one line: a single-line input would join the lines of what it is given
  const input = document.createElement('textarea');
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
      parent.children.length > 1 &&
      screenOrder(parent) !== null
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
    // A link or a bold word takes no shift and no size until it is a box of its own
    const inline = doc.defaultView!.getComputedStyle(el).display === 'inline' && !reorders(el);
    // A second drag starts from where the first one left the element
    const [tx = 0, ty = 0] = el.style.translate.split(' ').map((v) => parseFloat(v) || 0);
    // Pulling the left or top side moves it, so that the other side stays
    const shift = (b: { x: number; y: number }) => ({
      x: tx + (!handle || handle.includes('w') ? b.x : 0),
      y: ty + (!handle || handle.includes('n') ? b.y : 0),
    });
    const css = doc.defaultView!.getComputedStyle(el);
    // What `width` means for this element: with or without its padding and border
    const size = inline
      ? { width: el.offsetWidth, height: el.offsetHeight }
      : { width: parseFloat(css.width), height: parseFloat(css.height) };
    let moved = false;
    let by = { x: 0, y: 0 };
    overlay.setPointerCapture(down.pointerId);
    const onMove = (e: PointerEvent) => {
      const start = performance.now();
      const to = point(e);
      by = { x: to.x - from.x, y: to.y - from.y };
      moved ||= Math.abs(by.x) + Math.abs(by.y) > 2;
      if (!moved) return;
      if (inline) el.style.display = 'inline-block';
      if (handle) {
        if (/[ew]/.test(handle)) el.style.width = `${size.width + (handle.includes('w') ? -by.x : by.x)}px`;
        if (/[ns]/.test(handle)) el.style.height = `${size.height + (handle.includes('n') ? -by.y : by.y)}px`;
      }
      if (!handle || /[nw]/.test(handle)) {
        const to = shift(by);
        el.style.translate = `${to.x}px ${to.y}px`;
      }
      draw();
      times.drag.push(performance.now() - start);
    };
    const onUp = (e: PointerEvent) => {
      overlay.removeEventListener('pointermove', onMove);
      overlay.removeEventListener('pointerup', onUp);
      if (!moved) return;
      const preview = { width: el.style.width, height: el.style.height, translate: el.style.translate };
      if (was === null) el.removeAttribute('style');
      else el.setAttribute('style', was);
      const id = idOf(el);
      const to = shift(by);
      const translate = `${Math.round(to.x)}px ${Math.round(to.y)}px`;
      const box = inline ? [(s: string) => setStyle(s, id, 'display', 'inline-block')] : [];
      if (handle) {
        const sizes = (['width', 'height'] as const)
          .filter((prop) => preview[prop] && el.style[prop] !== preview[prop])
          .map((prop) => (s: string) => setStyle(s, id, prop, preview[prop]));
        if (/[nw]/.test(handle)) sizes.push((s) => setStyle(s, id, 'translate', translate));
        commit((s) => together(s, [...box, ...sizes]));
      } else if (reorders(el)) {
        const parent = el.parentElement!;
        // Only what is written in the page counts: a script may have put other things beside it
        const others = Array.from(parent.children).filter((c) => c !== el && c.hasAttribute('data-kb-id'));
        const shown = dropIndex(
          others.map((c) => c.getBoundingClientRect()),
          point(e),
        );
        const index = screenOrder(parent) === 'reversed' ? others.length - shown : shown;
        const change = commit((s) => move(s, id, idOf(parent), index));
        // Elements are numbered again after a move: find the one that moved
        const moved = change.live[0];
        if (moved.kind === 'move') select(byId(doc, new Map(moved.ids).get(id)!));
      } else commit((s) => together(s, [...box, (s) => setStyle(s, id, 'translate', translate)]));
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
    const original = input.value;
    let text = original;
    stopTyping = followTyping(input, (t) => {
      text = t;
      el.textContent = t;
      draw();
    });
    const done = (e: Event) => {
      const key = e instanceof KeyboardEvent ? e : null;
      // Enter finishes (Shift+Enter is a new line), Escape puts the words back; neither while a word is composing
      if (key && (key.isComposing || !(key.key === 'Escape' || (key.key === 'Enter' && !key.shiftKey)))) return;
      key?.preventDefault();
      stopTyping();
      input.removeEventListener('keydown', done);
      input.removeEventListener('blur', done);
      input.style.display = 'none';
      if (key?.key === 'Escape' || text === original) {
        el.textContent = original;
        draw();
      } else commit((s) => setText(s, idOf(el), text));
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
    /** Each kind of operation once on `el`, timed from the call to the screen being up to date. */
    timeOperations(el: HTMLElement) {
      const parent = () => Number(el.parentElement!.getAttribute('data-kb-id'));
      const spent: Record<string, number> = {};
      const time = (name: string, make: (s: string) => Change) => {
        commit(make);
        spent[name] = times.commit[times.commit.length - 1];
      };
      const container = el.parentElement!;
      time('setStyle', (s) => setStyle(s, idOf(el), 'color', 'red'));
      time('insert', (s) => insert(s, parent(), 0, '<div>new</div>'));
      const added = container.firstElementChild as HTMLElement;
      time('setText', (s) => setText(s, idOf(added), 'changed'));
      time('move', (s) => move(s, idOf(added), Number(container.getAttribute('data-kb-id')), 1));
      const moved = container.children[1] as HTMLElement;
      time('remove', (s) => remove(s, idOf(moved)));
      return spent;
    },
    /** Take the selection out of the flow without moving it. */
    detach() {
      const el = selected!;
      const style = detachStyle(el);
      const id = idOf(el);
      commit((s) =>
        together(
          s,
          Object.entries(style).map(
            ([prop, value]) =>
              (s: string) =>
                setStyle(s, id, prop, value),
          ),
        ),
      );
    },
  };
}

const kb = {
  History,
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
