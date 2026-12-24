/** Addresses that would run a script when opened, taken out of a rich page before it is drawn. */

interface PageNode {
  type?: string;
  attrs?: Record<string, unknown> | null;
  marks?: { type: string; attrs?: Record<string, unknown> | null }[];
  content?: PageNode[];
}

/** The attributes that are always a link: no `data:` there. A `src` may be a picture, video or sound as `data:`. */
const LINKS = new Set(['href', 'url']);
const ADDRESSES = new Set(['href', 'url', 'src', 'poster']);

/** Whether the address runs a script; a browser ignores control characters and spaces in the scheme. */
function runsScript(address: string, isLink: boolean): boolean {
  // eslint-disable-next-line no-control-regex -- these are what the browser drops
  const start = address.slice(0, 200).replace(/[\u0000-\u0020]/g, '');
  return (
    /^(?:javascript|vbscript):/i.test(start) || (isLink ? /^data:/i : /^data:(?!image\/|video\/|audio\/)/i).test(start)
  );
}

function safeAttrs<T extends Record<string, unknown> | null | undefined>(attrs: T): T {
  if (!attrs) return attrs;
  const bad = Object.keys(attrs).filter(
    (k) => ADDRESSES.has(k) && typeof attrs[k] === 'string' && runsScript(attrs[k] as string, LINKS.has(k)),
  );
  return bad.length ? { ...attrs, ...Object.fromEntries(bad.map((k) => [k, ''])) } : attrs;
}

/** An address of a page can come from the API or an import, so the reader shows such a link as text only. */
export function withoutScriptLinks<T extends PageNode>(node: T): T {
  const attrs = safeAttrs(node.attrs);
  const marks = node.marks?.map((m) => {
    const safe = safeAttrs(m.attrs);
    return safe === m.attrs ? m : { ...m, attrs: safe };
  });
  const content = node.content?.map(withoutScriptLinks);
  const changed =
    attrs !== node.attrs ||
    marks?.some((m, i) => m !== node.marks?.[i]) ||
    content?.some((c, i) => c !== node.content?.[i]);
  // the same object when there is nothing to take out: the reader compares blocks by identity
  return changed ? { ...node, attrs, ...(marks ? { marks } : {}), ...(content ? { content } : {}) } : node;
}
