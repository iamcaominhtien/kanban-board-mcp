// Writes, renders and checks the seven boards of Board AI.
// Run: node design/board-ai/export.mjs           (writes ../source/, ../images/board-ai/ and the rows in ../MANIFEST.json)
//      node design/board-ai/export.mjs --check   (changes nothing; exit 1 and one line per problem)
// Rendering needs Playwright on NODE_PATH and network access for Google Fonts; --check needs neither.
// CANVAS_VERSION=<version> records the canvas version the boards were published in.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BOARDS, write } from './boards.mjs';

const design = fileURLToPath(new URL('..', import.meta.url));
const manifestPath = `${design}MANIFEST.json`;
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const WIDTH = 1280;
const sourceOf = (name) => `${design}source/${name}.dc.html`;
const pictureOf = (name) => `${design}images/board-ai/${name}.webp`;
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Returns one line for each thing that does not fit together. */
function check() {
  const support = readFileSync(`${design}source/support.js`, 'utf8');
  return BOARDS.flatMap(([name]) => {
    const row = manifest.files[`${name}.dc.html`];
    if (!row) return [`${name}: no row in MANIFEST.json`];
    if (!existsSync(sourceOf(name)) || !existsSync(pictureOf(name))) return [`${name}: the source or the picture is missing`];
    const problems = [];
    if (row.sha256 !== sha256(sourceOf(name))) problems.push(`${name}: the source differs from MANIFEST.json`);
    if (row.image_sha256 !== sha256(pictureOf(name))) problems.push(`${name}: the picture differs from MANIFEST.json`);
    if (!row.canvas_version) problems.push(`${name}: the row has no canvas_version`);
    for (const [, id] of readFileSync(sourceOf(name), 'utf8').matchAll(/_blob\/([0-9a-f]{32})/g)) {
      const still = support.match(new RegExp(`'${id}': '([^']+)'`))?.[1];
      if (!still || !existsSync(`${design}images/home/art/${still}`)) problems.push(`${name}: no still frame for ${id}`);
    }
    return problems;
  });
}

/** Opens a board and returns its page, its height and what went wrong. */
async function open(browser, name, height) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height }, deviceScaleFactor: 2 });
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(pathToFileURL(sourceOf(name)).href, { waitUntil: 'networkidle' });
  const state = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
    return {
      height: Math.ceil(document.querySelector('.bai').getBoundingClientRect().height),
      width: document.documentElement.scrollWidth,
      fonts: [...document.fonts].filter((font) => font.status === 'loaded').length,
      broken: [...document.images].filter((image) => !image.naturalWidth).length,
    };
  });
  if (state.broken) problems.push(`${state.broken} pictures are missing`);
  if (state.width !== WIDTH) problems.push(`is ${state.width} px wide`);
  if (!state.fonts) problems.push('the fonts did not load');
  return { page, height: state.height, problems };
}

/** Turns a PNG into a WebP with the browser, so that no image tool is needed. */
const toWebp = (encoder, png) => encoder.evaluate(async (data) => {
  const image = new Image();
  image.src = `data:image/png;base64,${data}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d').drawImage(image, 0, 0);
  return canvas.toDataURL('image/webp', 0.6).split(',')[1];
}, png.toString('base64'));

async function render() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  const failed = [];
  try {
    write();
    const heights = Object.fromEntries(await Promise.all(BOARDS.map(async ([name]) => {
      const { page, height } = await open(browser, name, 800);
      await page.close();
      return [name, height];
    })));
    write(heights);
    mkdirSync(`${design}images/board-ai`, { recursive: true });
    const encoder = await browser.newPage();
    for (const [name, title] of BOARDS) {
      const { page, height, problems } = await open(browser, name, heights[name]);
      if (height !== heights[name]) problems.push(`is ${height} px high, not ${heights[name]}`);
      writeFileSync(pictureOf(name), Buffer.from(await toWebp(encoder, await page.screenshot()), 'base64'));
      await page.close();
      failed.push(...problems.map((problem) => `${name}: ${problem}`));
      const key = `${name}.dc.html`;
      manifest.files[key] = {
        title, page: 'board_ai', w: WIDTH, h: heights[name],
        canvas_version: process.env.CANVAS_VERSION ?? manifest.files[key]?.canvas_version ?? '',
        bytes: readFileSync(sourceOf(name)).length, sha256: sha256(sourceOf(name)), image_sha256: sha256(pictureOf(name)),
      };
      console.log(name, WIDTH, heights[name]);
    }
  } finally {
    await browser.close();
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return failed;
}

const problems = process.argv.includes('--check') ? [] : await render();
problems.push(...check());
problems.forEach((problem) => console.error(problem));
if (!problems.length) console.log(`${BOARDS.length} boards agree with their pictures and MANIFEST.json`);
process.exit(problems.length ? 1 : 0);
