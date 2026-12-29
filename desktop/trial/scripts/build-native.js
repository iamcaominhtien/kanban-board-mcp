// Builds the addon of desktop/native and puts it where the app looks for it:
//   desktop/native/dist/home-native.<platform>-<arch>.node
// `--arch x64` or `--arch arm64` builds for the other kind of Mac (the Rust target has to be installed).

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NATIVE = path.join(__dirname, '..', '..', 'native');
/** Where rustup puts it. `CARGO` names another one. */
const CARGO = process.env.CARGO ?? path.join(process.env.CARGO_HOME ?? path.join(os.homedir(), '.cargo'), 'bin', 'cargo');
const MAC_TARGETS = { arm64: 'aarch64-apple-darwin', x64: 'x86_64-apple-darwin' };
const LIBRARIES = { darwin: 'libhome_native.dylib', linux: 'libhome_native.so', win32: 'home_native.dll' };

const at = process.argv.indexOf('--arch');
const arch = at > 0 ? process.argv[at + 1] : process.arch;
const target = process.platform === 'darwin' ? MAC_TARGETS[arch] : undefined;
if (process.platform === 'darwin' ? !target : arch !== process.arch) {
  console.error(`cannot build for ${arch} on ${process.platform}`);
  process.exit(1);
}

const args = ['build', '--release', '--locked', ...(target ? ['--target', target] : [])];
execFileSync(CARGO, args, { cwd: NATIVE, stdio: 'inherit' });

const built = path.join(NATIVE, 'target', target ?? '', 'release', LIBRARIES[process.platform]);
const addon = path.join(NATIVE, 'dist', `home-native.${process.platform}-${arch}.node`);
fs.mkdirSync(path.dirname(addon), { recursive: true });
fs.copyFileSync(built, addon);
console.log(`built ${path.relative(process.cwd(), addon)}`);
