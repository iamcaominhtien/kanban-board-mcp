/**
 * A whole picture of this app: plain words, then an upload, a drawing or a board by its id, written out to the closing
 * bracket (so that no reference elsewhere can take the address's place).
 */
const OURS = /^!\[[^[\]`\\<]*\]\((?:(?:\/api)?\/uploads\/|sketch:|diagram:|canvas:)[^\s()<>\\]*(?:\s+"[^"\\\n]*")?\)/;

/**
 * A "!" (or its entity) that markdown draws as a picture, or would after an editor save: the save drops empty tags and
 * comments and moves emphasis marks, which brings it up against the link that follows.
 */
const MARK = /(?:!|&(?:#0*33|#x0*21|excl);)(?=(?:[*_~+]|==)*[[<])/gi;

/**
 * Model text made safe to keep: a picture from another host becomes a link to press, so that reading it later calls
 * nobody (its address can carry text out). Every such mark that does not start one of the app's own pictures gets a
 * space after it. Markdown draws a picture only where the two touch, so this holds whatever the rest of the text says,
 * also for text joined to it later, and code such as `vec![1]` still means the same. Model text has no use for the
 * idea page's own block marker, which can hold any picture, so it shows as written.
 * @param markdown - What the model wrote.
 * @returns The same Markdown, with such pictures as links.
 */
export function linkOutsidePictures(markdown: string): string {
  const text = markdown.split('\u0000').join('');
  return text
    .replace(MARK, (mark: string, at: number) => (OURS.test(text.slice(at)) ? mark : `${mark} `))
    .replace(/<(?=(?:img|image|picture|source|video|audio|iframe)\b|!--\s*\/?block\b)/gi, '&lt;');
}
