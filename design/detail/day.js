// One sample day on Home in a minute: where every card is at each second. Nothing here draws; home.html puts the
// cards where `frame` says and home.test.mjs checks that no two of them are ever in the same place.
//
// The rule it shows: a card travels straight across at its height into a free place, then the column closes up. When
// the place at that height is taken, it fades out where it was and fades in where it goes. A card grows after the
// cards below have made room, and shrinks before they close up. Only translate and opacity change.
'use strict';
(() => {
  const PITCH = 308, FIRST = 235, GAP = 14, HALF = 63, WHOLE = 140;
  const MS = { fade: 240, travel: 420, close: 280 };
  /** The board at the start: per column, top to bottom. */
  const START = [['160', '152'], ['140', '145', '158'], ['155', '156'], [], ['138', '131']];
  /** The cards that are whole at the start: they wait for you or run. */
  const WHOLE_AT_START = ['140', '145'];
  /** [second, what happens, card, column it goes to, place in that column] */
  const EVENTS = [
    [4, 'go', '156', 4, 0],
    [12, 'go', '145', 2, 1],
    [19, 'grow', '158'],
    [27, 'come', '161', 0, 2],
    [34, 'leave', '131'],
    [41, 'shrink', '158'],
    [48, 'go', '158', 2, 2],
  ];
  const clone = (board) => ({ cols: board.cols.map((c) => [...c]), whole: new Set(board.whole) });
  const height = (board, key) => (board.whole.has(key) ? WHOLE : HALF);
  /** Where each card of the board rests. */
  function places(board) {
    const out = new Map();
    board.cols.forEach((list, col) => {
      let y = FIRST;
      for (const key of list) {
        out.set(key, { col, x: col * PITCH, y, h: height(board, key), whole: board.whole.has(key) });
        y += height(board, key) + GAP;
      }
    });
    return out;
  }
  const lerp = (a, b, p) => a + (b - a) * p;
  /** The control points of --curve-move (tokens.css), so a day plays with the same easing as the single moves. */
  const CURVE = [0.45, 0, 0.2, 1];
  const ease = (p) => {
    const [x1, y1, x2, y2] = CURVE;
    const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
    let low = 0, high = 1;
    for (let i = 0; i < 20; i += 1) {
      const t = (low + high) / 2;
      if (at(x1, x2, t) < p) low = t;
      else high = t;
    }
    return at(y1, y2, low);
  };
  /** One event as steps: each step is [ms, board before, board after, how each changed card looks on the way]. */
  function steps(board, [, what, key, col, at]) {
    const next = clone(board);
    const was = places(board).get(key);
    if (what === 'grow' || what === 'shrink') {
      if (what === 'grow') next.whole.add(key); else next.whole.delete(key);
      // the card itself goes and comes back in its other form; the cards below move while it is not there
      return [[MS.fade, board, board, { [key]: 'out' }], [MS.close, board, next, { [key]: 'gone' }], [MS.fade, next, next, { [key]: 'in' }]];
    }
    if (what === 'leave') {
      next.cols[was.col] = next.cols[was.col].filter((k) => k !== key);
      const gone = clone(next);
      return [[MS.fade, board, board, { [key]: 'out' }], [MS.close, board, gone, { [key]: 'gone' }]];
    }
    if (what === 'come') {
      next.cols[col].splice(at, 0, key);
      return [[MS.close, board, next, { [key]: 'gone' }], [MS.fade, next, next, { [key]: 'in' }]];
    }
    next.cols[was.col] = next.cols[was.col].filter((k) => k !== key);
    next.cols[col].splice(at, 0, key);
    const goal = places(next).get(key);
    // a whole card that leaves In progress turns into a half card: it goes and comes back in that form
    const shrinks = board.whole.has(key) && col !== 1;
    if (shrinks) next.whole.delete(key);
    const free = !shrinks && goal.y === was.y && [...places(board)].every(([k, p]) => k === key || p.col !== col || p.y + p.h <= was.y || p.y >= was.y + was.h);
    if (!free) return [[MS.fade, board, board, { [key]: 'out' }], [MS.close, board, next, { [key]: 'gone' }], [MS.fade, next, next, { [key]: 'in' }]];
    // across first, at its own height; the column it left closes up after
    const across = clone(board);
    across.cols[was.col] = across.cols[was.col].map((k) => (k === key ? `space:${key}` : k));
    across.cols[col].splice(at, 0, key);
    return [[MS.travel, board, across, { [key]: 'travel' }], [MS.close, across, next, {}]];
  }
  /** Every card at `second` (0 to 60): {key, x (from the first column), y, h, opacity, whole}. */
  function frame(second) {
    let board = { cols: START.map((c) => [...c]), whole: new Set(WHOLE_AT_START) };
    for (const event of EVENTS) {
      const list = steps(board, event);
      let since = (second - event[0]) * 1000;
      if (since <= 0) break;
      for (const [ms, from, to, how] of list) {
        if (since < ms) return draw(from, to, how, ease(since / ms));
        since -= ms;
        board = to;
      }
    }
    return draw(board, board, {}, 1);
  }
  function draw(from, to, how, p) {
    const a = places(from), b = places(to);
    const keys = new Set([...a.keys(), ...b.keys()]);
    return [...keys].filter((k) => !k.startsWith('space:')).map((key) => {
      const start = a.get(key) ?? b.get(key), end = b.get(key) ?? a.get(key);
      const mode = how[key];
      const opacity = mode === 'out' ? 1 - p : mode === 'in' ? p : mode === 'gone' ? 0 : 1;
      return { key, x: lerp(start.x, end.x, p), y: lerp(start.y, end.y, p), h: end.h, whole: end.whole, opacity };
    });
  }
  const api = { frame, EVENTS, START, WHOLE_AT_START, SECONDS: 60 };
  if (typeof module === 'object') module.exports = api;
  else window.DAYPLAN = api;
})();
