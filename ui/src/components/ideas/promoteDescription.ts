/**
 * The ticket text Promote builds is the page's prose followed by the sections the server generates from the idea. These
 * helpers tell the two apart, so that the preview can draw them as the design does and an AI draft replaces only the
 * prose.
 */

const GENERATED =
  /^(?:### (?:Already confirmed|Attachments from the idea|Notes and comments from the idea)$|_From idea `)/m;
const ATTACHMENTS = '### Attachments from the idea';
/** A picture, drawing or link in Markdown; the group is its address. */
const PLACED = /!?\[[^\]\n]*\]\(([^)\s]+)[^)\n]*\)/g;

export interface DescriptionParts {
  prose: string;
  /** "Already confirmed", on its own so that the preview can tick it. */
  confirmed: string;
  /** The attachments, notes and comments. */
  rest: string;
  /** "From idea IDEA-4 · 4 people want this", without its Markdown marks. */
  from: string;
}

/** Where the generated sections start; the length of the text when it has none. */
function generatedAt(text: string): number {
  const at = text.search(GENERATED);
  return at < 0 ? text.length : at;
}

/** The description as the preview draws it, in the order it is drawn. */
export function splitDescription(text: string): DescriptionParts {
  const at = generatedAt(text);
  let tail = text.slice(at);
  let from = '';
  const footer = /(?:^|\n)_(From idea `[^\n]*)_\s*$/.exec(tail);
  if (footer) {
    from = footer[1].replace(/`/g, '');
    tail = tail.slice(0, footer.index);
  }
  let confirmed = '';
  if (tail.startsWith('### Already confirmed')) {
    const next = tail.slice(3).search(/^### /m);
    confirmed = next < 0 ? tail : tail.slice(0, next + 3);
    tail = tail.slice(confirmed.length);
  }
  return { prose: text.slice(0, at).trim(), confirmed: confirmed.trim(), rest: tail.trim(), from };
}

/**
 * The description with its prose replaced by `draft`. The generated sections stay as they are, and a picture, drawing or
 * link that only the old prose held moves to the attachments, so that nothing the idea placed is lost.
 */
export function replaceProse(text: string, draft: string): string {
  const at = generatedAt(text);
  let generated = text.slice(at).trim();
  const kept = new Map<string, string>();
  for (const [line, address] of text.slice(0, at).matchAll(PLACED)) {
    if (!draft.includes(`](${address}`) && !generated.includes(`](${address}`)) kept.set(address, `- ${line}`);
  }
  if (kept.size) {
    const lines = [...kept.values()].join('\n');
    const heading = generated.indexOf(ATTACHMENTS);
    if (heading >= 0) {
      const after = heading + ATTACHMENTS.length;
      generated = `${generated.slice(0, after)}\n\n${lines}\n${generated.slice(after).replace(/^\n+/, '')}`;
    } else {
      const before = generated.search(/^(?:### Notes and comments from the idea$|_From idea `)/m);
      const cut = before < 0 ? generated.length : before;
      generated = [generated.slice(0, cut).trim(), `${ATTACHMENTS}\n\n${lines}`, generated.slice(cut).trim()]
        .filter(Boolean)
        .join('\n\n');
    }
  }
  return [draft.trim(), generated].filter(Boolean).join('\n\n');
}
