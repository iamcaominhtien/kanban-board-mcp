const test = require('node:test');
const assert = require('node:assert');
const { createNumbers, SHOWN_MS, FADE_MS } = require('../home-numbers');

function world() {
  const windows = [];
  const timers = [];
  class BrowserWindow {
    constructor(options) {
      this.options = options;
      this.destroyed = false;
      windows.push(this);
    }

    setAlwaysOnTop() {}

    setIgnoreMouseEvents() {}

    once() {}

    loadFile(_file, { query }) {
      this.query = query;
    }

    isDestroyed() {
      return this.destroyed;
    }

    destroy() {
      this.destroyed = true;
    }
  }
  const numbers = createNumbers({
    BrowserWindow,
    windowOptions: () => ({}),
    indexFile: () => 'index.html',
    timers: { setTimeout: (run, ms) => timers.push({ run, ms }) - 1, clearTimeout: () => {} },
    now: () => 1000,
  });
  return { windows, timers, numbers };
}

const screen = (x) => ({ display: { bounds: { x, y: 0, width: 1920, height: 1080 } } });

test('each screen gets its number from left to right, with the time it fades at, and no window takes the focus', () => {
  const w = world();
  w.numbers.show([screen(1920), screen(0)]);
  assert.deepStrictEqual(
    w.windows.map((win) => [win.options.x, win.query.number, win.query.until, win.options.focusable]),
    [
      [0, '1', String(1000 + SHOWN_MS), false],
      [1920, '2', String(1000 + SHOWN_MS), false],
    ],
  );
  assert.strictEqual(w.timers.at(-1).ms, SHOWN_MS + FADE_MS);
  w.timers.at(-1).run();
  assert.deepStrictEqual(w.windows.map((win) => win.destroyed), [true, true]);
});

test('a second call takes the old numbers away and starts again', () => {
  const w = world();
  w.numbers.show([screen(0)]);
  w.numbers.show([screen(0)]);
  assert.deepStrictEqual(w.windows.map((win) => win.destroyed), [true, false]);
});
