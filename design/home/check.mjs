// Checks that each Home board has its source, its 2x picture and a matching row in design/MANIFEST.json.
// Run: node design/home/check.mjs            (exit 1 and one line per problem)
//      node design/home/check.mjs --write    (first write the hashes and sizes into the manifest, then check)
//      node design/home/check.mjs --assets   (instead: the files Home ships in ui/src/home/assets/, see assets.mjs)
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOARDS, PAGES } from './boards.mjs';

if (process.argv.includes('--assets')) {
  const { checkAssets } = await import('./assets.mjs');
  process.exit(await checkAssets());
}
const design = fileURLToPath(new URL('..', import.meta.url));
const manifestPath = `${design}MANIFEST.json`;
let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (error) {
  console.error(`MANIFEST.json cannot be read: ${error.message}`);
  process.exit(1);
}
const write = process.argv.includes('--write');
const BOARD_COUNT = 70;
const problems = [];
const warnings = [];
const pageOf = new Map(Object.entries(PAGES).flatMap(([page, names]) => names.map((name) => [name, page])));

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Returns [width, height] of a whole WebP file, or null when it is not one or is cut off. */
function webpSize(data) {
  if (data.length < 30 || data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP') return null;
  if (data.readUInt32LE(4) + 8 !== data.length) return null;
  const kind = data.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') {
    const bits = data.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  return null;
}

/** Reads one file of a board, or records that it is missing. */
function read(path) {
  if (existsSync(design + path)) return readFileSync(design + path);
  problems.push(`${path}: missing`);
  return null;
}

function checkBoard(name) {
  const key = `${name}.dc.html`;
  const source = read(`source/${key}`);
  const picture = read(`images/home/${name}.webp`);
  const row = manifest.files[key];
  if (!row) {
    problems.push(`${key}: no row in MANIFEST.json. Add one with title, page, w, h and canvas_version; --write fills the rest`);
    return;
  }
  if (!row.canvas_version) problems.push(`${key}: the row has no canvas_version`);
  if (row.page !== pageOf.get(name)) problems.push(`${key}: the row says page ${row.page}, boards.mjs says ${pageOf.get(name)}`);
  const whole = source?.includes('</x-dc>') && source.includes('</html>');
  if (source && !whole) problems.push(`source/${key}: empty or cut off`);
  if (write && whole && picture && webpSize(picture)) {
    if (row.sha256 && row.sha256 !== sha256(source) && row.image_sha256 === sha256(picture)) {
      warnings.push(`${key}: the source changed but its picture did not. Render it: node design/home/export.mjs ${name}`);
    }
    Object.assign(row, { bytes: source.length, sha256: sha256(source), image_sha256: sha256(picture) });
  }
  if (source) {
    if (row.sha256 !== sha256(source)) problems.push(`source/${key}: sha256 differs from MANIFEST.json`);
    if (row.bytes !== source.length) problems.push(`source/${key}: size differs from MANIFEST.json`);
    checkBlobs(key, source.toString());
  }
  if (!picture) return;
  if (row.image_sha256 !== sha256(picture)) problems.push(`images/home/${name}.webp: sha256 differs from MANIFEST.json`);
  const size = webpSize(picture);
  if (size?.[0] !== row.w * 2 || size?.[1] !== row.h * 2) {
    problems.push(`images/home/${name}.webp: is ${size ? size.join(' x ') : 'not a WebP'}, not 2 x ${row.w} x ${row.h}`);
  }
}

/** Records each canvas picture of a board that support.js has no still frame for. */
function checkBlobs(key, source) {
  for (const id of new Set(source.match(/(?<=\/_blob\/)[0-9a-f]{32}/g))) {
    if (!frames.has(id)) problems.push(`source/${key}: support.js has no picture for /_blob/${id}`);
  }
}

/** The pictures the boards show are still frames that support.js looks up by their canvas id. */
function checkArt() {
  if (!frames.size) problems.push('source/support.js: lists no still frame');
  for (const file of frames.values()) {
    const frame = read(`images/home/art/${file}`);
    if (frame && !webpSize(frame)) problems.push(`images/home/art/${file}: not a WebP picture`);
  }
}

if (BOARDS.length !== BOARD_COUNT || new Set(BOARDS).size !== BOARD_COUNT) {
  problems.push(`boards.mjs: ${new Set(BOARDS).size} different boards, not ${BOARD_COUNT}`);
}
/** A file in the pictures' folders that no board owns is a leftover, or a board missing from boards.mjs. */
function checkStrays() {
  const list = (folder) => (existsSync(design + folder) ? readdirSync(design + folder) : []);
  const pictures = new Set(['art', ...BOARDS.map((name) => `${name}.webp`)]);
  const stills = new Set(frames.values());
  for (const file of list('images/home').filter((entry) => !pictures.has(entry))) {
    problems.push(`images/home/${file}: no board has this name`);
  }
  for (const file of list('images/home/art').filter((entry) => !stills.has(entry))) {
    problems.push(`images/home/art/${file}: support.js does not use it`);
  }
}

const support = read('source/support.js')?.toString() ?? '';
const frames = new Map([...support.matchAll(/'([0-9a-f]{32})': '([^']+)'/g)].map(([, id, file]) => [id, file]));
BOARDS.forEach(checkBoard);
checkArt();
checkStrays();
if (write) writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

if (warnings.length) console.warn(warnings.join('\n'));
if (problems.length) {
  console.error(problems.join('\n'));
  console.error('Restore a missing or damaged file, and remove one that no board owns. If a change was on purpose: render it with export.mjs, then check.mjs --write');
  process.exit(1);
}
console.log(`${BOARDS.length} boards: source, picture and manifest row agree.`);
