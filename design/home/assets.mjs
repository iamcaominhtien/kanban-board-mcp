// The check behind `node design/home/check.mjs --assets`: the files Home ships in ui/src/home/assets/.
// Needs Playwright on NODE_PATH: Chromium decodes the pictures and measures the colours.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const home = fileURLToPath(new URL('.', import.meta.url));
const assets = fileURLToPath(new URL('../../ui/src/home/assets/', import.meta.url));

const LIMIT = 14_000_000;
const SIZE = 320;
const FRAMES = { work: 16, ask: 16, done: 16, rest: 8, stuck: 8 };
const PAINTINGS = { '16x10': [2880, 1800], '16x9': [3840, 2160], '21x9': [3440, 1440], '9x16': [1440, 2560] };
const TEAMS = ['#1B7A45', '#4F46C8', '#B8327A', '#4A5878'];
const CONTRAST = 4.5;
// The alpha of the mask (of 255) on each part that takes the team colour, as vox6.py sets it: the board at 84% on
// every role; the badge on the DevOps helmet; the flag, head, hands and feet of the lead.
const BOARD = 214;
const PARTS = { ops: [BOARD, 179], lead: [BOARD, 189, 179, 166, 107] };
const MAX_STRIPS = 6;

const problems = [];

/** The bytes of one asset as a data: URL, or null when it is missing (which is recorded). */
function picture(path) {
  if (existsSync(assets + path)) return `data:image/webp;base64,${readFileSync(assets + path).toString('base64')}`;
  problems.push(`${path}: missing`);
  return null;
}

/** Runs in the page: the size of a picture, or null when the file is not one. */
async function measure(url) {
  try {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    return [bitmap.width, bitmap.height];
  } catch {
    return null;
  }
}

/** Runs in the page: the alphas of `parts` that the first frame of a mask does not hold on at least 300 pixels. */
async function missingShares({ mask, parts }) {
  const bitmap = await createImageBitmap(await (await fetch(mask)).blob(), 0, 0, 320, 320);
  const context = new OffscreenCanvas(320, 320).getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, 320, 320);
  return parts.filter((alpha) => {
    let found = 0;
    for (let at = 3; at < data.length; at += 4) if (Math.abs(data[at] - alpha) <= 3) found += 1;
    return found < 300;
  });
}

/** Runs in the page: what is wrong with a pair of sheets, apart from their size. */
async function inspectPair({ art, mask, frames }) {
  const load = async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return context;
  };
  const [a, m] = [await load(art), await load(mask)];
  const found = [];
  for (let frame = 0; frame < frames; frame += 1) {
    const artData = a.getImageData(frame * 320, 0, 320, 320).data;
    const maskData = m.getImageData(frame * 320, 0, 320, 320).data;
    let drawn = 0;
    let painted = 0;
    let outside = 0;
    for (let at = 3; at < artData.length; at += 4) {
      if (artData[at] > 128) drawn += 1;
      if (maskData[at] > 128) painted += 1;
      if (maskData[at] > 128 && artData[at] < 32) outside += 1;
    }
    if (!drawn) found.push(`frame ${frame} of the art is empty`);
    if (!painted) found.push(`frame ${frame} of the mask paints nothing`);
    if (painted > drawn * 0.7 || outside > 200) found.push(`frame ${frame} of the mask paints what the art does not draw`);
  }
  return found;
}

/**
 * Runs in the page: paints one frame the way the app does (team colour through the mask, multiply) and returns
 * the WCAG contrast of the white letters against the board behind them, for each colour.
 */
async function contrastOf({ art, mask, colours, plate }) {
  const load = async (url) => createImageBitmap(await (await fetch(url)).blob(), 0, 0, 320, 320);
  const [a, m] = [await load(art), await load(mask)];
  const read = (bitmap) => {
    const context = new OffscreenCanvas(320, 320).getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, 320, 320).data;
  };
  const artData = read(a);
  const maskData = read(m);
  const linear = (value) => (value <= 10 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const light = (data, at) => 0.2126 * linear(data[at]) + 0.7152 * linear(data[at + 1]) + 0.0722 * linear(data[at + 2]);
  // the letters are what the mask leaves out in a row, between two parts of the board
  const isBoard = (at) => Math.abs(maskData[at + 3] - plate) <= 3;
  const letters = [];
  for (let y = 0; y < 320; y += 1) {
    const board = [];
    for (let x = 0; x < 320; x += 1) if (isBoard((y * 320 + x) * 4)) board.push(x);
    for (let x = board[0]; x < board.at(-1); x += 1) {
      const at = (y * 320 + x) * 4;
      if (maskData[at + 3] < 5 && artData[at + 3] === 255 && light(artData, at) > 0.6) letters.push([x, y]);
    }
  }
  if (letters.length < 100) return null;
  const median = (values) => values.sort((x, y) => x - y)[values.length >> 1];
  const xs = letters.map(([x]) => x);
  const ys = letters.map(([, y]) => y);
  const white = median(letters.map(([x, y]) => light(artData, (y * 320 + x) * 4)));
  return colours.map((colour) => {
    const team = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
    const board = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) {
        const at = (y * 320 + x) * 4;
        const share = maskData[at + 3] / 255;
        if (isBoard(at)) board.push(light([0, 1, 2].map((c) => artData[at + c] * (1 - share + (share * team[c]) / 255)), 0));
      }
    }
    return (white + 0.05) / (median(board) + 0.05);
  });
}

async function checkCharacters(page, roles) {
  const worst = TEAMS.map(() => ({ ratio: Infinity, role: '' }));
  const wanted = new Set();
  for (const role of roles) {
    for (const [state, frames] of Object.entries(FRAMES)) {
      const pair = {};
      for (const kind of ['art', 'mask']) {
        const file = `${role}_${state}_${kind}.webp`;
        wanted.add(file);
        pair[kind] = picture(`characters/${file}`);
        if (!pair[kind]) continue;
        const size = await page.evaluate(measure, pair[kind]);
        if (size?.[0] !== frames * SIZE || size?.[1] !== SIZE) {
          problems.push(`characters/${file}: is ${size ? size.join(' x ') : 'not a picture'}, not ${frames * SIZE} x ${SIZE} (${frames} frames)`);
          pair[kind] = null;
        }
      }
      if (!pair.art || !pair.mask) continue;
      for (const found of await page.evaluate(inspectPair, { ...pair, frames })) problems.push(`characters/${role}_${state}: ${found}`);
      if (state !== 'work') continue;
      const parts = PARTS[role] ?? [BOARD];
      for (const alpha of await page.evaluate(missingShares, { mask: pair.mask, parts })) {
        problems.push(`characters/${role}_${state}: no part of the mask has alpha ${alpha}, so it lacks a part in the team colour`);
      }
      const ratios = await page.evaluate(contrastOf, { ...pair, colours: TEAMS, plate: BOARD });
      if (!ratios) problems.push(`characters/${role}_${state}: no white letters found on the board`);
      ratios?.forEach((ratio, at) => {
        if (ratio < worst[at].ratio) worst[at] = { ratio, role };
      });
    }
  }
  return { wanted, worst };
}

/** Each place of a ratio names a strip and lies on its still, and the json gives the still's own size. */
function checkPlaces(ratio, entry, strips) {
  if (!entry) return;
  const [width, height] = PAINTINGS[ratio];
  const say = (what) => problems.push(`paintings/starry-night.json: ${ratio} ${what}`);
  if (entry.width !== width || entry.height !== height) say(`says ${entry.width} x ${entry.height}, not ${width} x ${height}`);
  for (const { strip, x, y, size } of entry.places ?? []) {
    if (!strips[strip]) say(`places an unknown strip ${strip}`);
    const onStill = size > 0 && x < width && y < height && x + size > 0 && y + size > 0;
    if (!onStill) say(`places ${strip} off the still (x ${x}, y ${y}, size ${size})`);
  }
}

async function checkPaintings(page) {
  let data;
  try {
    data = JSON.parse(readFileSync(`${assets}paintings/starry-night.json`, 'utf8'));
  } catch (error) {
    problems.push(`paintings/starry-night.json: cannot be read: ${error.message}`);
    return;
  }
  const wanted = new Set(['starry-night.json']);
  const sized = async (file, width, height) => {
    wanted.add(file);
    const url = picture(`paintings/${file}`);
    const size = url && (await page.evaluate(measure, url));
    if (url && (size?.[0] !== width || size?.[1] !== height)) {
      problems.push(`paintings/${file}: is ${size ? size.join(' x ') : 'not a picture'}, not ${width} x ${height}`);
    }
  };
  if (!data.strips || !data.ratios || !data.loop?.frames || !data.loop.ms) {
    problems.push('paintings/starry-night.json: needs loop.frames, loop.ms, strips and ratios');
    return;
  }
  const strips = Object.entries(data.strips);
  if (strips.length > MAX_STRIPS) problems.push(`paintings/starry-night.json: ${strips.length} strips, at most ${MAX_STRIPS}`);
  for (const [, strip] of strips) await sized(strip.file, strip.frameSize * data.loop.frames, strip.frameSize);
  for (const [ratio, [width, height]] of Object.entries(PAINTINGS)) {
    await sized(`starry-night-${ratio}.webp`, width, height);
    const places = data.ratios[ratio]?.places ?? [];
    if (!places.length) problems.push(`paintings/starry-night.json: ${ratio} places no strip`);
    checkPlaces(ratio, data.ratios[ratio], data.strips);
  }
  for (const file of readdirSync(`${assets}paintings`)) {
    if (!wanted.has(file)) problems.push(`paintings/${file}: starry-night.json does not name it`);
  }
}

/** The bytes of a folder and everything in it. */
function weigh(folder) {
  return readdirSync(folder, { withFileTypes: true }).reduce(
    (total, entry) => total + (entry.isDirectory() ? weigh(`${folder}/${entry.name}`) : statSync(`${folder}/${entry.name}`).size),
    0,
  );
}

/** Checks the assets and prints what it found; returns the exit code. */
export async function checkAssets() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('--assets needs Playwright: npm install -g playwright, then set NODE_PATH to `npm root -g`.');
    return 1;
  }
  if (!existsSync(assets)) {
    console.error('ui/src/home/assets/: missing');
    return 1;
  }
  let roles;
  try {
    roles = Object.keys(JSON.parse(readFileSync(`${home}characters/roles.json`, 'utf8')));
  } catch (error) {
    console.error(`design/home/characters/roles.json: cannot be read: ${error.message}`);
    return 1;
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const { wanted, worst } = await checkCharacters(page, roles);
    for (const file of existsSync(`${assets}characters`) ? readdirSync(`${assets}characters`) : []) {
      if (!wanted.has(file)) problems.push(`characters/${file}: no role and state has this name`);
    }
    await checkPaintings(page).catch((error) => problems.push(`paintings/starry-night.json: not the shape the app reads: ${error.message}`));
    worst.forEach(({ ratio, role }, at) => {
      if (!role) return;
      console.log(`white letters on ${TEAMS[at]}: ${ratio.toFixed(1)}:1 at least (work, first frame; worst: ${role})`);
      if (ratio < CONTRAST) problems.push(`characters/${role}: white letters on ${TEAMS[at]} are ${ratio.toFixed(1)}:1, under ${CONTRAST}:1`);
    });
  } finally {
    await browser.close();
  }
  const total = weigh(assets);
  if (total > LIMIT) problems.push(`ui/src/home/assets/: ${total} bytes, over the ${LIMIT} allowed`);
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error('Restore what is named from git; the characters can also be rendered again (design/home/characters/README.md).');
    return 1;
  }
  console.log(`${roles.length * Object.keys(FRAMES).length} character pairs, ${Object.keys(PAINTINGS).length} paintings; ${total} of ${LIMIT} bytes.`);
  return 0;
}
