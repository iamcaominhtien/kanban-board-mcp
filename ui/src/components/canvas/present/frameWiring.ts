/**
 * Makes the live page of a frame behave in Present: a linked element goes to its frame, a web link opens in a new
 * tab, and the keys, the pointer and the wheel reach Present although the focus is inside the frame.
 * Nothing done here is written to the frame's page.
 */
import { LINK, closestAcross, linkOf, linkedFrom, linkedIn } from '../links';
import { WEB } from '../props/LinkSection';

export interface FrameHooks {
  follow: (to: string) => void;
  /** A key that was not meant for the frame. */
  key: (e: KeyboardEvent) => void;
  /** The pointer moved, or the frame was pressed. */
  active: () => void;
  zoom: (factor: number) => void;
  swipe: (dir: 1 | -1) => void;
}

/** Where typed characters and arrows belong to the field itself, a widget of the frame's own included. */
const TYPES_IN =
  'textarea, select, [contenteditable]:not([contenteditable="false"]), ' +
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]), ' +
  ['slider', 'spinbutton', 'textbox', 'searchbox', 'combobox', 'listbox', 'menu', 'menubar', 'grid', 'tree']
    .concat('tablist', 'radiogroup')
    .map((role) => `[role="${role}"]`)
    .join(', ');
/** What Space and Enter already press. */
const PRESSES =
  'a[href], button, summary, label, input, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], ' +
  '[role="menuitem"]';
const FOCUSES = 'a[href], button, input, select, textarea, [tabindex]';
/** What the browser itself clicks on Enter, or gives Enter to: a role alone does neither. */
const HAS_ENTER = 'a[href], button, summary, input, select, textarea, [contenteditable]:not([contenteditable="false"])';

const wired = new WeakSet<Document>();

/** Where an ordinary link of the frame goes, and in which window; `null` for one with no address. */
function addressOf(a: Element | null): { address: string; target: string } | null {
  if (!a) return null;
  const address = a.getAttribute('href') ?? a.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
  const target = a.getAttribute('target') ?? a.ownerDocument.querySelector('base[target]')?.getAttribute('target');
  return address === null ? null : { address: address.trim(), target: target ?? '' };
}

/**
 * Whether a link can be followed without leaving the frame: a place in its page, a script of its own, or another page
 * file kept in the frame's folder. Any other would draw the app, or nothing, in the frame or over Present.
 */
function stays(doc: Document, { address, target }: { address: string; target: string }): boolean {
  // an empty address loads the page again; another window gets the bare page, or takes the app's place
  if (!address || (target && target !== '_self')) return false;
  if (address.startsWith('#') || /^javascript:/i.test(address)) return true;
  try {
    const folder = new URL('.', doc.baseURI).href;
    const next = new URL(address, doc.baseURI);
    return next.href.startsWith(folder) && /\.html?$/i.test(next.pathname);
  } catch {
    return false;
  }
}

/** Wires one loaded page of a frame; a page that is already wired is left as it is. */
export function wireFrame(doc: Document, hooks: () => FrameHooks, accent: string): void {
  if (wired.has(doc) || !doc.documentElement) return;
  wired.add(doc);
  const style = doc.createElement('style');
  style.textContent =
    `[${LINK}]:not([${LINK}=""]){cursor:pointer!important}` +
    `[${LINK}]:not([${LINK}=""]):hover,[${LINK}]:not([${LINK}=""]):focus-visible` +
    `{outline:2px solid ${accent}!important;outline-offset:2px!important}`;
  (doc.head ?? doc.documentElement).appendChild(style);
  const styled = new WeakSet<ShadowRoot>();
  const Observer = doc.defaultView?.MutationObserver;
  let due = false;
  // once per drawing, however many elements a script adds
  const observer =
    Observer &&
    new Observer(() => {
      if (due) return;
      due = true;
      (doc.defaultView?.requestAnimationFrame ?? window.requestAnimationFrame).call(doc.defaultView ?? window, () => {
        due = false;
        reachable();
      });
    });
  const watch = (root: Node) => observer?.observe(root, { childList: true, subtree: true });
  // Tab reaches every linked element, also one that is only a box or words, and one inside a component
  const reachable = (root: Document | ShadowRoot = doc) => {
    for (const el of linkedIn(root)) if (!el.matches(FOCUSES)) el.setAttribute('tabindex', '0');
    for (const el of root.querySelectorAll('*')) {
      const inside = el.shadowRoot;
      if (!inside) continue;
      if (!styled.has(inside)) {
        styled.add(inside);
        inside.appendChild(style.cloneNode(true));
        watch(inside);
      }
      reachable(inside);
    }
  };
  reachable();
  if (doc.body) watch(doc.body);

  const at = (e: Event) => {
    // the first of the path: from inside a component the target says only the component
    const t = (e.composedPath()[0] ?? e.target) as Node | null;
    return (t && t.nodeType !== 1 ? t.parentElement : (t as Element | null)) ?? null;
  };
  doc.addEventListener(
    'click',
    (e) => {
      const el = at(e);
      const linked = linkedFrom(el);
      if (linked) {
        e.preventDefault();
        e.stopPropagation();
        hooks().follow(linkOf(linked));
        return;
      }
      const to = addressOf(closestAcross(el, 'a, area'));
      if (!to) return;
      if (WEB.test(to.address)) {
        e.preventDefault();
        window.open(to.address, '_blank', 'noopener,noreferrer');
      } else if (!stays(doc, to)) e.preventDefault();
    },
    true,
  );
  // a form of a mockup has nowhere to send to: sending it would leave the frame blank
  doc.addEventListener('submit', (e) => e.preventDefault(), true);
  doc.addEventListener(
    'keydown',
    (e) => {
      hooks().active();
      const el = at(e);
      const linked = linkedFrom(el);
      if (e.key === 'Enter' && linked && linked === el && !linked.matches(HAS_ENTER)) {
        e.preventDefault();
        // a key handler of the frame's own would click it, and follow it a second time
        e.stopPropagation();
        hooks().follow(linkOf(linked));
        return;
      }
      if (e.key !== 'Escape' && closestAcross(el, TYPES_IN)) return;
      if ((e.key === ' ' || e.key === 'Enter') && closestAcross(el, PRESSES)) return;
      hooks().key(e);
    },
    true,
  );
  doc.addEventListener('pointermove', () => hooks().active(), { passive: true });
  doc.addEventListener('pointerdown', () => hooks().active(), { passive: true });
  doc.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      hooks().zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    },
    { passive: false },
  );
  let from: { x: number; y: number } | null = null;
  doc.addEventListener('touchstart', (e) => (from = { x: e.touches[0].screenX, y: e.touches[0].screenY }), {
    passive: true,
  });
  doc.addEventListener(
    'touchend',
    (e) => {
      const dir = swipeOf(from, e.changedTouches[0]);
      from = null;
      if (dir) hooks().swipe(dir);
    },
    { passive: true },
  );
}

/** Which way a finger went: 1 to the next frame, -1 back, 0 for a tap or a scroll. */
export function swipeOf(from: { x: number; y: number } | null, to: { screenX: number; screenY: number }): 1 | -1 | 0 {
  if (!from) return 0;
  const dx = to.screenX - from.x;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(to.screenY - from.y) * 2) return 0;
  return dx < 0 ? 1 : -1;
}
