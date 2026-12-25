/** A picture of this app: an upload, or a drawing or board by its id. Anything else is on another host. */
const OURS = /^\(\s*<?(\/uploads\/|sketch:|diagram:|canvas:)/;

/** Where the `]` closing the `[` at `open` is, or -1; a backslash takes the bracket after it for text. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === '[') depth += 1;
    else if (text[i] === ']' && --depth === 0) return i;
  }
  return -1;
}

/**
 * Model text made safe to keep: a picture from another host becomes a link to press, so that reading it later calls
 * nobody (its address can carry text out). Code is not looked for: what is code to one markdown reader can be a
 * picture to another, and a sample that loses its `!` loses little.
 * @param markdown - What the model wrote.
 * @returns The same Markdown, with such pictures as links.
 */
export function linkOutsidePictures(markdown: string): string {
  return markdown
    .replace(/!(?=\[)/g, (bang: string, at: number) => {
      const end = closing(markdown, at + 1);
      return end >= 0 && !OURS.test(markdown.slice(end + 1, end + 41)) ? '' : bang;
    })
    .replace(/<(?=img\b)/gi, '&lt;');
}
