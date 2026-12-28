// Copies the fonts of the boards into ui/src/home/assets/fonts/ and writes their fonts.css.
// Run, from the root of the repository, with a folder outside it:
//   mkdir /tmp/fonts && cd /tmp/fonts && for f in plus-jakarta-sans jetbrains-mono bricolage-grotesque \
//     fraunces archivo-narrow; do npm pack @fontsource-variable/$f@6.0.1; done && npm pack @fontsource/patrick-hand@6.0.1
//   node design/home/fonts.mjs /tmp/fonts
// Every family is under the SIL Open Font License 1.1; its licence text is copied beside the files.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '6.0.1';
const SUBSETS = ['latin', 'latin-ext', 'vietnamese'];
// family name as the boards write it, package, the CSS file of the package that holds the axes the boards use
const FONTS = [
  ['Plus Jakarta Sans', 'fontsource-variable-plus-jakarta-sans', 'wght'],
  ['JetBrains Mono', 'fontsource-variable-jetbrains-mono', 'wght'],
  ['Bricolage Grotesque', 'fontsource-variable-bricolage-grotesque', 'opsz'],
  ['Fraunces', 'fontsource-variable-fraunces', 'opsz'],
  ['Archivo Narrow', 'fontsource-variable-archivo-narrow', 'wght'],
  ['Patrick Hand', 'fontsource-patrick-hand', '400'],
];

const packed = resolve(process.argv[2] ?? '.');
const out = fileURLToPath(new URL('../../ui/src/home/assets/fonts/', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'kb-fonts-'));
// look for every package before the old fonts are removed
const absent = FONTS.map(([, pkg]) => `${pkg}-${VERSION}.tgz`).filter((name) => !existsSync(join(packed, name)));
if (absent.length) {
  console.error(`missing in ${packed}: ${absent.join(', ')} (see the top of this file)`);
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const faces = [];
for (const [family, pkg, sheet] of FONTS) {
  const dir = join(work, pkg);
  mkdirSync(dir);
  execFileSync('tar', ['-xzf', join(packed, `${pkg}-${VERSION}.tgz`), '-C', dir]);
  const slug = pkg.replace(/^fontsource-(variable-)?/, '');
  const css = readFileSync(join(dir, 'package', `${sheet}.css`), 'utf8');
  for (const block of css.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
    const file = /url\(\.\/files\/([\w-]+\.woff2)\)/.exec(block)?.[1];
    // "latin" must not also match "latin-ext": the subset is what stands between the family and the axis
    const subset = SUBSETS.find((name) => file?.startsWith(`${slug}-${name}-${sheet}-`));
    if (!subset) continue;
    copyFileSync(join(dir, 'package', 'files', file), join(out, file));
    const weight = /font-weight:\s*([^;]+);/.exec(block)[1];
    const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
    faces.push(
      [
        '@font-face {',
        `  font-family: '${family}';`,
        '  font-style: normal;',
        '  font-display: swap;',
        `  font-weight: ${weight};`,
        `  src: url(./${file}) format('woff2');`,
        ...(range ? [`  unicode-range: ${range};`] : []),
        '}',
      ].join('\n'),
    );
  }
  copyFileSync(join(dir, 'package', 'LICENSE'), join(out, `LICENSE-${slug}.txt`));
}
writeFileSync(
  join(out, 'fonts.css'),
  `/* The fonts of the Home boards, served from here so that Home looks right without a network.
   Written by design/home/fonts.mjs; each family is under the SIL Open Font License 1.1 (LICENSE-*.txt). */\n\n${faces.join('\n\n')}\n`,
);
rmSync(work, { recursive: true, force: true });
console.log(`${faces.length} faces in ${out}`);
