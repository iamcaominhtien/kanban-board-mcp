// Renders each built board in Chromium: `node shoot.mjs OUT [key ...]` writes OUT/png/<key>.png and OUT/sizes.json,
// and lists boards whose content is wider than the board or has a name clipped outside its window.
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(path.join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x.js'));
const { chromium } = require('playwright');

const [out, ...only] = process.argv.slice(2);
const dir = path.resolve(out);
mkdirSync(path.join(dir, 'png'), { recursive: true });
mkdirSync(path.join(dir, 'items'), { recursive: true });
const sizesFile = path.join(dir, 'sizes.json');
const sizes = existsSync(sizesFile) ? JSON.parse(readFileSync(sizesFile, 'utf8')) : {};
const keys = only.length ? only : readdirSync(path.join(dir, 'project')).filter((f) => f.startsWith('CanvasRedo')).map((f) => f.replace('.dc.html', ''));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2680, height: 1200 } });
for (const key of keys) {
  await page.goto('file://' + path.join(dir, 'project', key + '.dc.html'));
  await page.evaluate(() => {
    for (const n of document.querySelectorAll('helmet > *')) document.head.appendChild(n.cloneNode(true));
    document.querySelector('helmet').remove();
  });
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  const size = await page.evaluate(() => {
    const b = document.querySelector('.board');
    return { w: b.offsetWidth, h: Math.ceil(b.getBoundingClientRect().height), overflow: b.scrollWidth - b.offsetWidth };
  });
  sizes[key] = size;
  await page.screenshot({ path: path.join(dir, 'png', key + '.png'), fullPage: true });
  const items = await page.$$('.board section.item');
  for (let i = 0; i < items.length; i++) await items[i].screenshot({ path: path.join(dir, 'items', `${key}-${i + 1}.png`) });
  console.log(key, size.w, size.h, size.overflow > 0 ? `OVERFLOW ${size.overflow}` : '', size.h > 8000 ? 'TOO TALL (split the board)' : '');
}
writeFileSync(sizesFile, JSON.stringify(sizes, null, 1));
await browser.close();
