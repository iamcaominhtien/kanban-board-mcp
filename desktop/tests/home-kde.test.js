// The KDE layer: the wallpaper plugin's files, what Plasma is told, and the line between the plugin and the app.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const kde = require('../native/linux-kde');
const { createBridge, bmp } = require('../home-bridge');

test('the layer is offered on KDE Plasma 5 and nowhere else', () => {
  const env = { XDG_CURRENT_DESKTOP: 'KDE', KDE_SESSION_VERSION: '5' };
  assert.strictEqual(kde.supported({ platform: 'linux', env }), true);
  for (const [platform, other] of [
    ['darwin', env],
    ['win32', env],
    ['linux', { XDG_CURRENT_DESKTOP: 'GNOME' }],
    ['linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', KDE_SESSION_VERSION: '5' }],
    ['linux', { XDG_CURRENT_DESKTOP: 'KDE', KDE_SESSION_VERSION: '6' }],
    ['linux', {}],
  ]) {
    assert.strictEqual(kde.supported({ platform, env: other }), false, `${platform} ${JSON.stringify(other)}`);
  }
});

test('the plugin is written for this user only, under its own name, and removed whole', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-plasma-'));
  const dir = kde.pluginDir({ XDG_DATA_HOME: root }, '/nowhere');
  assert.strictEqual(dir, path.join(root, 'plasma', 'wallpapers', kde.PLUGIN));
  assert.strictEqual(kde.pluginDir({}, '/h'), path.join('/h', '.local', 'share', 'plasma', 'wallpapers', kde.PLUGIN));
  kde.install(dir);
  for (const file of kde.PLUGIN_FILES) {
    assert.strictEqual(fs.statSync(path.join(dir, file)).mode & 0o777, 0o600, file);
  }
  const metadata = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf8'));
  assert.strictEqual(metadata.KPlugin.Id, kde.PLUGIN);
  kde.uninstall(dir);
  assert.strictEqual(fs.existsSync(dir), false);
  fs.rmSync(root, { recursive: true });
});

test('the wallpaper saved for a screen is never replaced by Home', () => {
  const saved = [{ screen: 0, plugin: 'org.kde.image' }];
  assert.deepStrictEqual(kde.toSave([{ screen: 0, plugin: kde.PLUGIN }], saved), saved);
  assert.deepStrictEqual(
    kde.toSave([{ screen: 0, plugin: 'org.kde.color' }, { screen: 1, plugin: 'org.kde.potd' }], saved),
    [{ screen: 0, plugin: 'org.kde.color' }, { screen: 1, plugin: 'org.kde.potd' }],
  );
});

test('another wallpaper app is told from Plasma own wallpapers and Home', () => {
  const on = (plugin) => kde.drawnByAnother([{ screen: 0, plugin }]);
  for (const plugin of ['org.kde.image', 'org.kde.color', 'org.kde.slideshow', 'org.kde.potd', kde.PLUGIN]) {
    assert.strictEqual(on(plugin), false, plugin);
  }
  assert.strictEqual(on('com.example.video'), true);
});

/** Runs a script of ours against desktops made up, as Plasma would. */
function onDesktops(script, desktops) {
  vm.runInNewContext(script, { desktops: () => desktops, print: () => {} });
  return desktops;
}

test('Home goes on every screen, with where to ask, and only its own screens are put back', () => {
  const written = [];
  const made = (screen, wallpaperPlugin) => ({
    screen,
    wallpaperPlugin,
    writeConfig: (key, value) => written.push([screen, key, value]),
    reloadConfig() {},
  });
  const [zero, off] = onDesktops(kde.applyScript('http://127.0.0.1:1/t"o'), [made(0, 'org.kde.image'), made(-1, 'x')]);
  assert.strictEqual(zero.wallpaperPlugin, kde.PLUGIN);
  assert.strictEqual(off.wallpaperPlugin, 'x');
  assert.deepStrictEqual(written, [[0, 'Url', 'http://127.0.0.1:1/t"o']]);

  const desktops = [made(0, kde.PLUGIN), made(1, 'org.kde.color'), made(2, kde.PLUGIN)];
  onDesktops(kde.restoreScript([{ screen: 0, plugin: 'org.kde.potd' }]), desktops);
  assert.deepStrictEqual(
    desktops.map((d) => d.wallpaperPlugin),
    // the person chose another on screen 1: kept; nothing was saved for screen 2: Plasma's picture
    ['org.kde.potd', 'org.kde.color', 'org.kde.image'],
  );
});

test('the answer of dbus-send is what the script printed', () => {
  assert.strictEqual(kde.printed('method return time=1\n   string "[{"screen":0}]\n"\n').trim(), '[{"screen":0}]');
  assert.strictEqual(kde.printed('method return'), '');
});

/** Plasma made up: it remembers what it was asked. */
function fakePlasma(current) {
  const calls = [];
  return {
    calls,
    current: async () => current,
    apply: async (url) => calls.push(['apply', url]),
    restore: async (saved) => calls.push(['restore', saved]),
    restoreSync: (saved) => calls.push(['restoreSync', saved]) > 0,
    watch: (pid, saved) => {
      calls.push(['watch', pid, saved]);
      return () => calls.push(['unwatch']);
    },
  };
}

test('the wallpapers are saved and watched before they change, and forgotten once put back', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-layer-'));
  const plasma = fakePlasma([{ screen: 0, plugin: 'org.kde.image' }]);
  let stored = [];
  const save = (saved) => {
    stored = saved;
    plasma.calls.push(['save', saved]);
  };
  const layer = kde.createKdeLayer({ saved: () => stored, save, plasma, dir: path.join(root, 'p'), pid: 7 });
  await layer.attach('http://x');
  assert.deepStrictEqual(plasma.calls.map((c) => c[0]), ['save', 'watch', 'apply']);
  assert.ok(fs.existsSync(path.join(root, 'p', 'metadata.json')));
  plasma.calls.length = 0;
  await layer.detach();
  assert.deepStrictEqual(plasma.calls.map((c) => c[0]), ['restore', 'unwatch', 'save']);
  assert.deepStrictEqual(stored, []);
  assert.strictEqual(fs.existsSync(path.join(root, 'p')), false);
  fs.rmSync(root, { recursive: true });
});

test('a Plasma that does not answer keeps what was saved', async () => {
  const plasma = fakePlasma([]);
  plasma.restore = async () => {
    throw new Error('no plasmashell');
  };
  const saved = [{ screen: 0, plugin: 'org.kde.image' }];
  let stored = saved;
  const layer = kde.createKdeLayer({ saved: () => stored, save: (s) => (stored = s), plasma, dir: '/nonexistent/p' });
  await assert.rejects(layer.detach(), /no plasmashell/);
  assert.strictEqual(stored, saved);
});

test('at quit with Plasma already gone, as at log out, the wallpaper stays saved and the plugin stays', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-layer-'));
  const plasma = fakePlasma([{ screen: 0, plugin: 'org.kde.slideshow' }]);
  let stored = [];
  const layer = kde.createKdeLayer({ saved: () => stored, save: (s) => (stored = s), plasma, dir: path.join(root, 'p'), pid: 7 });
  await layer.attach('http://x');
  plasma.restoreSync = () => false;
  layer.detachSync();
  assert.deepStrictEqual(stored, [{ screen: 0, plugin: 'org.kde.slideshow' }]);
  assert.ok(fs.existsSync(path.join(root, 'p', 'metadata.json')));
  plasma.restoreSync = () => true;
  layer.detachSync();
  assert.deepStrictEqual(stored, []);
  assert.strictEqual(fs.existsSync(path.join(root, 'p')), false);
  fs.rmSync(root, { recursive: true });
});

test('a restore at quit says whether Plasma did it', () => {
  for (const [result, done] of [[{ status: 0 }, true], [{ status: 1 }, false], [{ status: null, error: new Error('x') }, false]]) {
    const plasma = kde.createPlasma({ processes: { spawnSync: () => result }, env: {} });
    assert.strictEqual(plasma.restoreSync([]), done);
  }
});

test('a BMP holds the pixels as they are, top row first', () => {
  const pixels = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const file = bmp(pixels, 2, 1);
  assert.strictEqual(file.toString('latin1', 0, 2), 'BM');
  assert.strictEqual(file.readUInt32LE(2), file.length);
  assert.strictEqual(file.readInt32LE(18), 2);
  assert.strictEqual(file.readInt32LE(22), -1);
  assert.deepStrictEqual(file.subarray(54), pixels);
});

test('the bridge answers only who knows its word, and takes only its reports', async (t) => {
  const heard = [];
  const bridge = createBridge(
    {
      screen: (key) => heard.push(['screen', key]),
      tap: (...tap) => heard.push(['tap', ...tap]),
      key: (...key) => heard.push(['key', ...key]),
      windows: (...report) => heard.push(['windows', ...report]),
    },
    { waitMs: 50 },
  );
  // a failed assertion must not leave the server running
  t.after(() => bridge.close());
  const url = await bridge.listen();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}$/);
  const wrong = url.replace(/.{4}$/, '0000');
  const key = '0,0,800,600';
  assert.strictEqual((await fetch(`${wrong}/next?screen=${key}&after=0`)).status, 403);
  assert.strictEqual((await fetch(`${url.slice(0, url.lastIndexOf('/'))}/next?screen=${key}`)).status, 403);
  assert.strictEqual((await fetch(`${url}/next?screen=../etc`)).status, 400);
  assert.strictEqual((await fetch(`${url}/frame?screen=${key}`)).status, 404);
  assert.deepStrictEqual(heard, [['screen', key]]);

  // nothing new: answered after the wait with what there is
  assert.deepStrictEqual(await (await fetch(`${url}/next?screen=${key}&after=0`)).json(), { frame: 0 });
  const waiting = fetch(`${url}/next?screen=${key}&after=0`).then((r) => r.json());
  await new Promise((resolve) => setTimeout(resolve, 10));
  bridge.setFrame(key, { getSize: () => ({ width: 1, height: 1 }), toBitmap: () => Buffer.from([9, 9, 9, 9]) });
  assert.deepStrictEqual(await waiting, { frame: 1 });
  const picture = await fetch(`${url}/frame?screen=${key}&n=1`);
  assert.strictEqual(picture.headers.get('content-type'), 'image/bmp');
  assert.strictEqual((await picture.arrayBuffer()).byteLength, 58);

  const post = (to, body) => fetch(`${url}/${to}`, { method: 'POST', body });
  const area = { x: 0, y: 0, width: 800, height: 560 };
  assert.strictEqual((await post('tap', JSON.stringify({ screen: key, x: 4, y: 5 }))).status, 204);
  assert.strictEqual((await post('windows', JSON.stringify({ screen: key, area, windows: [area, { x: 'a' }] }))).status, 204);
  for (const [to, body] of [
    ['tap', 'not json'],
    ['tap', JSON.stringify({ screen: key, x: 'a', y: 1 })],
    ['tap', 'null'],
    ['windows', JSON.stringify({ screen: key, area: null, windows: [] })],
    ['other', JSON.stringify({ screen: key })],
    ['key', JSON.stringify({ screen: key, key: 'F4' })],
    ['key', JSON.stringify({ screen: key, key: '\u0007' })],
    ['key', JSON.stringify({ screen: key })],
  ]) {
    assert.strictEqual((await post(to, body)).status, 400, `${to} ${body}`);
  }
  for (const sent of [{ key: 'Tab', shift: true }, { key: 'ệ' }, { key: '漢' }]) {
    assert.strictEqual((await post('key', JSON.stringify({ screen: key, ...sent }))).status, 204, sent.key);
  }
  assert.deepStrictEqual(heard.slice(1), [
    ['tap', key, 4, 5],
    ['windows', key, { area, windows: [area] }],
    ['key', key, 'Tab', true],
    ['key', key, 'ệ', false],
    ['key', key, '漢', false],
  ]);
  assert.deepStrictEqual(bridge.screens(), [key]);
  await assert.rejects(post('tap', 'x'.repeat(70_000)));
});
