const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const shipped = new Set(require('../package.json').build.files);

// A module the app requires at startup but electron-builder doesn't package crashes the packaged app with
// "Cannot find module './x'" (it did for ./export-svg), while `npm start` from the source tree still works.
test('every local module the shipped files require is packaged', () => {
  const missing = [];
  for (const file of shipped) {
    if (!file.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, dep] of src.matchAll(/require\('\.\/([\w/-]+)(?:\.js)?'\)/g)) {
      const needed = path.posix.join(path.posix.dirname(file), `${dep}.js`);
      if (!shipped.has(needed)) missing.push(`${file} -> ${needed}`);
    }
  }
  assert.deepStrictEqual(missing, []);
});

// macOS shows a notification (Electron 42 on) only for a signed app. The release build has no certificate, so it signs
// ad hoc; without `identity: "-"` electron-builder does that for arm64 only and leaves the Intel app unsigned.
test('the mac app is signed ad hoc on both chips', () => {
  assert.strictEqual(require('../package.json').build.mac.identity, '-');
});

test('the release workflow runs a Node that Electron can install under', () => {
  const [major, minor] = require('../node_modules/electron/package.json').engines.node.match(/\d+/g).map(Number);
  const release = fs.readFileSync(path.join(root, '..', '.github', 'workflows', 'release.yml'), 'utf8');
  const node = Number(/NODE_VERSION: '(\d+)'/.exec(release)[1]);
  assert.ok(node >= major, `release.yml has Node ${node}, Electron needs ${major}.${minor}`);
});

// The KDE layer copies its plugin out of the app: each of its files has to be inside it
test('the files of the wallpaper plugin and the tray icon are packaged', () => {
  const { PLUGIN_FILES } = require('../native/linux-kde');
  for (const file of PLUGIN_FILES) {
    assert.ok(shipped.has(`native/kde-wallpaper/${file}`), `${file} is named in build.files`);
    assert.ok(fs.existsSync(path.join(root, 'native', 'kde-wallpaper', file)), file);
  }
  assert.ok(shipped.has('tray.png') && fs.existsSync(path.join(root, 'tray.png')));
});
