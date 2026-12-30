// What the page hears on the `home-state` channel, and when Home draws. A value the system does not give is `null`;
// B7b, B13 and B14 read the same channel, so the names and the types stay.

/**
 * A system that tells nothing: macOS and Windows until B17 and B19.
 *
 * @type {Readonly<Record<'covered' | 'fullscreen' | 'sharing' | 'focus' | 'locked' | 'battery', boolean | null>
 *   & { unlockedAt: number | null }>}
 */
const UNKNOWN = Object.freeze({
  covered: null,
  fullscreen: null,
  sharing: null,
  focus: null,
  locked: null,
  battery: null,
  unlockedAt: null,
});

/** From this share of the work area on, hidden windows leave nothing of Home to see. */
const COVERED_FROM = 0.98;

/**
 * The state and a way to change it. `onChange` is called with the whole state, only when something changed.
 * `unlockedAt` is set here, the moment `locked` goes from true to false (milliseconds since 1970).
 */
function createHomeState(onChange = () => {}, now = Date.now) {
  let state = { ...UNKNOWN };
  return {
    get: () => ({ ...state }),
    set(change) {
      const next = { ...state, ...change };
      if (state.locked === true && next.locked === false) next.unlockedAt = now();
      if (Object.keys(next).every((name) => next[name] === state[name])) return;
      state = next;
      onChange({ ...state });
    },
    /** Home was turned off: what was true then is not true later. */
    reset() {
      state = { ...UNKNOWN };
    },
  };
}

/** Whether Home has anything to draw: not while paused, hidden behind windows, in full screen or locked. */
function draws(state, paused = false) {
  return !(paused || state.covered === true || state.fullscreen === true || state.locked === true);
}

/** The area of the union of rectangles `{x, y, width, height}`, each cut to `within`. */
function coveredArea(rects, within) {
  const cut = rects
    .map((r) => ({
      left: Math.max(r.x, within.x),
      right: Math.min(r.x + r.width, within.x + within.width),
      top: Math.max(r.y, within.y),
      bottom: Math.min(r.y + r.height, within.y + within.height),
    }))
    .filter((r) => r.right > r.left && r.bottom > r.top);
  // a sweep over the columns between any two edges: inside one column the covered rows are joined intervals
  const edges = [...new Set(cut.flatMap((r) => [r.left, r.right]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const [left, right] = [edges[i], edges[i + 1]];
    const spans = cut.filter((r) => r.left <= left && r.right >= right).sort((a, b) => a.top - b.top);
    area += (right - left) * joinedHeight(spans);
  }
  return area;
}

/** How high the intervals `{top, bottom}`, sorted by `top`, reach together. */
function joinedHeight(spans) {
  let height = 0;
  let reached = -Infinity;
  for (const { top, bottom } of spans) {
    if (bottom > reached) height += bottom - Math.max(top, reached);
    reached = Math.max(reached, bottom);
  }
  return height;
}

/** Whether the windows leave nothing of the work area to see. No area at all counts as not covered. */
function isCovered(rects, workArea) {
  const whole = workArea.width * workArea.height;
  return whole > 0 && coveredArea(rects, workArea) / whole >= COVERED_FROM;
}

module.exports = { UNKNOWN, COVERED_FROM, createHomeState, draws, coveredArea, isCovered };
