/**
 * Turn a selection into a design-system component (the shape `canvas_design_system` stores). Each run of text becomes
 * a named slot, so each copy can say something else; the rest is shared by all copies.
 */

export interface Component {
  tag: string;
  html: string;
  css: string;
}

export interface Selection {
  component: Component;
  /** The markup that stands for the selection, with this copy's own words. */
  instance: string;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Where a `<slot>` cannot stand: the words inside stay the same in every copy. */
const NO_SLOTS = new Set(['style', 'script', 'svg', 'option', 'textarea', 'title', 'template']);

/**
 * @param el - The selected element.
 * @param tag - A custom element name (`ds-…`).
 * @param css - The rules the selection needs, rewritten for inside the component: the page's own rules do not reach in.
 */
export function toComponent(el: Element, tag: string, css: string): Selection {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[data-kb-id]').forEach((n) => n.removeAttribute('data-kb-id'));
  copy.removeAttribute('data-kb-id');
  const words: string[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3 && child.textContent?.trim()) {
        const name = `t${words.length + 1}`;
        const slot = el.ownerDocument.createElement('slot');
        slot.name = name;
        slot.textContent = child.textContent;
        words.push(`<span slot="${name}">${escape(child.textContent)}</span>`);
        node.replaceChild(slot, child);
      } else if (child.nodeType === 1 && !NO_SLOTS.has((child as Element).localName)) walk(child);
    }
  };
  walk(copy);
  return { component: { tag, html: copy.outerHTML, css }, instance: `<${tag}>${words.join('')}</${tag}>` };
}
