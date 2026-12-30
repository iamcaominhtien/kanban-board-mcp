// "Show numbers": every connected screen draws its number large for a few seconds, above all windows and without the
// focus, so that the person can tell which screen of Settings is which. Numbers go left to right.

/** How long a number stands, and how long it then takes to fade (the page's own style). */
const SHOWN_MS = 3000;
const FADE_MS = 180;
/** The window: the card and the space around it, which its shadow needs and which puts it that far from the corner. */
const BOX = 232;

/** Left to right, and top to bottom where two stand above each other. */
const leftToRight = (a, b) => a.display.bounds.x - b.display.bounds.x || a.display.bounds.y - b.display.bounds.y;

/**
 * @param {object} deps
 * @param {Function} deps.BrowserWindow
 * @param {() => object} deps.windowOptions - the web preferences every page of the app has
 * @param {() => string} deps.indexFile - the built page
 * @param {{setTimeout: Function, clearTimeout: Function}} [deps.timers]
 */
function createNumbers({ BrowserWindow, windowOptions, indexFile, timers = { setTimeout, clearTimeout }, now = Date.now }) {
  let windows = [];
  let timer = null;

  function close() {
    timers.clearTimeout(timer);
    for (const win of windows) {
      if (!win.isDestroyed()) win.destroy();
    }
    windows = [];
  }

  function draw(display, number, until) {
    const area = display.workArea ?? display.bounds;
    const win = new BrowserWindow({
      x: area.x,
      y: area.y + area.height - BOX,
      width: BOX,
      height: BOX,
      frame: false,
      transparent: true,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      webPreferences: windowOptions(),
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);
    win.once('ready-to-show', () => !win.isDestroyed() && win.showInactive());
    // `until`: when the number fades, so that a page that loads late fades with the others
    win.loadFile(indexFile(), { query: { home: '1', number: String(number), until: String(until) } });
    return win;
  }

  /** Shows every screen's number; a second call starts the time again. */
  function show(connected) {
    close();
    const until = now() + SHOWN_MS;
    windows = [...connected].sort(leftToRight).map(({ display }, index) => draw(display, index + 1, until));
    timer = timers.setTimeout(close, SHOWN_MS + FADE_MS);
  }

  return { show, close };
}

module.exports = { createNumbers, SHOWN_MS, FADE_MS };
