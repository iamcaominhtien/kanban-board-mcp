/**
 * Makes the live page of a frame behave in Present: a linked element goes to its frame, a web link opens in a new
 * tab, and the keys, the pointer and the wheel reach Present although the focus is inside the frame.
 * Nothing done here is written to the frame's page.
 */
import { LINK, linkOf, linkedFrom, linkedIn } from '../links';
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

/** Where typed characters and arrows belong to the field itself. */
const TYPES_IN =
  'textarea, select, [contenteditable]:not([contenteditable="false"]), ' +
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"])';
/** What Space and Enter already press. */
const PRESSES = 'a[href], button, summary, label, input, [role="button"]';
const FOCUSES = 'a[href], button, input, select, textarea, [tabindex]';

const wired = new WeakSet<Document>();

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
  // Tab reaches every linked element, also one that is only a box or words
  const reachable = () => {
    for (const el of linkedIn(doc)) if (!el.matches(FOCUSES)) el.setAttribute('tabindex', '0');
  };
  reachable();
  const Observer = doc.defaultView?.MutationObserver;
  if (Observer && doc.body) new Observer(reachable).observe(doc.body, { childList: true, subtree: true });

  const at = (e: Event) => {
    const t = e.target as Node | null;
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
      const address = el?.closest('a[href]')?.getAttribute('href') ?? '';
      if (WEB.test(address)) {
        e.preventDefault();
        window.open(address, '_blank', 'noopener,noreferrer');
      }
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
      if (e.key !== 'Escape' && el?.closest(TYPES_IN)) return;
      const linked = linkedFrom(el);
      if (e.key === 'Enter' && linked && linked === el && !el.matches(PRESSES)) {
        e.preventDefault();
        hooks().follow(linkOf(linked));
        return;
      }
      if ((e.key === ' ' || e.key === 'Enter') && el?.closest(PRESSES)) return;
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
