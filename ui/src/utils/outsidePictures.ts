/**
 * A whole picture of this app: plain words, then an upload, a drawing or a board by its id, written out to the closing
 * bracket (so that no reference elsewhere can take the address's place).
 */
const OURS = /^!\[[^[\]`\\<]*\]\((?:\/uploads\/|sketch:|diagram:|canvas:)[^\s()<>\\]*(?:\s+"[^"\\\n]*")?\)/;

/**
 * Model text made safe to keep: a picture from another host becomes a link to press, so that reading it later calls
 * nobody (its address can carry text out). Every `![` that is not one of the app's own pictures gets a space between
 * its two marks. Markdown draws a picture only where they touch, so this holds whatever the rest of the text says,
 * also for text joined to it later, and code such as `vec![1]` still means the same.
 * @param markdown - What the model wrote.
 * @returns The same Markdown, with such pictures as links.
 */
export function linkOutsidePictures(markdown: string): string {
  return markdown
    .replace(/!(?=\[)/g, (bang: string, at: number) => (OURS.test(markdown.slice(at)) ? bang : '! '))
    .replace(/<(?=(?:img|image|picture|source|video|audio|iframe)\b)/gi, '&lt;');
}
