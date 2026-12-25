/** Alt text with nothing in it that could move where the picture's address is read from. */
const PLAIN = String.raw`\[([^[\]\x60\\<]*)\]`;
/** A picture of this app: an upload, or a drawing or board by its id. */
const OURS = new RegExp(String.raw`^!${PLAIN}\(\s*<?(\/uploads\/|sketch:|diagram:|canvas:)`);
/** `![…]` with no address and no reference after it: not a picture unless the name is defined somewhere. */
const BARE = new RegExp(String.raw`^!${PLAIN}(?![([])`);

const label = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Model text made safe to keep: a picture from another host becomes a link to press, so that reading it later calls
 * nobody (its address can carry text out). The `!` of a `![` stays only where the text is plainly one of the app's own
 * pictures or plainly no picture at all (`vec![1, 2]`); anything else loses it, code too: what is code to one markdown
 * reader can be a picture to another.
 * @param markdown - What the model wrote.
 * @returns The same Markdown, with such pictures as links.
 */
export function linkOutsidePictures(markdown: string): string {
  const defined = new Set([...markdown.matchAll(/\[([^\]]+)\]:/g)].map((m) => label(m[1])));
  return markdown
    .replace(/!(?=\[)/g, (bang: string, at: number) => {
      const from = markdown.slice(at);
      if (OURS.test(from)) return bang;
      const bare = BARE.exec(from);
      return bare && !defined.has(label(bare[1])) ? bang : '';
    })
    .replace(/<(?=img\b)/gi, '&lt;');
}
