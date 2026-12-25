/** Make a change in the page of the edit copy, so it shows at once without loading again. */
import type { Live, Renumbering } from './source';

/** The element of the edit copy that stands for element `id` of the page text. */
export function byId(doc: Document, id: number): HTMLElement {
  const el = doc.querySelector<HTMLElement>(`[data-kb-id="${id}"]`);
  if (!el) throw new Error(`the edit copy has no element ${id}`);
  return el;
}

/** Give every element of the edit copy the id it has in the page now. */
function renumber(doc: Document, ids: Renumbering): void {
  const now = new Map(ids);
  for (const el of Array.from(doc.querySelectorAll('[data-kb-id]'))) {
    const id = now.get(Number(el.getAttribute('data-kb-id')));
    if (id === undefined) el.removeAttribute('data-kb-id');
    else el.setAttribute('data-kb-id', String(id));
  }
}

/** How far each part inside is scrolled, to set it again: what is taken out and put back starts at the top. */
function scrolls(el: Element): () => void {
  const at = [el, ...Array.from(el.querySelectorAll('*'))]
    .filter((e) => e.scrollTop || e.scrollLeft)
    .map((e) => [e, e.scrollLeft, e.scrollTop] as const);
  return () =>
    at.forEach(([e, x, y]) => {
      e.scrollLeft = x;
      e.scrollTop = y;
    });
}

/**
 * Apply the live side of one change. Runs of text that now touch are joined, as reading the page again would, so that
 * "the second run" means the same on the screen and in the page.
 */
export function applyLive(doc: Document, changes: Live[]): void {
  for (const c of changes) {
    if (c.kind === 'attribute') {
      const el = byId(doc, c.id);
      if (c.value === null) el.removeAttribute(c.name);
      else el.setAttribute(c.name, c.value);
    } else if (c.kind === 'text') {
      const el = byId(doc, c.id);
      const texts = Array.from(el.childNodes).filter((n): n is Text => n.nodeType === 3);
      const text = texts[c.child ?? 0];
      if (text) text.data = c.text;
      else el.appendChild(doc.createTextNode(c.text));
      el.normalize();
    } else if (c.kind === 'block') {
      let el = doc.querySelector(`style[${c.name}]`);
      if (c.ids) renumber(doc, c.ids);
      if (c.css === null) el?.remove();
      else {
        if (!el) {
          el = doc.createElement('style');
          el.setAttribute(c.name, '');
          doc.head.appendChild(el);
        }
        el.textContent = c.css;
      }
    } else if (c.kind === 'order') {
      const now = c.order.map((id) => byId(doc, id));
      const held = c.slots.map((id) => {
        const mark = doc.createComment('');
        const el = byId(doc, id);
        const scrolled = scrolls(el);
        el.replaceWith(mark);
        return { mark, scrolled };
      });
      held.forEach(({ mark }, i) => mark.replaceWith(now[i]));
      held.forEach(({ scrolled }) => scrolled());
      renumber(doc, c.ids);
    } else if (c.kind === 'wrap') {
      const el = byId(doc, c.id);
      renumber(doc, c.ids);
      const range = doc.createRange();
      range.selectNode(el);
      const wrapper = range.createContextualFragment(c.html).firstElementChild!;
      el.replaceWith(wrapper);
      wrapper.appendChild(el);
    } else if (c.kind === 'unwrap') {
      const el = byId(doc, c.id);
      const parent = el.parentElement;
      const scrolled = Array.from(el.children, scrolls);
      el.replaceWith(...Array.from(el.childNodes));
      scrolled.forEach((f) => f());
      parent?.normalize();
      renumber(doc, c.ids);
    } else if (c.kind === 'remove') {
      const el = byId(doc, c.id);
      const parent = el.parentElement;
      el.remove();
      parent?.normalize();
      renumber(doc, c.ids);
    } else if (c.kind === 'beside') {
      const by = byId(doc, c.by);
      renumber(doc, c.ids);
      const range = doc.createRange();
      range.selectNodeContents(by.parentElement!);
      by[c.after ? 'after' : 'before'](range.createContextualFragment(c.html));
      by.parentElement!.normalize();
    } else {
      const parent = byId(doc, c.parent);
      const before = c.before === null ? null : byId(doc, c.before);
      if (c.kind === 'move') {
        const el = byId(doc, c.id);
        const from = el.parentElement;
        const scrolled = scrolls(el);
        parent.insertBefore(el, before);
        scrolled();
        from?.normalize();
        renumber(doc, c.ids);
      } else {
        // What is new comes with its ids, so the others are numbered first
        renumber(doc, c.ids);
        const range = doc.createRange();
        range.selectNodeContents(parent);
        parent.insertBefore(range.createContextualFragment(c.html), before);
      }
      parent.normalize();
    }
  }
}

/** What one change is about to touch, so that it can be put back. */
function remember(doc: Document, c: Live): () => void {
  const back: (() => void)[] = [];
  const kidsOf = (parent: Node | null | undefined) => {
    if (!parent) return;
    const kids = Array.from(parent.childNodes, (node) => ({
      node,
      words: node.nodeType === 3 ? node.nodeValue : null,
    }));
    const scrolled = c.kind === 'move' || c.kind === 'order' ? scrolls(parent as Element) : () => undefined;
    back.push(() => {
      const keep = new Set<Node>(kids.map((k) => k.node));
      for (const n of Array.from(parent.childNodes)) if (!keep.has(n)) n.parentNode!.removeChild(n);
      // From the end, and only what is out of place: a part taken out and put in again loses its scroll
      let next: Node | null = null;
      for (const { node, words } of kids.reverse()) {
        if (node.parentNode !== parent || node.nextSibling !== next) parent.insertBefore(node, next);
        if (words !== null && node.nodeValue !== words) node.nodeValue = words;
        next = node;
      }
      scrolled();
    });
  };
  if (c.kind === 'attribute') {
    const el = byId(doc, c.id);
    const was = el.getAttribute(c.name);
    return () => (was === null ? el.removeAttribute(c.name) : el.setAttribute(c.name, was));
  }
  if ('ids' in c && c.ids) {
    const ids = Array.from(doc.querySelectorAll('[data-kb-id]'), (el) => [el, el.getAttribute('data-kb-id')!] as const);
    back.push(() => {
      doc.querySelectorAll('[data-kb-id]').forEach((el) => el.removeAttribute('data-kb-id'));
      ids.forEach(([el, id]) => el.setAttribute('data-kb-id', id));
    });
  }
  if (c.kind === 'block') {
    const css = doc.querySelector(`style[${c.name}]`)?.textContent ?? null;
    back.push(() => applyLive(doc, [{ ...c, css, ids: null }]));
  } else if (c.kind === 'text') kidsOf(byId(doc, c.id));
  else if (c.kind === 'insert') kidsOf(byId(doc, c.parent));
  else if (c.kind === 'beside') kidsOf(byId(doc, c.by).parentNode);
  else if (c.kind === 'order') kidsOf(byId(doc, c.slots[0]).parentNode);
  else {
    kidsOf(byId(doc, c.id).parentNode);
    if (c.kind === 'wrap' || c.kind === 'unwrap') kidsOf(byId(doc, c.id));
    if (c.kind === 'move') kidsOf(byId(doc, c.parent));
  }
  return () => back.forEach((f) => f());
}

/** Apply a change and return what takes it back, on the same elements: what is selected stays the same thing. */
export function applyTracked(doc: Document, changes: Live[]): () => void {
  const back: (() => void)[] = [];
  for (const c of changes) {
    back.unshift(remember(doc, c));
    applyLive(doc, [c]);
  }
  return () => back.forEach((f) => f());
}
