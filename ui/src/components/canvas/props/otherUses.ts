/** Where the parts of a frame that is not open stand, found by drawing its page once out of sight. */
import { rulesIn, usersOf } from '../edit/cascade';
import { withTags } from '../edit/editCopy';
import type { Box } from '../edit/geometry';

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * The boxes of the parts that take one of `props` from a shared style, in the frame's own pixels.
 * The page is drawn without its scripts, as it is written.
 * @param url - Where the page is served, for its pictures.
 * @param tags - The shared styles as the server adds them.
 */
export async function usesIn(
  page: { source: string; url: string; tags: string; w: number; h: number },
  name: string,
  props: string[],
): Promise<Box[]> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:0;top:0;width:${page.w}px;height:${page.h}px;border:0;opacity:0;pointer-events:none;z-index:-1`;
  const loaded = new Promise<void>((done) => frame.addEventListener('load', () => done(), { once: true }));
  const base = document.createElement('base');
  base.href = page.url;
  // before anything that names a file of the page
  const at = /<head\b[^>]*>/i.exec(page.source) ?? /<!doctype[^>]*>/i.exec(page.source);
  const cut = at ? at.index + at[0].length : 0;
  frame.srcdoc = withTags(page.source.slice(0, cut) + base.outerHTML + page.source.slice(cut), page.tags);
  document.body.appendChild(frame);
  try {
    const inTime = await Promise.race([loaded.then(() => true), wait(4000)]);
    if (!inTime) throw new Error('the page took too long');
    const doc = frame.contentDocument;
    if (!doc?.body) return [];
    return usersOf(doc, name, props, rulesIn(doc))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && r.top < page.h && r.left < page.w)
      .map((r) => ({
        x: r.x,
        y: r.y,
        width: Math.min(r.width, page.w - r.x),
        height: Math.min(r.height, page.h - r.y),
      }));
  } finally {
    frame.remove();
  }
}
