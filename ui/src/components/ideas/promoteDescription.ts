/**
 * The ticket text Promote builds is the page's prose followed by the sections the server generates from the idea. These
 * helpers tell the two apart, so that the preview can draw them as the design does and an AI draft replaces only the
 * prose.
 */

import { bracketed } from './brackets';

const GENERATED =
  /^(?:### (?:Already confirmed|Attachments from the idea|Notes and comments from the idea)$|_From idea `)/m;
const ATTACHMENTS = '### Attachments from the idea';
/** After the title of a picture, drawing or link in Markdown: the group is its address, which may hold brackets. */
const PLACED_ADDRESS = /\(((?:[^()\s]|\([^()\s]*\))+)(?:[ \t]+"[^"\n]*")?\)/y;
/** The second `]` of a link to a page of the Docs. */
const WIKI_END = /\]/y;
/** An address written as it is, outside a Markdown link. */
const BARE = /(?<![(<[\w/=])https?:\/\/[^\s<>\]]*[^\s<>\]).,;:!?]/g;

export interface DescriptionParts {
  prose: string;
  /** "Already confirmed", on its own so that the preview can tick it. */
  confirmed: string;
  /** The attachments, notes and comments. */
  rest: string;
  /** "From idea IDEA-4 · 4 people want this", without its Markdown marks. */
  from: string;
}

const NOTES = /(?:\n\n)?^### Notes and comments from the idea\n[\s\S]*?(?=\n\n(?:### |_From idea `)|(?![\s\S]))/m;

function notesOf(text: string): string {
  return (NOTES.exec(text)?.[0] ?? '').trim();
}

function beforeFooter(text: string, section: string): string {
  if (!section) return text;
  const footer = text.search(/\n\n_From idea `/);
  const at = footer < 0 ? text.length : footer;
  return `${text.slice(0, at)}\n\n${section}${text.slice(at)}`;
}

/**
 * An edited `text` with the new "Notes and comments from the idea" of the preview. The server writes that section for
 * the project the ticket goes to (a ticket's comment must not reach another).
 *
 * `before` and `fresh` are the generated descriptions of the last and of this preview. A section that still stands as
 * generated is swapped, and whatever was typed around it stays. One that was edited is left alone unless the ticket
 * `moved` to another project: then it is rebuilt, and `rebuilt` says so.
 */
export function withNotesOf(
  text: string,
  before: string,
  fresh: string,
  moved: boolean,
): { text: string; rebuilt: boolean } {
  const was = notesOf(before);
  const now = notesOf(fresh);
  const same = { text, rebuilt: false };
  if (was === now) return same;
  if (!was) return { text: beforeFooter(text, now), rebuilt: false };
  if (text.includes(was)) {
    const swapped = now ? text.replace(was, () => now) : text.replace(`\n\n${was}`, '').replace(was, '');
    return { text: swapped, rebuilt: false };
  }
  if (!moved) return same;
  return { text: beforeFooter(text.replace(NOTES, ''), now), rebuilt: true };
}

/** The text without the list of acceptance criteria an earlier draft put at its end. */
export function withoutCriteria(prose: string): string {
  return prose.replace(/(?:^|\n\n)### Acceptance criteria\n\n(?:- \[[ x]\] [^\n]*(?:\n|$))+$/, '').trim();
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

/** What a text refers to, by what tells two apart: each with the line that carries it. */
function references(text: string, prefixes: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const m of bracketed(text, { open: '[', lead: '!', tail: PLACED_ADDRESS, oneLine: true }))
    found.set(m.tail[1], text.slice(m.start, m.end));
  const wikis = bracketed(text, { open: '[[', tail: WIKI_END, oneLine: true })
    .filter((m) => m.words)
    .map((m) => text.slice(m.start, m.end));
  for (const word of wikis) if (!found.has(word)) found.set(word, word);
  const keys = prefixes.length ? new RegExp(String.raw`\b(?:${prefixes.join('|')})-\d+\b`, 'g') : null;
  for (const pattern of [BARE, ...(keys ? [keys] : [])]) {
    for (const [word] of text.matchAll(pattern)) if (!found.has(word)) found.set(word, word);
  }
  return found;
}

/**
 * The description with its prose replaced by `draft`. The generated sections stay as they are. A picture, drawing, link,
 * Docs page or ticket that only the old prose named moves to the attachments, so that nothing the idea placed is lost.
 * `prefixes` are the ticket prefixes of the board's projects.
 */
export function replaceProse(text: string, draft: string, prefixes: string[] = []): string {
  const at = generatedAt(text);
  let generated = text.slice(at).trim();
  const named = references(`${draft}\n${generated}`, prefixes);
  const lost = [...references(text.slice(0, at), prefixes)].filter(([what]) => !named.has(what));
  if (lost.length) {
    const lines = lost.map(([, line]) => `- ${line}`).join('\n');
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
