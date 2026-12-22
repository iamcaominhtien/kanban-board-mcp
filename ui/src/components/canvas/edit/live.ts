/** Make a change in the page of the edit copy, so it shows at once without loading again. */
import type { Live } from './source';

/** The element of the edit copy that stands for element `id` of the page text. */
export function byId(doc: Document, id: number): HTMLElement {
  const el = doc.querySelector<HTMLElement>(`[data-kb-id="${id}"]`);
  if (!el) throw new Error(`the edit copy has no element ${id}`);
  return el;
}

const NEW = 'data-kb-new';

/** Number the elements again, in document order, after some were added, moved or removed. */
export function renumber(doc: Document): void {
  doc.querySelectorAll(`[data-kb-id], [${NEW}]`).forEach((el, i) => {
    el.setAttribute('data-kb-id', String(i));
    el.removeAttribute(NEW);
  });
}

/** Apply the live side of one change. */
export function applyLive(doc: Document, changes: Live[]): void {
  let structure = false;
  for (const c of changes) {
    if (c.kind === 'attribute') {
      const el = byId(doc, c.id);
      if (c.value === null) el.removeAttribute(c.name);
      else el.setAttribute(c.name, c.value);
    } else if (c.kind === 'text') {
      const el = byId(doc, c.id);
      if (c.child === null) {
        const text = Array.from(el.childNodes).find((n) => n.nodeType === 3);
        if (text) (text as Text).data = c.text;
        else el.appendChild(doc.createTextNode(c.text));
      } else {
        const texts = Array.from(el.childNodes).filter((n) => n.nodeType === 3);
        (texts[c.child] as Text).data = c.text;
      }
    } else if (c.kind === 'remove') {
      byId(doc, c.id).remove();
      structure = true;
    } else {
      const parent = byId(doc, c.parent);
      const before = c.before === null ? null : byId(doc, c.before);
      if (c.kind === 'move') parent.insertBefore(byId(doc, c.id), before);
      else {
        const range = doc.createRange();
        range.selectNodeContents(parent);
        const made = range.createContextualFragment(c.html);
        made.querySelectorAll('*').forEach((el) => el.setAttribute(NEW, ''));
        parent.insertBefore(made, before);
      }
      structure = true;
    }
  }
  if (structure) renumber(doc);
}
