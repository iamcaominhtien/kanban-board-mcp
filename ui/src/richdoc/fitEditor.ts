/**
 * What a page read from Markdown or from the server may hold that the editor's schema does not take.
 *
 * A picture inside a sentence (`text ![x](u) text`) is kept in its paragraph by the Markdown readers and the server, but
 * the editor has a picture as a block: with one in a paragraph, typing there fails and making it a heading drops the
 * picture. The editor therefore takes such a page with each picture on its own line. A quote with nothing in it (`> `)
 * cannot be saved, so it holds an empty line.
 */

import type { JSONContent } from '@tiptap/core';

/** The link around a picture, which a block cannot carry: it stays as a linked address under the picture. */
function linkOf(image: JSONContent): JSONContent[] {
  const link = image.marks?.find((m) => m.type === 'link');
  const href = link?.attrs?.href;
  return typeof href === 'string' && href ? [{ type: 'text', text: href, marks: [link!] }] : [];
}

/** The blocks a paragraph or heading with pictures in it becomes, in reading order. */
function split(node: JSONContent): JSONContent[] {
  const out: JSONContent[] = [];
  let run: JSONContent[] = [];
  let first = true;
  const flush = () => {
    if (!run.some((n) => n.type !== 'text' || n.text?.trim())) {
      run = [];
      return;
    }
    // the spaces that stood against the picture would open or close a line of their own
    const ends = [0, run.length - 1];
    run = run
      .map((n, i) => {
        if (n.type !== 'text' || !ends.includes(i)) return n;
        const text = (n.text ?? '').replace(i === 0 ? /^ +/ : /(?!)/, '');
        return { ...n, text: i === run.length - 1 ? text.replace(/ +$/, '') : text };
      })
      .filter((n) => n.type !== 'text' || n.text);
    // the first piece stays the block it was (a comment or link points at its id); what follows is plain text
    out.push(first ? { ...node, content: run } : { type: 'paragraph', attrs: { blockId: null }, content: run });
    first = false;
    run = [];
  };
  for (const child of node.content ?? []) {
    if (child.type !== 'image') {
      run.push(child);
      continue;
    }
    flush();
    out.push({ type: 'image', attrs: child.attrs });
    run.push(...linkOf(child));
  }
  flush();
  return out;
}

/**
 * Gives every empty quote the empty line it must hold.
 * @param doc - A TipTap JSON document; it is not changed.
 * @returns The same object when there is no empty quote.
 */
export function fillEmptyQuotes(doc: JSONContent): JSONContent {
  if (doc.type === 'blockquote' && !doc.content?.length)
    return { ...doc, content: [{ type: 'paragraph', attrs: { blockId: null } }] };
  if (!doc.content) return doc;
  const content = doc.content.map(fillEmptyQuotes);
  return content.every((child, i) => child === doc.content![i]) ? doc : { ...doc, content };
}

/**
 * Moves every picture that stands inside a paragraph or heading onto a line of its own, and fills empty quotes.
 * @param doc - A TipTap JSON document; it is not changed.
 * @returns The same object when the editor can take it as it is.
 */
export function fitEditor(doc: JSONContent): JSONContent {
  return liftImages(fillEmptyQuotes(doc));
}

function liftImages(doc: JSONContent): JSONContent {
  if (!doc.content) return doc;
  let changed = false;
  let content: JSONContent[] = [];
  for (const child of doc.content) {
    const textblock = child.type === 'paragraph' || child.type === 'heading';
    if (textblock && child.content?.some((n) => n.type === 'image')) {
      content.push(...split(child));
      changed = true;
      continue;
    }
    const next = liftImages(child);
    changed ||= next !== child;
    content.push(next);
  }
  if (!changed) return doc;
  // a list item starts with a line of text, also when the picture came first
  if ((doc.type === 'listItem' || doc.type === 'taskItem') && content[0]?.type !== 'paragraph')
    content = [{ type: 'paragraph', attrs: { blockId: null } }, ...content];
  return { ...doc, content };
}
