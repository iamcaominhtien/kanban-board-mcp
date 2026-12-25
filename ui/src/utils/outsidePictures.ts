/** Code is left as written: `![x](url)` in a sample is text, not a picture. */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
/** A picture of this app: an upload, or a drawing or board by its id. Anything else is on another host. */
const OURS = /^\(\s*<?(\/uploads\/|sketch:|diagram:|canvas:)/;

/**
 * Model text made safe to keep: a picture from another host becomes a link to press, so that reading it later calls
 * nobody (its address can carry text out).
 * @param markdown - What the model wrote.
 * @returns The same Markdown, with such pictures as links.
 */
export function linkOutsidePictures(markdown: string): string {
  return markdown
    .split(CODE)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/!(?=\[(?:[^[\]]|\[[^\]]*\])*\](.{0,40}))/g, (bang: string, after: string) =>
              OURS.test(after) ? bang : '',
            )
            .replace(/<(?=img\b)/gi, '&lt;'),
    )
    .join('');
}
