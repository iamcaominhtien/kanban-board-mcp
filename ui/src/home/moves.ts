/**
 * How the board goes from what it showed to what it shows now (`design/detail/states.json`, `home.card.*`). Only
 * `transform` and `opacity` move. A copy of what left stays for the time it takes to fade; the page React drew is the
 * end state all along, so a change in the middle of a move simply starts from there.
 */
import { MANY_CHANGES, MOVE } from './motion';

/** Where one card stands. */
export interface Spot {
  el: HTMLElement;
  x: number;
  y: number;
  height: number;
  whole: boolean;
}

export type Spots = Map<string, Spot>;

interface Timing {
  readonly ms: number;
  readonly easing: string;
}

/** Marks what is only on the page while it leaves. */
const GHOST = 'data-ghost';
/** A card that arrives comes up this far. */
const RISE = 24;

function play(el: HTMLElement, frames: Keyframe[], timing: Timing, delay = 0, duration: number = timing.ms) {
  return el.animate?.(frames, { duration, delay, easing: timing.easing, fill: 'backwards' });
}

/** A copy of `el` as it was, over `root`, fading out: nothing reads it or clicks it. */
export function leave(root: HTMLElement, el: HTMLElement, timing: Timing) {
  const ghost = el.cloneNode(true) as HTMLElement;
  delete ghost.dataset.key;
  ghost.setAttribute(GHOST, '');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.setAttribute('inert', '');
  // a copy that fades away is no character at work
  ghost.querySelectorAll('.is-moving').forEach((el) => el.classList.remove('is-moving'));
  root.appendChild(ghost);
  const fade = play(ghost, [{ opacity: 1 }, { opacity: 0 }], timing);
  if (!fade) return ghost.remove();
  fade.onfinish = fade.oncancel = () => ghost.remove();
}

/** What another project, another period or the first answer brought fades in where it stands: nothing travels. */
export function fadeContent(root: HTMLElement): void {
  endMoves(root);
  root.querySelectorAll<HTMLElement>('.tk[data-key], .col-head span').forEach((el) => {
    play(el, [{ opacity: 0 }, { opacity: 1 }], MOVE.fadeIn);
  });
}

/** Ends every move that is still going. */
export function endMoves(root: HTMLElement): void {
  root.querySelectorAll(`[${GHOST}]`).forEach((ghost) => ghost.remove());
  root.getAnimations?.({ subtree: true }).forEach((a) => {
    if (!('animationName' in a)) a.cancel();
  });
}

/** The cards that arrived, left, changed column or changed size: what a person has to follow. */
export function changedKeys(before: Spots, after: Spots): string[] {
  const changed = [...after].filter(([key, now]) => {
    const old = before.get(key);
    return old?.x !== now.x || old.whole !== now.whole;
  });
  return [...changed.map(([key]) => key), ...[...before.keys()].filter((key) => !after.has(key))];
}

/** Whether any card stands somewhere else, or came or went. */
export function hasMoved(before: Spots, after: Spots): boolean {
  if (before.size !== after.size) return true;
  return [...after].some(([key, now]) => {
    const old = before.get(key);
    return old?.x !== now.x || old.y !== now.y || old.whole !== now.whole;
  });
}

/** Whether a card can go straight across at its height: nothing of the column it goes to stood there. */
function isFree(before: Spots, key: string, old: Spot, x: number): boolean {
  return [...before].every(
    ([other, s]) => other === key || s.x !== x || s.y >= old.y + old.height || s.y + s.height <= old.y,
  );
}

function arrive(el: HTMLElement, delay = 0) {
  const from = { opacity: 0, transform: `translateY(${RISE}px)` };
  play(el, [from, { opacity: 1, transform: 'none' }], MOVE.enter, delay);
}

function fadeIn(el: HTMLElement, delay: number) {
  play(el, [{ opacity: 0 }, { opacity: 1 }], MOVE.enter, delay);
}

/** Across at its height, then up or down to its place. */
function travel(old: Spot, now: Spot) {
  const dx = old.x - now.x;
  const dy = old.y - now.y;
  const total = MOVE.travel.ms + (dy ? MOVE.settle.ms : 0);
  const frames: Keyframe[] = [{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 8, easing: MOVE.travel.easing }];
  if (dy) frames.push({ transform: `translate(0px, ${dy}px)`, zIndex: 8, offset: MOVE.travel.ms / total });
  frames.push({ transform: 'none', zIndex: 8 });
  if (dy) frames[1].easing = MOVE.settle.easing;
  play(now.el, frames, { ms: total, easing: 'linear' });
}

/**
 * Plays the way from `before` to `after`.
 * @param root - What holds the cards; copies of the ones that left are put in it while they fade.
 */
export function playMoves(root: HTMLElement, before: Spots, after: Spots): void {
  endMoves(root);
  const changed = new Set(changedKeys(before, after));
  if (changed.size >= MANY_CHANGES) {
    before.forEach((old) => leave(root, old.el, MOVE.fadeOut));
    after.forEach((now) => play(now.el, [{ opacity: 0 }, { opacity: 1 }], MOVE.fadeIn, MOVE.fadeOut.ms));
    return;
  }
  // what closes up waits for the card that travels across
  let travels = false;
  after.forEach((now, key) => {
    if (changed.has(key)) travels = moveOne(root, before, key, now) || travels;
  });
  before.forEach((old, key) => {
    if (!after.has(key)) leave(root, old.el, MOVE.leave);
  });
  closeUp(before, after, changed, travels ? MOVE.travel.ms : 0);
}

/**
 * The way of a card that arrived, changed column or changed size.
 * @returns Whether it travels across the board.
 */
function moveOne(root: HTMLElement, before: Spots, key: string, now: Spot): boolean {
  const old = before.get(key);
  if (!old) {
    arrive(now.el);
    return false;
  }
  if (old.x !== now.x && old.whole === now.whole && isFree(before, key, old, now.x)) {
    travel(old, now);
    return true;
  }
  leave(root, old.el, MOVE.leave);
  fadeIn(now.el, MOVE.leave.ms);
  return false;
}

/** The cards that only go up or down. */
function closeUp(before: Spots, after: Spots, changed: ReadonlySet<string>, delay: number) {
  after.forEach((now, key) => {
    const old = before.get(key);
    if (!old || changed.has(key) || old.y === now.y) return;
    const from = { transform: `translateY(${old.y - now.y}px)` };
    play(now.el, [from, { transform: 'none' }], MOVE.settle, delay);
  });
}

/**
 * A row of widgets was given or taken back: the cards that no longer fit fade out, then those that now do fade in
 * (`home.board.third_row`, 600 ms each).
 * @param before - The cards as they stood.
 * @param after - The cards on the page now.
 */
export function fadeRows(root: HTMLElement, before: Spots, after: Spots): void {
  endMoves(root);
  before.forEach(({ el }, key) => {
    if (!after.has(key)) leave(root, el, MOVE.rowOut);
  });
  after.forEach(({ el }, key) => {
    if (!before.has(key)) play(el, [{ opacity: 0 }, { opacity: 1 }], MOVE.rowIn, MOVE.rowOut.ms);
  });
}
