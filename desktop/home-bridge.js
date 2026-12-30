// The line between the app and a layer that draws Home outside the app (KDE's wallpaper): pictures go out, clicks,
// keys and the places of windows come in. It listens on 127.0.0.1 only, every address starts with a word made anew for
// each run, and on Linux the caller has to be this user: the word is on a command line, which others can read.
const fs = require('node:fs/promises');
const http = require('node:http');
const crypto = require('node:crypto');

/** How long a question for the next picture waits before it is answered with the last one. */
const WAIT_MS = 25_000;
/** A layer that has not asked within this long is not told to bring a window up any more: that click is long ago. */
const RAISE_MS = 5_000;
/** A report of windows is short; more than this is not one. */
const MAX_BODY = 64 * 1024;
const SCREEN = /^-?\d+,-?\d+,\d+,\d+$/;
/** The keys without a character of their own that a page of Home has a use for; any other key is one typed character. */
const NAMED_KEYS = new Set(
  ['Tab', 'Enter', 'Escape', 'Backspace', 'Delete', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown'],
);

/** Whether `key` is one the layer may pass on: a named key, or one character that can be typed. */
const isKey = (key) =>
  typeof key === 'string' && (NAMED_KEYS.has(key) || ([...key].length === 1 && !/\p{Cc}/u.test(key)));

/** The head of a 32-bit top-down BMP of `length` bytes of pixels (blue, green, red, alpha). */
function bmpHead(width, height, length) {
  const head = Buffer.alloc(54);
  head.write('BM');
  head.writeUInt32LE(54 + length, 2);
  head.writeUInt32LE(54, 10);
  head.writeUInt32LE(40, 14);
  head.writeInt32LE(width, 18);
  head.writeInt32LE(-height, 22);
  head.writeUInt16LE(1, 26);
  head.writeUInt16LE(32, 28);
  head.writeUInt32LE(length, 34);
  return head;
}

/** A 32-bit top-down BMP of `pixels`, which needs no encoding work. */
const bmp = (pixels, width, height) => Buffer.concat([bmpHead(width, height, pixels.length), pixels]);

const isNumber = (value) => Number.isFinite(value);
const isRect = (r) => Boolean(r) && [r.x, r.y, r.width, r.height].every(isNumber);

/** `{x, y, width, height}` of a screen's key, `x,y,width,height`. */
function screenRect(key) {
  const [x, y, width, height] = key.split(',').map(Number);
  return { x, y, width, height };
}

/** The end of an address of `/proc/net/tcp`: the port, in four hexadecimal digits. */
const portOf = (address) => Number.parseInt(address.slice(address.lastIndexOf(':') + 1), 16);

/** Loopback as the table writes it, over IPv4 and over IPv6. */
const LOOPBACK = /^(?:0100007F|0{16}FFFF00000100007F|0{24}01000000):/;

/**
 * The user who holds the other end of a loopback connection to us, out of the text of `/proc/net/tcp` (and `tcp6`);
 * `null` when no line says.
 */
function uidOfPeer(table, { remotePort, localPort }) {
  for (const line of table.split('\n')) {
    const [, from, to, , , , , uid] = line.trim().split(/\s+/);
    if (from && to && LOOPBACK.test(from) && portOf(from) === remotePort && portOf(to) === localPort) return Number(uid);
  }
  return null;
}

/** Whether a connection comes from this user. Elsewhere than on Linux there is no layer that needs the bridge. */
async function isOwnUser(socket) {
  if (process.platform !== 'linux') return true;
  const tables = await Promise.all(
    ['/proc/net/tcp', '/proc/net/tcp6'].map((file) => fs.readFile(file, 'utf8').catch(() => '')),
  );
  return uidOfPeer(tables.join('\n'), socket) === process.getuid();
}

/** Whether a screen still has a window to bring up. */
const isRaiseDue = (screen) => Boolean(screen.raise) && Date.now() - screen.raise.at < RAISE_MS;

/**
 * Answers a question for the next picture with the number of the one there is, and, once, with the process whose window
 * the layer is to bring up.
 */
function answer(res, screen) {
  const raise = isRaiseDue(screen) ? screen.raise.pid : undefined;
  screen.raise = null;
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ frame: screen.number, raise }));
}

/** Answers every question a screen has waiting. */
function wake(screen) {
  for (const wait of screen.waiting) {
    clearTimeout(wait.timer);
    answer(wait.res, screen);
  }
  screen.waiting.clear();
}

/** Sends the picture of a screen; 404 before its first one. */
function picture(res, screen) {
  if (!screen.image) {
    res.writeHead(404).end();
    return;
  }
  const { width, height } = screen.image.getSize();
  // the head and the pixels are written one after the other: joined, each picture would be copied once more
  const pixels = screen.image.toBitmap();
  const head = bmpHead(width, height, pixels.length);
  res.writeHead(200, { 'content-type': 'image/bmp', 'content-length': head.length + pixels.length });
  res.write(head);
  res.end(pixels);
}

/**
 * @param {object} on
 * @param {(screen: string) => void} on.screen - a screen asks for pictures for the first time
 * @param {(screen: string, x: number, y: number) => void} on.tap - a click on a free place, in the screen's own pixels
 * @param {(screen: string, key: string, shift: boolean) => void} on.key - a key pressed after such a click
 * @param {(screen: string, report: {area: object, windows: object[]}) => void} on.windows
 */
function createBridge(on, { waitMs = WAIT_MS, ownUser = isOwnUser } = {}) {
  const token = crypto.randomBytes(16).toString('hex');
  const screens = new Map();
  let server = null;

  function screenOf(key) {
    let screen = screens.get(key);
    if (!screen) {
      screen = { number: 0, image: null, raise: null, waiting: new Set() };
      screens.set(key, screen);
      on.screen(key);
    }
    return screen;
  }

  function next(res, screen, after) {
    if (screen.number > after || isRaiseDue(screen)) {
      answer(res, screen);
      return;
    }
    const wait = { res };
    wait.timer = setTimeout(() => {
      screen.waiting.delete(wait);
      answer(res, screen);
    }, waitMs);
    screen.waiting.add(wait);
    res.on('close', () => {
      clearTimeout(wait.timer);
      screen.waiting.delete(wait);
    });
  }

  function get(res, path, query) {
    const key = query.get('screen') ?? '';
    if (!SCREEN.test(key)) res.writeHead(400).end();
    else if (path === 'next') next(res, screenOf(key), Number(query.get('after')) || 0);
    else if (path === 'frame') picture(res, screenOf(key));
    else res.writeHead(404).end();
  }

  /** What a layer reports; false for anything that is not one of its reports. */
  function report(path, body) {
    if (!SCREEN.test(body?.screen ?? '')) return false;
    if (path === 'tap' && isNumber(body.x) && isNumber(body.y)) {
      on.tap(body.screen, body.x, body.y);
      return true;
    }
    if (path === 'windows' && isRect(body.area) && Array.isArray(body.windows)) {
      on.windows(body.screen, { area: body.area, windows: body.windows.filter(isRect) });
      return true;
    }
    if (path === 'key' && isKey(body.key)) {
      on.key(body.screen, body.key, body.shift === true);
      return true;
    }
    return false;
  }

  function post(req, res, path) {
    const parts = [];
    let size = 0;
    req.on('data', (part) => {
      size += part.length;
      if (size > MAX_BODY) req.destroy();
      else parts.push(part);
    });
    req.on('end', () => {
      let body = null;
      try {
        body = JSON.parse(Buffer.concat(parts).toString('utf8'));
      } catch {
        // not a report
      }
      res.writeHead(report(path, body) ? 204 : 400).end();
    });
  }

  // asked once for each connection
  const callers = new WeakMap();
  const callerIsUs = (socket) => {
    if (!callers.has(socket)) callers.set(socket, ownUser(socket));
    return callers.get(socket);
  };

  /** `[path, query]` of an address that starts with this run's word; `null` for any other. */
  function asked(address) {
    const url = new URL(address, 'http://127.0.0.1');
    const [, given, path] = url.pathname.split('/');
    const known = given?.length === token.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token));
    return known ? [path, url.searchParams] : null;
  }

  async function handle(req, res) {
    try {
      const to = asked(req.url);
      if (!to || !(await callerIsUs(req.socket))) res.writeHead(403).end();
      else if (req.method === 'GET') get(res, ...to);
      else if (req.method === 'POST') post(req, res, to[0]);
      else res.writeHead(405).end();
    } catch {
      // an address nothing can be read from
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  }

  return {
    /** Starts listening; resolves to the address a layer is given. */
    listen() {
      server = http.createServer((req, res) => void handle(req, res));
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/${token}`));
      });
    },
    /** A new picture of a screen: whoever waits for one is told. `image` has `getSize()` and `toBitmap()`. */
    setFrame(key, image) {
      const screen = screenOf(key);
      screen.image = image;
      screen.number += 1;
      wake(screen);
    },
    /**
     * Asks every screen's layer to bring up the window of the process `pid`: under Wayland an app may not raise its own
     * window after a click that another program heard.
     */
    raise(pid) {
      for (const screen of screens.values()) {
        screen.raise = { pid, at: Date.now() };
        wake(screen);
      }
    },
    /** Forgets the picture of a screen: the next screen in its place must not get it. */
    drop(key) {
      const screen = screens.get(key);
      if (screen) screen.image = null;
    },
    /** The keys of the screens that asked for pictures. */
    screens: () => [...screens.keys()],
    close() {
      for (const screen of screens.values()) {
        for (const wait of screen.waiting) clearTimeout(wait.timer);
        screen.waiting.clear();
      }
      screens.clear();
      server?.closeAllConnections();
      server?.close();
      server = null;
    },
  };
}

module.exports = { createBridge, bmp, screenRect, uidOfPeer, WAIT_MS };
