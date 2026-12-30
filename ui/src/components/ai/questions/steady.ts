/**
 * Only what the person aimed at is sent. The page moves under a resting pointer (a question arrives, an answered card
 * leaves, a notice over a card goes), and the focus moves by itself; a click or a key that was already on its way then lands on
 * another choice. So a choice takes a click only after it has stood still for a moment, and a key only when the focus
 * has been on it for a moment.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

/** How long a choice must stand still, or have a focus it was given, before it can be sent: time to see it moved. */
export const STEADY_MS = 500;
const LOOK_MS = 100;
/** Less than this is no move: a click still lands where it was aimed. */
const MOVED_PX = 4;
/** What sends an answer when it is pressed. */
const SENDS = '[data-option], [data-sends]';

interface Place {
  x: number;
  /** On the screen. */
  y: number;
  /** In what scrolls: a person who scrolls moves the first, not this one. */
  inPage: number;
  since: number;
}

const places = new WeakMap<Element, Place>();
const focused = new WeakMap<Element, number>();
/** When a control came under a pointer that did not move: what lay over it has gone. */
const uncovered = new WeakMap<Element, number>();
let pointer = { x: Number.NaN, y: Number.NaN };
let lastPress = -Infinity;
const cards = new Set<HTMLElement>();
let timer: number | undefined;

function scrolled(from: HTMLElement): number {
  let sum = 0;
  for (let el = from.parentElement; el; el = el.parentElement) sum += el.scrollTop;
  return sum;
}

/** Notes where a control stands and since when; returns that note. */
function look(control: Element, scroll: number): Place {
  const box = control.getBoundingClientRect();
  const now = performance.now();
  const old = places.get(control);
  const x = box.left;
  const y = box.top;
  const inPage = y + scroll;
  const far = (a: number, b: number) => Math.abs(a - b) > MOVED_PX;
  const moved = !old || far(old.x, x) || (far(old.y, y) && far(old.inPage, inPage));
  // a slow drift adds up: a small step leaves the first place in the note
  if (!moved && !far(old.y, y) && !far(old.inPage, inPage)) return old;
  const place = { x, y, inPage, since: moved ? now : old.since };
  places.set(control, place);
  return place;
}

function lookAtAll() {
  if (document.hidden) return;
  for (const card of cards) {
    const scroll = scrolled(card);
    card.querySelectorAll(SENDS).forEach((control) => look(control, scroll));
  }
}

const follow = (e: PointerEvent) => {
  pointer = { x: e.clientX, y: e.clientY };
};

const press = (e: PointerEvent) => {
  lastPress = performance.now();
  follow(e);
};

const release = () => {
  lastPress = performance.now();
};

/**
 * A press gives a choice the focus with no ring; when nothing was sent (it did not count, or it ended elsewhere), a
 * space would send it unseen. So its card takes the focus at once. A finger gives it only after it has gone up.
 */
function comesByPress(e: FocusEvent) {
  const choice = e.target as Element;
  if (keys || !choice.matches(SENDS) || performance.now() - lastPress >= STEADY_MS) return;
  if (performance.now() - (focused.get(choice) ?? -Infinity) < STEADY_MS) return;
  window.setTimeout(() => {
    if (document.activeElement === choice) focusCard(cardOf(choice), { preventScroll: true });
  });
}

const cardOf = (choice: Element) => choice.closest<HTMLElement>('[data-question]');

function comesUnder(e: PointerEvent) {
  const control = (e.target as Element).closest?.(SENDS);
  const resting = Math.abs(e.clientX - pointer.x) <= MOVED_PX && Math.abs(e.clientY - pointer.y) <= MOVED_PX;
  // a finger or a pen rests nowhere: each tap arrives anew, and only one right after another can be meant for what was there
  const again = !['touch', 'pen'].includes(e.pointerType) || performance.now() - lastPress < STEADY_MS;
  // from one part of the control to another is no arrival
  if (control && resting && again && !control.contains(e.relatedTarget as Node | null)) {
    uncovered.set(control, performance.now());
  }
  follow(e);
}

function watch(card: HTMLElement): () => void {
  if (!cards.size) {
    document.addEventListener('pointerover', comesUnder, true);
    document.addEventListener('pointermove', follow, true);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('focusin', comesByPress, true);
  }
  cards.add(card);
  lookAtAll();
  timer ??= window.setInterval(lookAtAll, LOOK_MS);
  return () => {
    cards.delete(card);
    if (cards.size) return;
    window.clearInterval(timer);
    timer = undefined;
    document.removeEventListener('pointerover', comesUnder, true);
    document.removeEventListener('pointermove', follow, true);
    document.removeEventListener('pointerdown', press, true);
    document.removeEventListener('pointerup', release, true);
    document.removeEventListener('focusin', comesByPress, true);
  };
}

/** Moves the focus for the person: a key pressed in the same moment was meant for what had it before. */
export function giveFocus(control: HTMLElement | null | undefined, options?: FocusOptions): void {
  if (!control) return;
  focused.set(control, performance.now());
  control.focus(options);
}

/** Whether the person last pressed a key: then a ring shows where the focus is. After the mouse none does. */
let keys = false;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', () => (keys = true), true);
  document.addEventListener('pointerdown', () => (keys = false), true);
}

/** Gives a card itself the focus: a space pressed to scroll on answers nothing, and Tab goes to its first choice. */
export function focusCard(card: HTMLElement | null | undefined, options?: FocusOptions): void {
  if (card) card.tabIndex = -1;
  giveFocus(card, options);
}

/** Gives a choice (or a field) the focus; after the mouse its card, for nobody would see that a space sends it. */
export function focusChoice(choice: HTMLElement | null | undefined, options?: FocusOptions): void {
  const card = keys || !choice?.matches(SENDS) ? null : cardOf(choice);
  if (card) focusCard(card, options);
  else giveFocus(choice, options);
}

/** Whether a card may take the focus by itself: never from a field someone types in, nor from another place. */
export function mayTakeFocus(card: Element | null): boolean {
  const active = document.activeElement;
  // the frame around the card has it when the control that had it is gone
  if (!active || !card || active.contains(card)) return true;
  return card.contains(active) && !active.matches('input:not([readonly]), textarea');
}

/** Gives a control the focus when it appears, if the person is not busy elsewhere. */
export function useFocusOnShow(control: RefObject<HTMLElement | null>, wanted: boolean): void {
  const first = useRef(wanted);
  useLayoutEffect(() => {
    if (first.current && mayTakeFocus(control.current?.closest('article') ?? null)) giveFocus(control.current);
  }, [control]);
}

/** Handlers for the card: they stop a click or a key that was not aimed at the choice it landed on. */
export function useSteady(card: RefObject<HTMLElement | null>) {
  const pressed = useRef<{ control: Element; steady: boolean } | null>(null);
  useEffect(() => (card.current ? watch(card.current) : undefined), [card]);

  const controlOf = (e: { target: EventTarget }) => (e.target as Element).closest?.(SENDS) ?? null;
  const justGiven = (control: Element) => performance.now() - (focused.get(control) ?? -Infinity) < STEADY_MS;
  const steady = (control: Element) => {
    // what the reason window holds is not in the card
    if (!card.current?.contains(control)) return true;
    const since = Math.max(look(control, scrolled(card.current)).since, uncovered.get(control) ?? -Infinity);
    return performance.now() - since >= STEADY_MS;
  };
  return {
    onPointerDownCapture: (e: ReactPointerEvent) => {
      const control = controlOf(e);
      pressed.current = control && { control, steady: steady(control) };
    },
    onClickCapture: (e: MouseEvent) => {
      const control = controlOf(e);
      if (!control) return;
      const press = pressed.current;
      pressed.current = null;
      const byKey = e.detail === 0;
      let aimed: boolean;
      if (byKey) aimed = !justGiven(control);
      else aimed = press?.control === control ? press.steady : steady(control);
      if (aimed) return;
      e.preventDefault();
      e.stopPropagation();
      if (!byKey) focusCard(cardOf(control), { preventScroll: true });
    },
    onKeyDownCapture: (e: KeyboardEvent) => {
      const at = e.target as Element;
      if (e.key !== 'Enter' || at.matches('textarea')) return;
      // a key held down goes on pressing whatever gets the focus next; on a button the click below decides
      if (!e.repeat && !(at.matches('input') && justGiven(at))) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
