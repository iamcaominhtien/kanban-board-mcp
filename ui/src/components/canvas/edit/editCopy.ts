/**
 * The page a person edits: the frame is opened once more out of sight and runs its scripts as it always does, then it
 * is written down as it looks and shown in a frame that runs nothing.
 */
import { KEEP_DRAWINGS, freeze } from './freeze';
import { annotate, elementsWith } from './source';

export interface CopyRequest {
  /** Where the copy goes: it covers the frame's own page. */
  host: HTMLElement;
  source: string;
  /** Where the page is served, which its links are written from. */
  url: string;
  /** The design system's tags, as the server adds them. */
  tags: string;
  width: number;
  height: number;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The design system's tags in a page as served, or nothing when the canvas has none. */
export function servedTags(page: string): string {
  return (
    page.match(/<(?:link|style)\b[^>]*\bdata-kb-ds\b[^>]*>|<script\b[^>]*\bdata-kb-ds\b[^>]*><\/script>/gi) ?? []
  ).join('\n');
}

/** The page with those tags where the server puts them. */
export function withTags(page: string, tags: string): string {
  if (!tags || page.includes('data-kb-ds')) return page;
  const low = page.toLowerCase();
  const head = low.indexOf('</head>');
  const at = head >= 0 ? head : low.indexOf('<body');
  return at < 0 ? `${tags}\n${page}` : `${page.slice(0, at)}${tags}\n${page.slice(at)}`;
}

/** Wait until nothing was added or changed for a moment; a page that never rests is taken as it is. */
function quiet(doc: Document, still: number, most: number): Promise<void> {
  return new Promise((done) => {
    const Observer = (doc.defaultView as unknown as typeof globalThis).MutationObserver;
    let timer = setTimeout(end, still);
    const last = setTimeout(end, most);
    const seen = new Observer((changes) => {
      // A style or class changed over and over is an animation, not a page still being made
      if (changes.every((c) => c.type === 'attributes')) return;
      clearTimeout(timer);
      timer = setTimeout(end, still);
    });
    function end() {
      clearTimeout(timer);
      clearTimeout(last);
      seen.disconnect();
      done();
    }
    seen.observe(doc, { childList: true, characterData: true, subtree: true });
  });
}

function frameElement(width: number, height: number): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  frame.tabIndex = -1;
  frame.style.cssText = `position:absolute;inset:0;width:${width}px;height:${height}px;border:0;background:#fff;pointer-events:none`;
  return frame;
}

/** Run the page out of sight and return it once it has drawn itself. */
async function run(req: CopyRequest): Promise<HTMLIFrameElement> {
  const frame = frameElement(req.width, req.height);
  // Not `display: none`: a page measures itself. Out of sight under the frame's own picture.
  frame.style.opacity = '0';
  frame.setAttribute('aria-hidden', 'true');
  req.host.appendChild(frame);
  const win = frame.contentWindow as Window & typeof globalThis;
  const doc = frame.contentDocument!;
  const loaded = new Promise<void>((done) => frame.addEventListener('load', () => done(), { once: true }));
  doc.open();
  try {
    win.history.replaceState(null, '', req.url);
  } catch {
    // the links below still work through <base>
  }
  win.eval(KEEP_DRAWINGS);
  // The page may ask for the keyboard, open a window or leave; the person is not in it
  win.eval(
    'window.open = () => null; window.alert = window.print = () => {}; window.confirm = () => false; window.prompt = () => null;',
  );
  const page = withTags(annotate(req.source), req.tags);
  doc.write(page);
  doc.close();
  await Promise.race([loaded, wait(5000)]);
  await Promise.race([doc.fonts?.ready ?? Promise.resolve(), wait(1500)]);
  await quiet(frame.contentDocument!, 150, 1800);
  return frame;
}

/** Write down how far each part is scrolled, so that the copy opens at the same place. */
function markScroll(doc: Document): () => void {
  const marked: Element[] = [];
  for (const el of [doc.scrollingElement, ...Array.from(doc.body?.querySelectorAll('*') ?? [])]) {
    if (!el || (!el.scrollTop && !el.scrollLeft)) continue;
    el.setAttribute('data-kb-scroll', `${el.scrollLeft},${el.scrollTop}`);
    marked.push(el);
  }
  return () => marked.forEach((el) => el.removeAttribute('data-kb-scroll'));
}

/** Scroll the parts of a copy to where they were in the page it was made from. */
export function applyScroll(doc: Document): void {
  doc.querySelectorAll('[data-kb-scroll]').forEach((el) => {
    const [x, y] = el.getAttribute('data-kb-scroll')!.split(',').map(Number);
    el.scrollLeft = x;
    el.scrollTop = y;
    el.removeAttribute('data-kb-scroll');
  });
}

/** Show a written-down page in a frame that runs nothing. */
async function show(req: CopyRequest, html: string, base: string): Promise<HTMLIFrameElement> {
  const frame = frameElement(req.width, req.height);
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.dataset.copy = '';
  frame.dataset.testid = 'board-edit-copy';
  frame.title = 'The frame you are editing';
  frame.style.visibility = 'hidden';
  const tag = `<base href="${base.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" data-kb-still>`;
  const loaded = new Promise<void>((done) => frame.addEventListener('load', () => done(), { once: true }));
  frame.srcdoc = html.replace(/<head\b[^>]*>/i, (m) => m + tag);
  req.host.appendChild(frame);
  await Promise.race([loaded, wait(8000)]);
  const doc = frame.contentDocument!;
  await Promise.race([doc.fonts?.ready ?? Promise.resolve(), wait(1500)]);
  applyScroll(doc);
  return frame;
}

/**
 * Make the edit copy. The caller removes an older one; the new one is on the page but hidden until then.
 * @throws When the page could not be opened.
 */
export async function makeCopy(req: CopyRequest): Promise<HTMLIFrameElement> {
  const focused = document.activeElement as HTMLElement | null;
  const live = await run(req);
  try {
    const doc = live.contentDocument!;
    if (!doc.body) throw new Error('the page has no body');
    // A page that asked for the keyboard gives it back
    if (document.activeElement === live) focused?.focus({ preventScroll: true });
    const unmark = markScroll(doc);
    const html = freeze(doc, { mode: 'edit' });
    unmark();
    return await show(req, html, doc.baseURI);
  } finally {
    live.remove();
  }
}

/**
 * The frame as it is drawn now, to be kept: no scripts, drawings as pictures. Made from the edit copy.
 * @param marks - Parts to find again in the text that is returned.
 * @returns The page and, for each mark, the number of its element there.
 */
export function drawnPage(doc: Document, marks: (Element | null)[]): { text: string; places: (number | null)[] } {
  const name = `data-kb-mark-${Math.random().toString(36).slice(2, 10)}`;
  // One part can be asked for twice (the box dropped into and the thing beside)
  const named = [...new Set(marks.filter((m): m is Element => !!m))];
  named.forEach((el, i) => el.setAttribute(name, String(i)));
  let made: string;
  try {
    made = freeze(doc, { mode: 'convert' });
  } finally {
    named.forEach((el) => el.removeAttribute(name));
  }
  const found = elementsWith(made, name);
  const text = made.replace(new RegExp(` ${name}="\\d+"`, 'g'), '');
  return { text, places: marks.map((m) => (m ? (found.get(String(named.indexOf(m))) ?? null) : null)) };
}
