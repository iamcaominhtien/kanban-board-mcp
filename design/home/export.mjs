// Renders the Home boards from design/source/ into design/images/home/<Name>.webp at 2x.
// Run: node design/home/export.mjs [Name ...]   (no name: all boards). Needs Playwright on NODE_PATH and
// network access for Google Fonts. Then: node design/home/check.mjs --write
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BOARDS } from './boards.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const design = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(design + 'MANIFEST.json', 'utf8'));
const QUALITY = Number(process.env.QUALITY || 0.03);

const only = process.argv.slice(2);
const unknown = only.filter((name) => !BOARDS.includes(name));
if (unknown.length) {
  console.error(`Unknown board: ${unknown.join(', ')}. The names are in boards.mjs.`);
  process.exit(1);
}
const todo = BOARDS.filter((name) => !only.length || only.includes(name));
const browser = await chromium.launch();
const encoder = await browser.newPage();
let failed = 0;

async function shoot(name) {
  const row = manifest.files[`${name}.dc.html`];
  const page = await browser.newPage({ viewport: { width: row.w, height: row.h }, deviceScaleFactor: 2 });
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if ((message.type() === 'error' && !message.text().includes('ERR_FILE_NOT_FOUND')) || message.text().startsWith('board ')) problems.push(message.text());
  });
  // The browser asks for /_blob/ pictures once before support.js swaps them; `broken` covers real misses.
  page.on('requestfailed', (request) => {
    if (!request.url().startsWith('file:///_blob/')) problems.push(`failed: ${request.url().slice(0, 100)}`);
  });
  await page.goto(pathToFileURL(`${design}source/${name}.dc.html`).href, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  });
  await page.waitForTimeout(900);
  const state = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    width: document.documentElement.scrollWidth,
    fonts: [...document.fonts].filter((font) => font.status === 'loaded').length,
    broken: [...document.images].filter((image) => !image.naturalWidth).map((image) => image.src.slice(-60)),
    holes: document.body.innerText.includes('{{') || !!document.querySelector('x-dc'),
  }));
  const png = await page.screenshot({ animations: 'disabled' });
  await page.close();
  const webp = await encoder.evaluate(async ([data, quality]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', quality).split(',')[1];
  }, [png.toString('base64'), QUALITY]);
  writeFileSync(`${design}images/home/${name}.webp`, Buffer.from(webp, 'base64'));
  if (state.broken.length || state.holes || problems.length) failed += 1;
  console.log(name, row.w, row.h, JSON.stringify(state), [...new Set(problems)].slice(0, 5).join(' | '));
}

await Promise.all([1, 2, 3, 4].map(async () => {
  let name;
  while ((name = todo.shift())) await shoot(name);
}));
await browser.close();
process.exit(failed ? 1 : 0);
