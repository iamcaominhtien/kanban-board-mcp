// The Home window (View › Home): one normal window that shows `index.html?home=1`. A click that opens something asks
// the app's own window to act, which comes to the front (and is opened first when it is closed).

// What Home may ask the app to do, and the fields each command takes. Anything else from the page is dropped.
const COMMANDS = {
  'open-ticket': ['project', 'ticket'],
  'open-board': ['project'],
  'open-column': ['project', 'status'],
  'new-ticket': ['project'],
  'new-project': [],
  'ask-board-ai': ['project', 'text'],
  'open-board-ai': ['project'],
};

/** The command for the app's page that `action` asks for, with only the fields it takes; null for anything else. */
function homeCommand(action) {
  const fields = action && Object.hasOwn(COMMANDS, action.command) ? COMMANDS[action.command] : null;
  if (!fields) return null;
  if (!fields.every((name) => typeof action[name] === 'string' && action[name])) return null;
  return Object.fromEntries([['command', action.command], ...fields.map((name) => [name, action[name]])]);
}

/**
 * @param {object} deps
 * @param {Function} deps.BrowserWindow
 * @param {() => object} deps.options - the window options
 * @param {() => string} deps.indexFile - the built page
 * @param {(win: object) => void} deps.wire - what every second window of the app gets (links, navigation)
 * @param {() => object|null} deps.getMain - the app's own window, null while it is closed
 * @param {() => void} deps.createMain
 * @param {(message: object) => void} deps.send - brings the app's window to the front and sends it an app command
 * @param {(sender: object) => boolean} [deps.hears] - whether a page that is not the Home window is Home too: one
 *   behind the desktop
 */
function createHomeWindow({ BrowserWindow, options, indexFile, wire, getMain, createMain, send, hears = () => false }) {
  let win = null;
  // the last command for an app window that is still loading, and the app page that listens once it has loaded
  let pending = null;
  let listening = null;
  const isOpen = () => Boolean(win && !win.isDestroyed());

  function open(query) {
    if (isOpen()) {
      if (query) win.loadFile(indexFile(), { query });
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return win;
    }
    win = new BrowserWindow(options());
    wire(win);
    win.on('closed', () => {
      win = null;
    });
    win.loadFile(indexFile(), { query: query ?? { home: '1' } });
    return win;
  }

  /** A click on Home; only Home is heard, as a window or behind the desktop. */
  function ask(event, action) {
    if (!(isOpen() && event.sender === win.webContents) && !hears(event.sender)) return;
    const command = homeCommand(action);
    if (!command) return;
    const main = getMain();
    const there = main && !main.isDestroyed();
    if (there && listening === main.webContents) {
      send(command);
      return;
    }
    // the last click wins: the one before it asked for something nobody sees any more
    pending = command;
    if (!there) {
      createMain();
      return;
    }
    main.show();
    main.focus();
  }

  /** The app's page started listening for commands: what waited for it goes now. */
  function ready(event) {
    const main = getMain();
    if (!main || event.sender !== main.webContents) return;
    listening = event.sender;
    if (!pending) return;
    const command = pending;
    pending = null;
    send(command);
  }

  /** A page is loading again: if it is the app's, it hears nothing until it says it listens. */
  function reloading(contents) {
    if (listening === contents) listening = null;
  }

  /** Passes on to Home what the main process tells the app's windows. */
  function tell(channel, payload) {
    if (isOpen()) win.webContents.send(channel, payload);
  }

  /** The Home window, `null` while it is closed. */
  const current = () => win;

  return { open, ask, ready, reloading, tell, isOpen, current };
}

module.exports = { createHomeWindow, homeCommand };
