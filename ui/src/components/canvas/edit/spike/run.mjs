// The checks of the Canvas editing spike that need a real browser (checks 4 to 11).
//
//   node ui/src/components/canvas/edit/spike/run.mjs --browser chromium|firefox|webkit [--shard 1|2] [--out <folder>]
//
// --shard runs one of two halves of about the same length, so that CI can run them side by side; without it, all.
// Prints "check N pass|fail  what was seen" per check and exits with 1 when any fails. Pictures and tables go to the
// --out folder (a new temporary one by default). Needs the UI's packages (npm ci) and an installed Playwright, found
// the way server/e2e/run.mjs finds it. Nothing is fetched from outside this machine.
/* global window, document, console, DOMParser */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');
const BROWSERS = ['chromium', 'firefox', 'webkit'];
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const browserName = opt('browser');
const shard = opt('shard');
/** The checks of the second half; every other check, one added later too, is in the first. */
const SECOND = new Set([6, 8, 9, 10]);
if (!BROWSERS.includes(browserName) || ![undefined, '1', '2'].includes(shard)) {
  console.error(`usage: run.mjs --browser ${BROWSERS.join('|')} [--shard 1|2] [--out <folder>] [--headed]`);
  process.exit(2);
}
const OUT = path.resolve(opt('out') ?? fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-spike-')));
fs.mkdirSync(OUT, { recursive: true });

const require = createRequire(import.meta.url);
function playwright() {
  try {
    return require('playwright');
  } catch {
    const roots = (process.env.NODE_PATH || '')
      .split(path.delimiter)
      .concat(['/usr/lib/node_modules', '/usr/local/lib/node_modules']);
    for (const dir of roots.filter(Boolean)) {
      try {
        return require(path.join(dir, 'playwright'));
      } catch {
        // look further
      }
    }
  }
  console.error('playwright is not resolvable; install it globally and point NODE_PATH at it');
  process.exit(2);
}

/** What each fixture should measure as; "copy" ones are copies of real files, whose measured label wins. */
const EXPECTED = {
  'Canvas.dc.html': ['static', 'copy'],
  'AiTeam.dc.html': ['static', 'copy'],
  'TicketCard.dc.html': ['static', 'copy'],
  'foundations.html': ['static', 'copy'],
  'states.html': ['static', 'copy'],
  'multi-file/index.html': ['static'],
  'malformed.html': ['static'],
  'kb-edits.html': ['static'],
  'responsive.html': ['static'],
  'tailwind-cdn.html': ['runtime-styled'],
  'ds-components.html': ['runtime-styled'],
  'react-cdn.html': ['script-rendered'],
  'webgl.html': ['script-rendered'],
  'mixed.html': ['script-rendered'],
  'react-components.html': ['script-rendered'],
};

// ---- The server: fixtures as a canvas serves a frame's files, and pages made during the run ----

const made = new Map();
let hits = [];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
let harness = '';
// every fixture by its address: what is asked for is looked up, never made into a path on this computer
const files = new Map(
  fs
    .readdirSync(FIXTURES, { recursive: true })
    .map((name) => [`/f/${name.split(path.sep).join('/')}`, path.join(FIXTURES, name)])
    .filter(([, file]) => fs.statSync(file).isFile()),
);

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const send = (body, type) => {
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  };
  if (url === '/harness.html') return send('<!doctype html><meta charset="utf-8"><body></body>', TYPES['.html']);
  if (url === '/harness.js') return send(harness, TYPES['.js']);
  if (url === '/hit') {
    hits.push(req.url);
    return send('', 'text/plain');
  }
  if (made.has(url)) return send(made.get(url), TYPES['.html']);
  const file = files.get(url.startsWith('/canvases/spike/') ? `/f/_ds/${path.posix.basename(url)}` : url);
  if (file) return send(fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.writeHead(404);
  res.end();
});

let base = '';
let count = 0;
/** Serve `html` beside the fixture `name`, so its relative files are found. */
function serve(name, html) {
  const dir = path.posix.dirname(name);
  const url = path.posix.join('/f', dir, `__made${count++}.html`);
  made.set(url, html);
  return base + url;
}
const read = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8');

// ---- Pictures ----

/** The size of an 8-bit PNG and its pixel data, still filtered. */
function parts(png) {
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const data = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = body[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') data.push(body);
    at += length + 12;
  }
  return { width, height, channels, raw: zlib.inflateSync(Buffer.concat(data)) };
}

/** PNG's Paeth predictor: whichever of left, up and up-left is nearest to left + up - up-left. */
function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** What each of PNG's five filters took away from a byte, given its left, upper and upper-left neighbours. */
const FILTERS = [() => 0, (a) => a, (a, b) => b, (a, b) => (a + b) >> 1, paeth];

/** The pixels of an 8-bit PNG screenshot, as RGBA. */
function pixels(png) {
  const { width, height, channels, raw } = parts(png);
  const stride = width * channels;
  const flat = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const predict = FILTERS[raw[y * (stride + 1)]];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= channels ? flat[i - channels] : 0;
      const b = y ? flat[i - stride] : 0;
      const c = y && x >= channels ? flat[i - stride - channels] : 0;
      flat[i] = (raw[y * (stride + 1) + 1 + x] + predict(a, b, c)) & 255;
    }
  }
  return { width, height, channels, data: flat };
}

/** The share of pixels that differ (a channel by more than 8 of 255); a different size counts the extra as differing. */
function differs(a, b, area) {
  const p = pixels(a);
  const q = pixels(b);
  const region = area ?? { x: 0, y: 0, width: Math.max(p.width, q.width), height: Math.max(p.height, q.height) };
  let n = 0;
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      if (x >= p.width || x >= q.width || y >= p.height || y >= q.height) {
        n++;
        continue;
      }
      const i = (y * p.width + x) * p.channels;
      const j = (y * q.width + x) * q.channels;
      if (
        Math.abs(p.data[i] - q.data[j]) > 8 ||
        Math.abs(p.data[i + 1] - q.data[j + 1]) > 8 ||
        Math.abs(p.data[i + 2] - q.data[j + 2]) > 8
      )
        n++;
    }
  }
  return n / (region.width * region.height);
}
const pct = (f) => `${(f * 100).toFixed(3)}%`;

// ---- Pages ----

let browser;
const VIEWPORT = { width: 1280, height: 800 };
const contexts = {};
const errors = [];

async function context(js) {
  if (!contexts[js]) {
    const c = await browser.newContext({ javaScriptEnabled: js, viewport: VIEWPORT, deviceScaleFactor: 1 });
    await c.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
    if (js) {
      const { KEEP_DRAWINGS } = await loadKeep();
      await c.addInitScript(KEEP_DRAWINGS);
    }
    contexts[js] = c;
  }
  return contexts[js];
}

let keep;
async function loadKeep() {
  if (!keep) {
    const text = fs.readFileSync(path.join(HERE, '..', 'freeze.ts'), 'utf8');
    keep = { KEEP_DRAWINGS: /KEEP_DRAWINGS = `([\s\S]*?)`;/.exec(text)[1] };
  }
  return keep;
}

async function open(url, js = true, { settle = true } = {}) {
  const page = await (await context(js)).newPage();
  page.on('pageerror', (e) => errors.push(`${url.slice(base.length)}: ${e.message}`));
  const response = await page.goto(url, { waitUntil: 'load' });
  if (!response?.ok()) throw new Error(`${url.slice(base.length)} did not load`);
  if (!settle) return page;
  // A page that keeps asking its server never goes quiet: give it a moment, not for ever
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(300);
  return page;
}

/** The whole page; a screenshot cannot be taller than 32,000 px in every browser. */
async function shot(page, file) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const png = await page.screenshot({
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    ...(height > 32000 ? { clip: { x: 0, y: 0, width: VIEWPORT.width, height: 32000 } } : {}),
  });
  if (file) fs.writeFileSync(path.join(OUT, file), png);
  return png;
}
const fileName = (name, suffix) => `${name.replaceAll('/', '-').replace(/\.html$/, '')}.${suffix}.png`;

/** The design system's tags, added the way the server adds them (inject_into_html). */
function injectDesignSystem(html) {
  if (html.includes('data-kb-ds')) return html;
  const tags =
    '<link rel="stylesheet" data-kb-ds href="/canvases/spike/design-system.css?v=1">\n<script defer data-kb-ds src="/canvases/spike/design-system.js?v=1"></script>\n';
  const at = html.toLowerCase().indexOf('</head>');
  return at < 0 ? tags + html : html.slice(0, at) + tags + html.slice(at);
}

/** Run `code` in a page of the harness, so the editing modules can work on text there. */
async function tools() {
  // an empty page that draws nothing of its own: there is nothing to wait for, and it is opened for every check
  const page = await open(`${base}/harness.html`, true, { settle: false });
  await page.evaluate(harness);
  return page;
}

/** The running frame, and the edit copy made from it. */
async function editCopy(name, source, lab) {
  const annotated = await lab.evaluate((s) => window.kb.annotate(s), source);
  const live = await open(serve(name, annotated));
  await live.evaluate(harness);
  const html = await live.evaluate(() => window.kb.freeze(document, { mode: 'edit' }));
  return { live, html, url: serve(name, html) };
}

/** The harness page with the edit copy in a locked frame, an overlay over it and the editor prototype. */
async function editor(name, source, { width = 1000, height = 700, zoom = 1 } = {}) {
  const lab = await tools();
  const copy = await editCopy(name, source, lab);
  await copy.live.close();
  await lab.setViewportSize({ width: Math.ceil(width * zoom) + 40, height: Math.ceil(height * zoom) + 80 });
  await lab.evaluate(
    async ({ url, source, width, height, zoom }) => {
      document.body.style.margin = '0';
      const wrap = document.createElement('div');
      wrap.style.cssText = `position:absolute;left:20px;top:20px;width:${width * zoom}px;height:${height * zoom}px`;
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.style.cssText = `width:${width}px;height:${height}px;border:0;transform:scale(${zoom});transform-origin:0 0`;
      const overlay = document.createElement('div');
      overlay.id = 'overlay';
      overlay.style.cssText = 'position:absolute;inset:0;overflow:hidden;touch-action:none;user-select:none';
      wrap.append(frame, overlay);
      document.body.appendChild(wrap);
      await new Promise((done) => {
        frame.onload = done;
        frame.src = url;
      });
      window.ed = window.kb.mount({ frame, overlay, zoom, source });
      window.frameDoc = () => frame.contentDocument;
    },
    { url: copy.url, source, width, height, zoom },
  );
  await lab.waitForTimeout(150);
  return lab;
}

/** Where an element of the frame is on the screen. */
const screenBox = (page, selector) =>
  page.evaluate((s) => {
    const r = window.frameDoc().querySelector(s).getBoundingClientRect();
    const o = document.querySelector('#overlay').getBoundingClientRect();
    const zoom = o.width / document.querySelector('iframe').offsetWidth;
    return { x: o.x + r.x * zoom, y: o.y + r.y * zoom, width: r.width * zoom, height: r.height * zoom };
  }, selector);

async function drag(page, from, to, steps = 8) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}
const middle = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

// ---- Checks ----

const results = [];
function report(check, ok, detail) {
  results.push(ok);
  console.log(`check ${check} ${ok ? 'pass' : 'fail'}  ${detail}`);
}
const failures = (list) => (list.length ? `; wrong: ${list.join('; ')}` : '');

const kinds = {};

const WORDLESS = {
  'a chart without words': `<!doctype html><div id="c" style="display:flex;height:40px"></div><script>
    for (const h of [10, 30]) document.querySelector('#c').insertAdjacentHTML('beforeend', '<div class="bar" style="width:9px;height:' + h + 'px;background:red"></div>');
  </script>`,
  'a written drawing a script fills': `<!doctype html><svg width="90" height="40"></svg><script>
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); r.setAttribute('width', 9); r.setAttribute('height', 30);
    document.querySelector('svg').appendChild(r);
  </script>`,
};

/** Label one fixture with its scripts on and off: what was seen, and how much the two pictures differ. */
async function labelled(lab, name) {
  const source = read(name);
  const annotated = await lab.evaluate((s) => window.kb.annotate(s), source);
  const url = serve(name, annotated);
  const on = await open(url);
  const off = await open(url, false);
  const diff = differs(await shot(on, fileName(name, 'scripts-on')), await shot(off, fileName(name, 'scripts-off')));
  await on.evaluate(harness);
  const seen = await on.evaluate(
    ({ source, same }) => {
      const written = window.kb.written(source);
      const kind = window.kb.kindOf(same, document, written);
      // The editor's own rule, on everything a person could click, without comparing any pictures
      const asked = window.kb.clickable(document).filter((el) => window.kb.mustAsk(el, written));
      return {
        kind,
        why: window.kb.WHY[kind],
        asks: asked.length,
        what: asked.slice(0, 3).map((e) => {
          if (e.id) return `${e.localName}#${e.id}`;
          return e.classList[0] ? `${e.localName}.${e.classList[0]}` : e.localName;
        }),
      };
    },
    { source, same: diff <= 0.00001 },
  );
  await on.close();
  await off.close();
  const message = seen.why ? `  message: "${seen.why}"` : '';
  console.log(
    `        ${name.padEnd(24)} ${seen.kind.padEnd(16)} off-diff ${pct(diff).padStart(8)}  asks on ${seen.asks} ${seen.what.join(',')}${message}`,
  );
  return { seen, scriptsOffDiff: pct(diff) };
}

/** What is wrong with the label a fixture was given. */
function mislabelled(name, seen, expected, copy) {
  const wrong = [];
  if (seen.kind !== expected && !copy) wrong.push(`${name} measured ${seen.kind}, expected ${expected}`);
  if (seen.kind !== 'static' && !seen.why) wrong.push(`${name} has no message`);
  if (seen.kind === 'script-rendered' && !seen.asks) wrong.push(`${name}: the rule never asks`);
  if (seen.kind !== 'script-rendered' && seen.asks) wrong.push(`${name}: the rule asks for ${seen.what}`);
  return wrong;
}

/** Editing something written in a script-rendered frame keeps its effects. */
async function keepingEffects(lab) {
  const source = read('mixed.html');
  const before = await open(serve('mixed.html', await lab.evaluate((s) => window.kb.annotate(s), source)));
  await before.evaluate(harness);
  const rule = await before.evaluate((source) => {
    const written = window.kb.written(source);
    return [
      window.kb.mustAsk(document.querySelector('h1'), written),
      window.kb.mustAsk(document.querySelector('.bar'), written),
      window.kb.mustAsk(document.querySelector('#chart'), written),
    ];
  }, source);
  await shot(before, 'keep-effects.before.png');
  const edited = await lab.evaluate((source) => {
    const id = Number(window.kb.written(source).querySelector('h1').dataset.kbId);
    const c = window.kb.setText(source, id, 'Tickets closed this week');
    return c.edits.reduce((s, e) => s.slice(0, e.at) + e.insert + s.slice(e.at + e.remove.length), source);
  }, source);
  const after = await open(serve('mixed.html', edited));
  await shot(after, 'keep-effects.after.png');
  const kept = await after.evaluate(() => {
    document.querySelector('.bar').click();
    return {
      heading: document.querySelector('h1').textContent,
      bars: document.querySelectorAll('.bar').length,
      clicked: document.querySelector('.bar').title,
    };
  });
  report(
    '4 (keeping effects)',
    kept.heading === 'Tickets closed this week' && kept.bars === 5 && !!kept.clicked && !rule[0] && rule[1] && rule[2],
    `mixed.html: asks heading/bar/chart = ${rule}; after editing the heading in place the chart still draws ${kept.bars} bars and answers a click`,
  );
  await before.close();
  await after.close();
}

async function check4() {
  const table = [];
  const wrong = [];
  const lab = await tools();
  for (const [name, [expected, copy]] of Object.entries(EXPECTED)) {
    try {
      const { seen, scriptsOffDiff } = await labelled(lab, name);
      kinds[name] = seen.kind;
      table.push({ fixture: name, expected, ...seen, scriptsOffDiff });
      wrong.push(...mislabelled(name, seen, expected, copy));
    } catch (e) {
      wrong.push(`${name}: ${e.message.split('\n')[0]}`);
    }
  }
  // Charts without a word in them, in a box a script fills and in a written drawing
  for (const [what, page] of Object.entries(WORDLESS)) {
    const url = serve('chart.html', await lab.evaluate((s) => window.kb.annotate(s), page));
    const on = await open(url);
    await on.evaluate(harness);
    const seen = await on.evaluate((source) => {
      const written = window.kb.written(source);
      const bar = document.querySelector('.bar, rect');
      return { kind: window.kb.kindOf(false, document, written), asks: window.kb.mustAsk(bar, written) };
    }, page);
    await on.close();
    if (seen.kind !== 'script-rendered' || !seen.asks) wrong.push(`${what}: ${seen.kind}, asks ${seen.asks}`);
  }
  fs.writeFileSync(path.join(OUT, 'labels.json'), JSON.stringify(table, null, 2));
  report(4, !wrong.length, `${table.length} of ${Object.keys(EXPECTED).length} fixtures labelled${failures(wrong)}`);

  await keepingEffects(lab);
  await lab.close();
}

const TRAP = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font:16px system-ui}
h1,button,a,#card{display:block;margin:20px;width:300px;height:40px}#card{background:#eef3ef}</style></head>
<body onpointerdown="fetch('/hit?body')">
<h1 onclick="fetch('/hit?click')" onmouseover="fetch('/hit?over')" ondblclick="fetch('/hit?dbl')">Press me</h1>
<div id="card" onmousedown="fetch('/hit?down')" onpointerup="fetch('/hit?up')">Card</div>
<button onfocus="fetch('/hit?focus')" onkeydown="fetch('/hit?key')">Button</button>
<a href="javascript:fetch('/hit?link')">Link</a>
<img src="/nothing.png" onerror="fetch('/hit?error')" alt="">
<script>
  for (const type of ['click', 'keydown', 'input', 'pointermove'])
    document.addEventListener(type, () => { window.ran = 1; fetch('/hit?listener-' + type); }, true);
  setInterval(() => fetch('/hit?timer'), 200);
</script></body></html>`;

async function check5() {
  made.set('/f/trap.html', TRAP);
  const live = await open(`${base}/f/trap.html`);
  hits = [];
  await live.click('h1');
  await live.waitForTimeout(500);
  const control = hits.length;
  await live.close();

  const page = await editor('trap.html', TRAP);
  hits = [];
  await page.mouse.click(...Object.values(middle(await screenBox(page, 'h1'))));
  const card = middle(await screenBox(page, '#card'));
  await drag(page, card, { x: card.x + 60, y: card.y + 30 });
  const heading = middle(await screenBox(page, 'h1'));
  await page.mouse.dblclick(heading.x, heading.y);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Typed by hand. ');
  await page.keyboard.insertText('Đăng nhập');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  const state = await page.evaluate(() => ({
    source: window.ed.history.source,
    heading: window.frameDoc().querySelector('h1').textContent,
    ran: window.frameDoc().defaultView.ran,
  }));
  await page.close();
  const typed = state.source.includes('>Typed by hand. Đăng nhập</h1>');
  const dragged = /id="card"[^>]*style="translate: 60px 30px"/.test(state.source);
  report(
    5,
    control > 0 && !hits.length && !state.ran && typed && dragged,
    `live page ran ${control} handler(s) on one click (control); edit mode ran ${hits.length} ${hits.slice(0, 3).join(' ')}; typed=${typed} dragged=${dragged}`,
  );
}

async function check6() {
  const wrong = [];
  const seen = [];
  const lab = await tools();
  for (const name of Object.keys(EXPECTED)) {
    if (kinds[name] === 'script-rendered') continue;
    try {
      const copy = await editCopy(name, read(name), lab);
      const live = await shot(copy.live, fileName(name, 'live'));
      const off = await open(copy.url, false);
      const diff = differs(live, await shot(off, fileName(name, 'edit-mode')));
      await off.close();
      await copy.live.close();
      seen.push(`${name} ${pct(diff)}`);
      if (diff >= 0.005) wrong.push(`${name} ${pct(diff)}`);
    } catch (e) {
      wrong.push(`${name}: ${e.message.split('\n')[0]}`);
    }
  }
  await lab.close();
  report(
    6,
    seen.length > 0 && !wrong.length,
    `${seen.length} static and runtime-styled: ${seen.join(', ')}${failures(wrong)}`,
  );
}

const SWATCHES = {
  plain: [255, 0, 0],
  scaled: [0, 0, 255],
  rotated: [255, 0, 255],
  inner: [0, 255, 255],
  deep: [255, 128, 0],
};
const GEOMETRY = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;height:1200px;background:#fff}div{box-sizing:border-box}
#plain{position:absolute;left:33px;top:131px;width:121px;height:47px;background:rgb(255,0,0)}
#s{position:absolute;left:200px;top:140px;transform:translate(13px,7px) scale(1.37);transform-origin:0 0}
#scaled{width:90px;height:40px;margin:11px;background:rgb(0,0,255)}
#r{position:absolute;left:470px;top:190px;transform:rotate(17deg)}
#rotated{width:110px;height:60px;background:rgb(255,0,255)}
#scroll{position:absolute;left:40px;top:250px;width:260px;height:150px;overflow:auto}
#tall{height:600px;padding:160px 25px 0}
#inner{width:101px;height:33px;background:rgb(0,255,255)}
#both{position:absolute;left:360px;top:320px;width:240px;height:160px;transform:scale(.8);overflow:auto}
#deep{margin:190px 0 200px 41px;width:77px;height:52px;background:rgb(255,128,0)}
</style></head><body>
<div id="plain"></div><div id="s"><div id="scaled"></div></div><div id="r"><div id="rotated"></div></div>
<div id="scroll"><div id="tall"><div id="inner"></div></div></div><div id="both"><div id="deep"></div></div>
</body></html>`;

/** The box around the pixels of one colour. */
function colourBox(png, [r, g, b]) {
  const p = pixels(png);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const i = (y * p.width + x) * p.channels;
      if (Math.abs(p.data[i] - r) < 100 && Math.abs(p.data[i + 1] - g) < 100 && Math.abs(p.data[i + 2] - b) < 100) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x + 1);
        y1 = Math.max(y1, y + 1);
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

async function check7() {
  const wrong = [];
  const worst = [];
  for (const zoom of [0.5, 1, 2]) {
    const page = await editor('geometry.html', GEOMETRY, { width: 700, height: 600, zoom });
    await page.evaluate(() => {
      const d = window.frameDoc();
      d.querySelector('#scroll').scrollTop = 87;
      d.querySelector('#both').scrollTop = 113;
      d.defaultView.scrollTo(0, 60);
    });
    let max = 0;
    for (const [id, colour] of Object.entries(SWATCHES)) {
      // What is on the screen, with no selection drawn, is the truth the box is compared with
      await page.evaluate(() => window.ed.select(null));
      const truth = colourBox(await page.screenshot(), colour);
      const b = await page.evaluate((id) => {
        window.ed.select(window.frameDoc().getElementById(id));
        const r = document.querySelector('#box').getBoundingClientRect();
        return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
      }, id);
      if (!truth) {
        wrong.push(`${id} not seen at ${zoom * 100}%`);
        continue;
      }
      const off = Math.max(...['x0', 'y0', 'x1', 'y1'].map((k) => Math.abs(b[k] - truth[k])));
      max = Math.max(max, off);
      if (off > 1) wrong.push(`${id} off by ${off.toFixed(2)} px at ${zoom * 100}%`);
    }
    fs.writeFileSync(path.join(OUT, `selection-${zoom * 100}.png`), await page.screenshot());
    worst.push(`${zoom * 100}%: ${max.toFixed(2)} px`);
    await page.close();
  }
  report(7, !wrong.length, `worst edge distance from what is on screen, ${worst.join(', ')}${failures(wrong)}`);
}

const LAYOUTS = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:10px;font:14px system-ui}section{margin:10px 0;gap:10px}div.i{background:#dce6df;height:40px;width:90px}
#row{display:flex}#column{display:flex;flex-direction:column;width:200px}#wrap{display:flex;flex-wrap:wrap;width:300px}
#grid{display:grid;grid-template-columns:repeat(3,90px)}#free{position:relative;padding:17px;transform:scale(1.25);transform-origin:0 0;width:300px}
#loose{margin:9px 0 0 23px;padding:6px;background:#fff1c2;width:120px}</style></head><body>
<section id="row"><div class="i">A</div><div class="i">B</div><div class="i">C</div></section>
<section id="column"><div class="i">A</div><div class="i">B</div><div class="i">C</div></section>
<section id="wrap"><div class="i">A</div><div class="i">B</div><div class="i">C</div><div class="i">D</div><div class="i">E</div></section>
<section id="grid"><div class="i">A</div><div class="i">B</div><div class="i">C</div><div class="i">D</div><div class="i">E</div></section>
<div id="free"><p>Before</p><div id="loose">Loose</div><p>After</p></div>
</body></html>`;

const RESIZE = `<!doctype html><style>body{margin:0}#b{position:absolute;left:200px;top:150px;width:200px;height:120px;background:#dce6df}</style><div id="b"></div>`;

const order = (page, id) =>
  page.evaluate((id) => Array.from(window.frameDoc().getElementById(id).children, (c) => c.textContent).join(''), id);

/** Drag items of flex and grid layouts, and see the new order live and after reloading. */
async function reorder(wrong, seen) {
  // Drag item `from` onto a side of item `to`
  const moves = [
    ['row', 1, 3, 'after', 'BCA'],
    ['row', 3, 1, 'before', 'CAB'],
    ['column', 1, 3, 'after', 'BCA'],
    ['column', 3, 1, 'before', 'CAB'],
    ['wrap', 1, 4, 'after', 'BCDAE'],
    ['wrap', 5, 2, 'before', 'AEBCD'],
    ['grid', 1, 5, 'after', 'BCDEA'],
    ['grid', 4, 2, 'before', 'ADBCE'],
  ];
  for (const [id, from, to, side, expected] of moves) {
    const page = await editor('layouts.html', LAYOUTS);
    const start = middle(await screenBox(page, `#${id} > :nth-child(${from})`));
    const t = await screenBox(page, `#${id} > :nth-child(${to})`);
    const share = side === 'after' ? 0.8 : 0.2;
    const end =
      id === 'column'
        ? { x: t.x + t.width / 2, y: t.y + t.height * share }
        : { x: t.x + t.width * share, y: t.y + t.height / 2 };
    await drag(page, start, end);
    const live = await order(page, id);
    const source = await page.evaluate(() => window.ed.history.source);
    await page.close();
    const reloaded = await editor('layouts.html', source);
    const after = await order(reloaded, id);
    await reloaded.close();
    seen.push(`${id} ${after}`);
    if (live !== expected || after !== expected)
      wrong.push(`${id}: live ${live}, reloaded ${after}, expected ${expected}`);
  }
}

async function check8() {
  const wrong = [];
  const seen = [];
  await reorder(wrong, seen);
  let worst = 0;
  for (const selector of ['#loose', '#row > :nth-child(2)', '#wrap > :nth-child(4)', '#grid > :nth-child(5)']) {
    const page = await editor('layouts.html', LAYOUTS);
    const before = await screenBox(page, selector);
    const kbId = await page.evaluate((s) => {
      const el = window.frameDoc().querySelector(s);
      window.ed.select(el);
      window.ed.detach();
      return el.dataset.kbId;
    }, selector);
    const source = await page.evaluate(() => window.ed.history.source);
    await page.close();
    const reloaded = await editor('layouts.html', source);
    const after = await screenBox(reloaded, `[data-kb-id="${kbId}"]`);
    const position = await reloaded.evaluate(
      (id) => window.frameDoc().querySelector(`[data-kb-id="${id}"]`).style.position,
      kbId,
    );
    await reloaded.close();
    const off = Math.max(...['x', 'y', 'width', 'height'].map((k) => Math.abs(after[k] - before[k])));
    worst = Math.max(worst, off);
    if (off > 1 || position !== 'absolute') wrong.push(`detach ${selector}: moved ${off.toFixed(2)} px, ${position}`);
  }
  // Resize by each corner: the opposite corner stays where it was, also after reloading, and twice in a row
  let resized = 0;
  for (const [handle, dx, dy, fixed] of [
    ['se', 30, 20, ['left', 'top']],
    ['nw', -30, -20, ['right', 'bottom']],
    ['ne', 30, -20, ['left', 'bottom']],
    ['sw', -30, 20, ['right', 'top']],
  ]) {
    const page = await editor('resize.html', RESIZE);
    const edge = (b, side) => ({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height })[side];
    const before = await screenBox(page, '#b');
    for (let time = 0; time < 2; time++) {
      await page.evaluate(() => window.ed.select(window.frameDoc().querySelector('#b')));
      const at = middle(await page.locator(`[data-handle="${handle}"]`).boundingBox());
      await drag(page, at, { x: at.x + dx, y: at.y + dy });
    }
    const source = await page.evaluate(() => window.ed.history.source);
    await page.close();
    const reloaded = await editor('resize.html', source);
    const after = await screenBox(reloaded, '#b');
    await reloaded.close();
    const off = Math.max(...fixed.map((side) => Math.abs(edge(after, side) - edge(before, side))));
    const grew = Math.abs(after.width - before.width - 60) <= 1 && Math.abs(after.height - before.height - 40) <= 1;
    resized = Math.max(resized, off);
    if (off > 1 || !grew) wrong.push(`resize ${handle}: the other corner moved ${off.toFixed(2)} px, grew ${grew}`);
  }
  wrong.push(...(await handSteps()));
  report(
    8,
    !wrong.length,
    `reorder ${seen.join(', ')}; detach worst ${worst.toFixed(2)} px; resize by four corners, far corner moved at most ${resized.toFixed(2)} px${failures(wrong)}`,
  );
}

const p95 = (list) => [...list].sort((a, b) => a - b)[Math.ceil(list.length * 0.95) - 1];

const TYPED = `<!doctype html><style>body{margin:20px}pre{width:300px}a{font:20px system-ui}
#r{display:flex;flex-direction:row-reverse;gap:8px;width:300px}#r div{width:60px;height:30px;background:#dce6df}
#p{width:200px;height:80px;padding:20px;border:4px solid #999;position:absolute;left:20px;top:260px}</style>
<pre>npm ci
npm test</pre><a href="#x">a link</a><section id="r"><div>A</div><div>B</div><div>C</div></section><div id="p">padded</div>`;

/** Not a new check: the hand steps a tester found broken, as part of check 8. */
async function handSteps() {
  const wrong = [];
  const page = await editor('typed.html', TYPED);
  const source = () => page.evaluate(() => window.ed.history.source);
  // Opening a text and leaving it changes nothing, and Escape drops what was typed
  for (const key of ['Enter', 'Escape']) {
    const pre = middle(await screenBox(page, 'pre'));
    await page.mouse.dblclick(pre.x, pre.y);
    if (key === 'Escape') await page.keyboard.type('zzz');
    await page.keyboard.press(key);
    if ((await source()) !== TYPED) wrong.push(`${key} on a multi-line text changed the page`);
  }
  // Typing into a text of several lines keeps its lines; undone here so the steps below start from the same page
  const lines = middle(await screenBox(page, 'pre'));
  await page.mouse.dblclick(lines.x, lines.y);
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' --ci');
  await page.keyboard.press('Enter');
  if (!(await source()).includes('<pre>npm ci\nnpm test --ci</pre>')) wrong.push('typing joined the lines of a text');
  await page.evaluate(() => window.ed.history.undo());
  await page.evaluate(() => (window.frameDoc().querySelector('pre').textContent = 'npm ci\nnpm test'));
  const link = await screenBox(page, 'a');
  await drag(page, middle(link), { x: middle(link).x + 400, y: middle(link).y });
  const moved = await screenBox(page, 'a');
  if (Math.abs(moved.x - link.x - 400) > 1 || Math.abs(moved.y - link.y) > 1) wrong.push('a link did not move');
  const c = middle(await screenBox(page, '#r > :nth-child(3)'));
  const a = await screenBox(page, '#r > :nth-child(1)');
  await drag(page, c, { x: a.x + a.width * 0.9, y: a.y + 10 });
  const order = await page.evaluate(() => window.frameDoc().querySelector('#r').textContent);
  if (order !== 'CAB') wrong.push(`row-reverse: dropping C at the right end gave ${order}`);
  const before = await screenBox(page, '#p');
  await page.evaluate(() => window.ed.select(window.frameDoc().querySelector('#p')));
  const se = middle(await page.locator('[data-handle="se"]').boundingBox());
  await drag(page, se, { x: se.x + 10, y: se.y + 10 });
  const after = await screenBox(page, '#p');
  if (Math.abs(after.width - before.width - 10) > 1 || Math.abs(after.height - before.height - 10) > 1)
    wrong.push(`resizing a padded box by 10 grew it by ${after.width - before.width}`);
  await page.close();
  return wrong;
}

async function check9() {
  const lab = await tools();
  const sizes = [];
  for (const name of Object.keys(EXPECTED)) {
    const n = await lab.evaluate((s) => window.kb.written(s).querySelectorAll('[data-kb-id]').length, read(name));
    sizes.push([n, name]);
  }
  await lab.close();
  sizes.sort((a, b) => b[0] - a[0]);
  const [elements, name] = sizes[0];
  const page = await editor(name, read(name), { width: 1280, height: 800 });
  // Something in view that dragging shifts (not a flex or grid child, which dragging reorders)
  const target = await page.evaluate(() => {
    const d = window.frameDoc();
    // A block of its own that dragging shifts, scrolled into view wherever it is in the page
    for (const el of d.body.querySelectorAll('[data-kb-id]')) {
      const style = d.defaultView.getComputedStyle(el);
      if (style.display === 'inline' || /flex|grid/.test(d.defaultView.getComputedStyle(el.parentElement).display))
        continue;
      const size = el.getBoundingClientRect();
      if (size.width < 40 || size.height < 16 || size.width > 900 || size.height > 500) continue;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      const hit = d.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      // The pointer lands on it, not on something inside it
      if (hit === el) return { id: el.dataset.kbId, x: r.x + r.width / 2 + 20, y: r.y + r.height / 2 + 20 };
    }
    return null;
  });
  if (!target) {
    report(9, false, `${name}: nothing to drag`);
    return page.close();
  }
  // The drag being timed has to move something
  const was = await screenBox(page, `[data-kb-id="${target.id}"]`);
  await drag(page, target, { x: target.x + 90, y: target.y + 60 }, 30);
  const now = await screenBox(page, `[data-kb-id="${target.id}"]`);
  const shifted = Math.abs(now.x - was.x - 90) <= 1 && Math.abs(now.y - was.y - 60) <= 1;
  await drag(page, { x: target.x + 90, y: target.y + 60 }, target, 30);
  for (let round = 0; round < 5; round++) {
    await drag(page, { x: target.x, y: target.y }, { x: target.x + 90, y: target.y + 60 }, 30);
    await drag(page, { x: target.x + 90, y: target.y + 60 }, { x: target.x, y: target.y }, 30);
  }
  const times = await page.evaluate(() => window.ed.times);
  // Each operation is timed several times and its median taken: one sample also measures a cold engine or a pause
  // for memory, and failed at random on a slow runner
  const each = await page.evaluate(() => {
    const d = window.frameDoc();
    const el = Array.from(d.body.querySelectorAll('div[data-kb-id]')).find(
      (e) => e.parentElement.localName === 'div' && 'kbId' in e.parentElement.dataset,
    );
    const rounds = Array.from({ length: 5 }, () => window.ed.timeOperations(el));
    const median = (name) => rounds.map((r) => r[name]).sort((a, b) => a - b)[2];
    return Object.fromEntries(Object.keys(rounds[0]).map((name) => [name, median(name)]));
  });
  await page.close();
  const move = times.drag.length ? p95(times.drag) : Number.NaN;
  const commit = times.commit.length ? Math.max(...times.commit) : Number.NaN;
  const slow = Object.values(each).filter((ms) => !Number.isFinite(ms) || ms >= 100);
  report(
    9,
    elements > 3000 &&
      times.drag.length >= 100 &&
      times.commit.length >= 5 &&
      move < 16 &&
      commit < 100 &&
      shifted &&
      Object.keys(each).length === 5 &&
      !slow.length,
    `${name} (${elements} elements, ${os.cpus().length} x ${os.cpus()[0].model.trim()}): moved=${shifted}, drag work p95 ${move.toFixed(1)} ms over ${times.drag.length} moves, slowest of ${times.commit.length} drag commits ${commit.toFixed(0)} ms; median of 5 of each: ${Object.entries(
      each,
    )
      .map(([name, ms]) => `${name} ${ms.toFixed(0)} ms`)
      .join(', ')}`,
  );
}

async function check10() {
  const lab = await tools();
  const source = read('kb-edits.html');
  const out = await lab.evaluate((source) => {
    const c = window.kb.moveKbEdits(source);
    return c.edits.reduce((s, e) => s.slice(0, e.at) + e.insert + s.slice(e.at + e.remove.length), source);
  }, source);
  await lab.close();
  const before = await open(serve('kb-edits.html', source), false);
  const after = await open(serve('kb-edits.html', out), false);
  const diff = differs(await shot(before, 'kb-edits.before.png'), await shot(after, 'kb-edits.after.png'));
  // The rule kept for hovering still works
  const hover = [];
  for (const page of [before, after]) {
    // a page behind another may draw no frames, and a hover waits for one
    await page.bringToFront();
    await page.hover('button');
    hover.push((await page.screenshot()).toString('base64'));
  }
  await before.close();
  await after.close();
  fs.writeFileSync(path.join(OUT, 'kb-edits.after.html'), out);
  const moved = !out.includes('<style data-kb-edits>') && out.includes('font-size: 28px !important');
  const hoverSame = differs(Buffer.from(hover[0], 'base64'), Buffer.from(hover[1], 'base64'));
  report(
    10,
    moved && diff <= 0.00001 && hoverSame <= 0.00001,
    `difference ${pct(diff)}, while hovering ${pct(hoverSame)}; old block gone: ${moved}`,
  );
}

/** How many clearly different colours an area of a picture holds. */
function colours(png, area) {
  const p = pixels(png);
  const seen = new Set();
  for (let y = area.y; y < area.y + area.height; y += 3) {
    for (let x = area.x; x < area.x + area.width; x += 3) {
      const i = (y * p.width + x) * p.channels;
      seen.add(`${p.data[i] >> 5},${p.data[i + 1] >> 5},${p.data[i + 2] >> 5}`);
    }
  }
  return seen.size;
}

/** Replace the page as the editor will, change a part a script had made, reload it, and undo both. */
async function editAndUndo(source, converted, name) {
  const lab = await tools();
  const made = await lab.evaluate(
    ({ source, converted }) => {
      const history = new window.kb.History(source);
      history.push({ edits: [{ at: 0, remove: source, insert: converted }], live: [] });
      const page = window.kb.written(converted);
      const part = page.querySelector('.bar, #root h1, canvas, img');
      history.push(window.kb.setStyle(converted, Number(part.dataset.kbId), 'outline', '3px solid rgb(1, 2, 3)'));
      const edited = history.source;
      while (history.undo());
      return { edited, restored: history.source };
    },
    { source, converted },
  );
  await lab.close();
  const changed = await open(serve(name, made.edited));
  const outlined = await changed.evaluate(
    () => Array.from(document.querySelectorAll('*')).filter((e) => e.style.outlineStyle === 'solid').length,
  );
  await changed.close();
  return { outlined, restored: made.restored };
}

/** Turn one script-rendered fixture into plain HTML and hold it to its picture, its components and its undo. */
async function converts(name, wrong, seen) {
  const source = read(name);
  const live = await open(serve(name, source));
  await live.evaluate(harness);
  const before = await shot(live, fileName(name, 'drawn.before'));
  const drawing = await live.evaluate(() => {
    const r = document.querySelector('canvas')?.getBoundingClientRect();
    return r && { x: Math.round(r.x), y: Math.round(r.y), width: Math.floor(r.width), height: Math.floor(r.height) };
  });
  let converted = await live.evaluate(() => window.kb.freeze(document, { mode: 'convert' }));
  await live.close();
  if (source.includes('data-kb-ds')) converted = injectDesignSystem(converted);
  fs.writeFileSync(path.join(OUT, fileName(name, 'converted').replace(/png$/, 'html')), converted);
  const page = await open(serve(name, converted));
  const after = await shot(page, fileName(name, 'drawn.after'));
  const look = await page.evaluate(() => ({
    scripts: document.querySelectorAll('script:not([data-kb-ds])').length,
    components: Array.from(document.querySelectorAll('ds-card, ds-button')).map((e) => !!e.shadowRoot),
  }));
  await page.close();
  const diff = differs(before, after);
  const inDrawing = drawing ? differs(before, after, drawing) : 0;
  const { outlined, restored } = await editAndUndo(source, converted, name);
  const bytes = Buffer.from(restored).equals(Buffer.from(source));
  if (outlined !== 1) wrong.push(`${name}: the changed part does not show after reloading`);
  if (drawing && colours(before, drawing) < 4) wrong.push(`${name}: the drawing is blank`);
  const alone = drawing ? ` (the drawing alone ${pct(inDrawing)})` : '';
  seen.push(`${name} ${pct(diff)}${alone}`);
  if (diff >= 0.01 || inDrawing >= 0.01) wrong.push(`${name} looks different`);
  if (look.scripts) wrong.push(`${name} still has ${look.scripts} script(s)`);
  if (source.includes('data-kb-ds') && (!look.components.length || look.components.includes(false)))
    wrong.push(`${name} lost its components`);
  if (!bytes) wrong.push(`${name} did not restore`);
}

async function check11() {
  const wrong = [];
  const seen = [];
  // Without 3D the drawing is blank before and after, which would prove nothing
  const probe = await open(`${base}/harness.html`);
  if (!(await probe.evaluate(() => !!document.createElement('canvas').getContext('webgl'))))
    wrong.push('this browser cannot draw 3D here, so webgl.html was not really checked');
  await probe.close();
  for (const name of Object.keys(EXPECTED).filter((n) => kinds[n] === 'script-rendered')) {
    try {
      await converts(name, wrong, seen);
    } catch (e) {
      wrong.push(`${name}: ${e.message.split('\n')[0]}`);
    }
  }
  report(11, seen.length === 4 && !wrong.length, `${seen.join(', ')}${failures(wrong)}`);
}

/** Not a check: the picture for "can a selection become a component, and what can differ per copy?". */
async function componentExample() {
  const lab = await tools();
  const html = await lab.evaluate(() => {
    const d = new DOMParser().parseFromString('<div class="note"><b>Monday</b><p>Plan the week</p></div>', 'text/html');
    const css =
      '.note{display:inline-block;width:200px;padding:16px;margin:8px;border-radius:10px;background:#fff1c2;font-family:system-ui}';
    const { component, instance } = window.kb.toComponent(d.body.firstElementChild, 'ds-note', css);
    const second = instance.replace('Monday', 'Friday').replace('Plan the week', 'Ship it');
    const script = `for (const t of [${JSON.stringify(component)}]) customElements.define(t.tag, class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<style>' + t.css + '</style>' + t.html; } });`;
    return `<!doctype html><meta charset="utf-8"><style>p{color:red}</style><body>${instance}${second}<script>${script}</script>`;
  });
  await lab.close();
  const page = await open(serve('component.html', html));
  await page.setViewportSize({ width: 540, height: 180 });
  fs.writeFileSync(path.join(OUT, 'component.png'), await page.screenshot());
  console.log(
    `        component example: ${await page.evaluate(() => Array.from(document.querySelectorAll('ds-note'), (n) => n.textContent).join(' | '))}`,
  );
  await page.close();
}

// ---- Run ----

async function bundle() {
  const { build } = await import('vite');
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: path.join(HERE, 'harness.ts'), formats: ['iife'], name: 'kbSpike' },
    },
  });
  return (Array.isArray(out) ? out[0] : out).output[0].code;
}

harness = await bundle();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
base = `http://127.0.0.1:${server.address().port}`;
try {
  // Firefox draws no 3D on a machine without a graphics card unless told to; --headed (under xvfb) helps it too
  browser = await playwright()[browserName].launch({
    headless: !args.includes('--headed'),
    ...(browserName === 'firefox' ? { firefoxUserPrefs: { 'webgl.force-enabled': true } } : {}),
  });
} catch (e) {
  console.error(`${browserName} could not be started: ${e.message.split('\n')[0]}`);
  process.exit(2);
}
console.log(`${browserName} ${browser.version()}; pictures in ${OUT}`);
for (const [name, check] of [
  [4, check4],
  [5, check5],
  [6, check6],
  [7, check7],
  [8, check8],
  [9, check9],
  [10, check10],
  [11, check11],
]) {
  if (shard && SECOND.has(name) !== (shard === '2')) continue;
  try {
    await check();
  } catch (e) {
    report(name, false, e.stack.split('\n').slice(0, 12).join(' | '));
  }
}
if (shard !== '2') await componentExample().catch((e) => report('component example', false, e.message));
if (errors.length) console.log(`page errors seen: ${[...new Set(errors)].slice(0, 6).join(' | ')}`);
await browser.close();
server.close();
process.exitCode = results.every(Boolean) ? 0 : 1;
