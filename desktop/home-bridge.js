// The line between the app and a layer that draws Home outside the app (KDE's wallpaper): pictures go out, clicks,
// keys and the places of windows come in. It listens on 127.0.0.1 only, and every address starts with a word made anew for each
// run, so another user of the computer gets nothing.
const http = require('node:http');
const crypto = require('node:crypto');

/** How long a question for the next picture waits before it is answered with the last one. */
const WAIT_MS = 25_000;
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

/** A 32-bit top-down BMP of `pixels` (blue, green, red, alpha), which needs no encoding work. */
function bmp(pixels, width, height) {
  const head = Buffer.alloc(54);
  head.write('BM');
  head.writeUInt32LE(54 + pixels.length, 2);
  head.writeUInt32LE(54, 10);
  head.writeUInt32LE(40, 14);
  head.writeInt32LE(width, 18);
  head.writeInt32LE(-height, 22);
  head.writeUInt16LE(1, 26);
  head.writeUInt16LE(32, 28);
  head.writeUInt32LE(pixels.length, 34);
  return Buffer.concat([head, pixels]);
}

const isNumber = (value) => Number.isFinite(value);
const isRect = (r) => Boolean(r) && [r.x, r.y, r.width, r.height].every(isNumber);

/** `{x, y, width, height}` of a screen's key, `x,y,width,height`. */
function screenRect(key) {
  const [x, y, width, height] = key.split(',').map(Number);
  return { x, y, width, height };
}

/**
 * @param {object} on
 * @param {(screen: string) => void} on.screen - a screen asks for pictures for the first time
 * @param {(screen: string, x: number, y: number) => void} on.tap - a click on a free place, in the screen's own pixels
 * @param {(screen: string, key: string, shift: boolean) => void} on.key - a key pressed after such a click
 * @param {(screen: string, report: {area: object, windows: object[]}) => void} on.windows
 */
function createBridge(on, { waitMs = WAIT_MS } = {}) {
  const token = crypto.randomBytes(16).toString('hex');
  const screens = new Map();
  let server = null;

  function screenOf(key) {
    let screen = screens.get(key);
    if (!screen) {
      screen = { number: 0, image: null, waiting: new Set() };
      screens.set(key, screen);
      on.screen(key);
    }
    return screen;
  }

  function answer(wait, number) {
    clearTimeout(wait.timer);
    wait.res.writeHead(200, { 'content-type': 'application/json' });
    wait.res.end(JSON.stringify({ frame: number }));
  }

  function next(res, screen, after) {
    if (screen.number > after) {
      answer({ res }, screen.number);
      return;
    }
    const wait = { res, after };
    wait.timer = setTimeout(() => {
      screen.waiting.delete(wait);
      answer(wait, screen.number);
    }, waitMs);
    screen.waiting.add(wait);
    res.on('close', () => {
      clearTimeout(wait.timer);
      screen.waiting.delete(wait);
    });
  }

  function picture(res, screen) {
    if (!screen.image) {
      res.writeHead(404).end();
      return;
    }
    const { width, height } = screen.image.getSize();
    const body = bmp(screen.image.toBitmap(), width, height);
    res.writeHead(200, { 'content-type': 'image/bmp', 'content-length': body.length });
    res.end(body);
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

  function handle(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    const [, given, path] = url.pathname.split('/');
    const known = given?.length === token.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token));
    if (!known) res.writeHead(403).end();
    else if (req.method === 'GET') get(res, path, url.searchParams);
    else if (req.method === 'POST') post(req, res, path);
    else res.writeHead(405).end();
  }

  return {
    /** Starts listening; resolves to the address a layer is given. */
    listen() {
      server = http.createServer(handle);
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
      for (const wait of screen.waiting) answer(wait, screen.number);
      screen.waiting.clear();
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

module.exports = { createBridge, bmp, screenRect, WAIT_MS };
