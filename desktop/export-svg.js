'use strict';
/**
 * Headless diagram export: `Kanban Board --export-svg in.drawio out.svg --editor-url http://localhost:8080`, and
 * `--export-png <page url> out.png --width 1280`: a picture of a page the board serves on 127.0.0.1, so an AI can look
 * at the diagram or frame it drew (server/services/screenshots.py).
 *
 * The server asks the desktop app for this when an AI agent saves a diagram (nobody has a window open to ask the
 * draw.io editor for the picture). The app starts without a backend or a visible window, loads the editor in a hidden
 * window that may only talk to the editor's own origin, asks it for an SVG (the same renderer a person gets when they
 * save) and writes the file. It reuses the Chromium that Electron already ships, so nothing extra is installed.
 */

const fs = require('node:fs');

const EXPORT_TIMEOUT_MS = 60000;

// Same page script as server/services/diagram_export.py: the editor's embed protocol, driven from a page on the
// editor's origin, with the editor in a frame because it only talks to a parent window.
const PAGE_SCRIPT = `
(xml, editorUrl, timeoutMs) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('the editor did not answer')), timeoutMs);
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1400px;height:900px;border:0';
  const send = (m) => frame.contentWindow.postMessage(JSON.stringify(m), '*');
  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || typeof e.data !== 'string') return;
    let m; try { m = JSON.parse(e.data); } catch (_) { return; }
    if (m.event === 'init') send({ action: 'load', xml });
    else if (m.event === 'load') send({ action: 'export', format: 'svg' });
    else if (m.event === 'export') { clearTimeout(timer); resolve(m.data); }
  });
  frame.src = editorUrl + '/?embed=1&proto=json&spin=0&ui=min&noSaveBtn=1&noExitBtn=1&libraries=0&lang=en';
  document.body.appendChild(frame);
})
`;

/**
 * Reads `--export-svg <input> <output> [--editor-url <url>]` (or `--export-png`, see parsePngArgs) from the command line.
 * @returns {{input: string, output: string, editorUrl: string} | null} null when this is a normal start.
 */
function parseExportArgs(argv) {
  if (argv.includes('--export-png')) return parsePngArgs(argv);
  const at = argv.indexOf('--export-svg');
  if (at === -1) return null;
  const input = argv[at + 1];
  const output = argv[at + 2];
  if (!input || !output || input.startsWith('--') || output.startsWith('--')) return { error: 'usage: --export-svg <input.drawio> <output.svg> --editor-url <url>' };
  const u = argv.indexOf('--editor-url');
  const editorUrl = u === -1 ? '' : argv[u + 1] || '';
  if (!/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(editorUrl)) return { error: '--editor-url must be an http(s) address' };
  return { input, output, editorUrl: editorUrl.replace(/\/+$/, '') };
}

/** Only the editor's own origin (and inline data) may load in the hidden window. */
function isAllowedUrl(url, editorUrl) {
  if (/^(data|blob|about):/.test(url)) return true;
  try {
    return new URL(url).origin === new URL(editorUrl).origin;
  } catch {
    return false;
  }
}

/** The text of the editor's `data:image/svg+xml` answer. */
function decodeSvgData(data) {
  const comma = data.indexOf(',');
  const head = data.slice(0, comma);
  const body = data.slice(comma + 1);
  return head.includes(';base64') ? Buffer.from(body, 'base64').toString('utf8') : decodeURIComponent(body);
}

/**
 * What to say when the editor's page did not load: Electron's error reads "ERR_CONNECTION_REFUSED (-102) loading
 * 'http://localhost:8080/clear.html'", which does not say that no draw.io editor is running at that address.
 */
function describeLoadError(err, editorUrl) {
  const code = (err && err.code) || (/\bERR_[A-Z_]+\b/.exec(String(err && err.message)) || [])[0];
  return `the draw.io editor at ${editorUrl} could not be reached (${code || (err && err.message) || err})`;
}

/**
 * Runs the export in a hidden window and returns the SVG text.
 * @param {object} electron  The `electron` module (injected so the pure helpers stay testable).
 */
async function exportSvg(electron, { xml, editorUrl, timeoutMs = EXPORT_TIMEOUT_MS }) {
  const { BrowserWindow } = electron;
  const win = new BrowserWindow({
    show: false,
    width: 1400,
    height: 900,
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, offscreen: false },
  });
  win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isAllowedUrl(details.url, editorUrl) });
  });
  try {
    try {
      await win.loadURL(`${editorUrl}/clear.html`);
    } catch (err) {
      throw new Error(describeLoadError(err, editorUrl));
    }
    const script = `(${PAGE_SCRIPT})(${JSON.stringify(xml)}, ${JSON.stringify(editorUrl)}, ${timeoutMs})`;
    const data = await win.webContents.executeJavaScript(script, true);
    return decodeSvgData(data);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

/**
 * Reads `--export-png <page url> <output.png> --width <px> [--height <px>]`: a picture of a page the board serves on
 * 127.0.0.1 (a diagram or a canvas frame an AI drew, issue #267). Without a height the whole page is drawn.
 */
function parsePngArgs(argv) {
  const at = argv.indexOf('--export-png');
  const url = argv[at + 1];
  const output = argv[at + 2];
  const usage = { error: 'usage: --export-png <http://127.0.0.1:port/page.html> <output.png> --width <px> [--height <px>]' };
  if (!url || !output || url.startsWith('--') || output.startsWith('--')) return usage;
  if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) return { error: '--export-png only draws a page served on http://127.0.0.1' };
  const num = (flag) => {
    const i = argv.indexOf(flag);
    if (i === -1) return null;
    const n = Number(argv[i + 1]);
    return Number.isInteger(n) && n >= 100 && n <= 8000 ? n : NaN;
  };
  const width = num('--width');
  const height = num('--height');
  if (!width || Number.isNaN(height)) return usage;
  return { png: true, url, output, width, height };
}

/** What a page drawn for a picture may load: its own server, inline data, and public http(s) hosts (fonts, CDNs). */
function isAllowedPageUrl(url, pageUrl) {
  if (/^(data|blob|about|devtools):/.test(url)) return true;
  let u;
  try {
    u = new URL(url);
    if (u.origin === new URL(pageUrl).origin) return true;
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  if (host.includes(':')) return false; // an IPv6 literal: loopback or a private address more often than not
  return true;
}

/**
 * Draws a page in a hidden window and returns PNG bytes.
 * @param {object} electron  The `electron` module (injected so the pure helpers stay testable).
 */
async function exportPng(electron, { url, width, height, timeoutMs = EXPORT_TIMEOUT_MS }) {
  const { BrowserWindow, screen } = electron;
  // Electron 42 draws offscreen at scale 1; the screen's own scale keeps the picture as sharp as before
  const deviceScaleFactor = screen?.getPrimaryDisplay().scaleFactor || 1;
  const win = new BrowserWindow({
    show: false,
    width,
    height: height || 800,
    useContentSize: true,
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, offscreen: { deviceScaleFactor } },
  });
  // Electron 45 cuts a new window down to the screen; setting the size afterwards is not limited (seen on Linux)
  win.setContentSize(width, height || 800);
  win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isAllowedPageUrl(details.url, url) });
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const timer = wait(timeoutMs).then(() => {
    throw new Error('the page did not finish loading');
  });
  try {
    await Promise.race([win.loadURL(url), timer]);
    await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => 1) : 1', true);
    await wait(800);
    let h = height;
    if (!h) {
      const measured = await win.webContents.executeJavaScript(
        'Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)',
        true,
      );
      h = Math.max(100, Math.min(8000, Number(measured) || 800));
      win.setContentSize(width, h);
      await wait(300);
    }
    const image = await win.webContents.capturePage({ x: 0, y: 0, width, height: h });
    return image.toPNG();
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

/** The whole command: read the file, export, write the file, quit with 0 or 1. */
async function runExportCli(electron, args) {
  const { app } = electron;
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  try {
    if (args.error) throw new Error(args.error);
    if (args.png) {
      fs.writeFileSync(args.output, await exportPng(electron, args));
      app.exit(0);
      return;
    }
    const xml = fs.readFileSync(args.input, 'utf8');
    const svg = await exportSvg(electron, { xml, editorUrl: args.editorUrl });
    fs.writeFileSync(args.output, svg, 'utf8');
    app.exit(0);
  } catch (err) {
    process.stderr.write(`export-svg failed: ${err && err.message ? err.message : err}\n`);
    app.exit(1);
  }
}

module.exports = {
  PAGE_SCRIPT,
  parseExportArgs,
  parsePngArgs,
  isAllowedUrl,
  isAllowedPageUrl,
  exportPng,
  decodeSvgData,
  describeLoadError,
  exportSvg,
  runExportCli,
};
