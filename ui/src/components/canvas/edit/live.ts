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
    } else if (c.kind === 'wrap') {
      const el = byId(doc, c.id);
      renumber(doc, c.ids);
      const range = doc.createRange();
      range.selectNode(el);
      const wrapper = range.createContextualFragment(c.html).firstElementChild!;
      el.replaceWith(wrapper);
      wrapper.appendChild(el);
    } else if (c.kind === 'remove') {
      const el = byId(doc, c.id);
      const parent = el.parentElement;
      el.remove();
      parent?.normalize();
      renumber(doc, c.ids);
    } else {
      const parent = byId(doc, c.parent);
      const before = c.before === null ? null : byId(doc, c.before);
      if (c.kind === 'move') {
        const el = byId(doc, c.id);
        const from = el.parentElement;
        parent.insertBefore(el, before);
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
