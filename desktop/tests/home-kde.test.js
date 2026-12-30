// The KDE layer: the wallpaper plugin's files, what Plasma is told, and the line between the plugin and the app.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const kde = require('../native/linux-kde');
const { createBridge, bmp, uidOfPeer } = require('../home-bridge');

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

test('the wallpaper saved for a desktop is never replaced by Home, and one out of sight is kept', () => {
  const saved = [{ id: 1, plugin: 'org.kde.image' }, { id: 7, plugin: 'org.kde.potd' }];
  assert.deepStrictEqual(kde.toSave([{ id: 1, screen: 0, plugin: kde.PLUGIN }], saved), saved);
  assert.deepStrictEqual(
    kde.toSave([{ id: 1, screen: 0, plugin: 'org.kde.color' }, { id: 2, screen: -1, plugin: 'org.kde.slideshow' }], saved),
    [{ id: 1, plugin: 'org.kde.color' }, { id: 7, plugin: 'org.kde.potd' }, { id: 2, plugin: 'org.kde.slideshow' }],
  );
});

test('another wallpaper app is told from Plasma own wallpapers and Home', () => {
  const on = (plugin, screen = 0) => kde.drawnByAnother([{ id: 3, screen, plugin }]);
  for (const plugin of ['org.kde.image', 'org.kde.color', 'org.kde.slideshow', 'org.kde.potd', kde.PLUGIN]) {
    assert.strictEqual(on(plugin), false, plugin);
  }
  assert.strictEqual(on('com.example.video'), true);
  // one on no screen draws nothing
  assert.strictEqual(on('com.example.video', -1), false);
});

test('the wallpaper layer warns of another app only while that app draws a screen', async () => {
  let shown = 'com.example.video';
  const layer = kde.createKdeLayer({
    saved: () => [{ id: 3, plugin: 'com.example.video' }],
    save: () => true,
    plasma: { current: async () => [{ id: 3, screen: 0, plugin: shown }] },
  });
  assert.strictEqual(await layer.otherWallpaper(), true);
  // Home took its place: nothing is left to turn off
  shown = kde.PLUGIN;
  assert.strictEqual(await layer.otherWallpaper(), false);
});

/** Runs a script of ours against desktops made up, as Plasma would. */
function onDesktops(script, desktops) {
  vm.runInNewContext(script, { desktops: () => desktops, print: () => {} });
  return desktops;
}

const made = (id, screen, wallpaperPlugin, image = '') => {
  const written = {};
  return {
    id,
    screen,
    wallpaperPlugin,
    written,
    writeConfig: (key, value) => (written[key] = value),
    readConfig: () => image,
    reloadConfig() {},
  };
};

test('Home goes on every screen, with where to ask and what was there before', () => {
  const [zero, off, again] = onDesktops(kde.applyScript('http://127.0.0.1:1/t"o', { 1: 'file:///a%20b.png' }), [
    made(1, 0, 'org.kde.image'),
    made(2, -1, 'x'),
    made(3, 1, kde.PLUGIN),
  ]);
  assert.strictEqual(zero.wallpaperPlugin, kde.PLUGIN);
  assert.strictEqual(off.wallpaperPlugin, 'x');
  assert.deepStrictEqual(zero.written, { Url: 'http://127.0.0.1:1/t"o', Run: '', Before: 'file:///a%20b.png' });
  // a desktop that shows Home already keeps the picture it was given then
  assert.deepStrictEqual(again.written, { Url: 'http://127.0.0.1:1/t"o', Run: '' });
});

test('each desktop gets its own wallpaper back, also one whose screen is unplugged or of another activity', () => {
  const desktops = [
    made(1, 0, kde.PLUGIN),
    made(2, 1, 'org.kde.color'),
    made(3, -1, kde.PLUGIN),
    made(4, -1, kde.PLUGIN),
    made(5, 2, kde.PLUGIN),
  ];
  const saved = [
    { id: 1, plugin: 'org.kde.potd' },
    { id: 2, plugin: 'org.kde.image' },
    { id: 3, plugin: 'org.kde.slideshow' },
    { id: 4, plugin: 'com.example.video' },
  ];
  onDesktops(kde.restoreScript(saved), desktops);
  assert.deepStrictEqual(
    desktops.map((d) => d.wallpaperPlugin),
    // the person chose another on the second: kept; nothing was saved for the last: Plasma's picture
    ['org.kde.potd', 'org.kde.color', 'org.kde.slideshow', 'com.example.video', 'org.kde.image'],
  );
});

test('nothing of Home stays in the settings of a desktop it leaves', () => {
  const [home, chosen] = onDesktops(kde.restoreScript([]), [made(1, 0, kde.PLUGIN), made(2, 1, 'org.kde.color')]);
  // the address of the bridge holds its word, and the picture's path says what the person had
  assert.deepStrictEqual(home.written, { Url: '', Before: '', Run: '' });
  assert.deepStrictEqual(chosen.written, {});
});

test('every desktop is read, with its own name, and the picture of one that has one', () => {
  let out = '';
  vm.runInNewContext(kde.READ_SCRIPT, {
    desktops: () => [made(1, 0, 'org.kde.image', 'file:///p.png'), made(2, -1, 'org.kde.color')],
    print: (text) => (out = text),
  });
  assert.deepStrictEqual(JSON.parse(out), [
    { id: 1, screen: 0, plugin: 'org.kde.image', image: 'file:///p.png' },
    { id: 2, screen: -1, plugin: 'org.kde.color', image: '' },
  ]);
});

test('the picture shown when the app is away is the old one: a file, or the largest of a package', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-before-'));
  const file = path.join(root, 'a b.png');
  fs.writeFileSync(file, 'x');
  const images = path.join(root, 'Next', 'contents', 'images');
  fs.mkdirSync(images, { recursive: true });
  for (const name of ['800x600.jpg', '2560x1440.jpg', '1280x800.png', 'readme.txt']) {
    fs.writeFileSync(path.join(images, name), 'x');
  }
  const url = pathToFileURL(file).href;
  assert.strictEqual(kde.pictureOf(file), url);
  assert.strictEqual(kde.pictureOf(url), url);
  assert.strictEqual(kde.pictureOf(path.join(root, 'Next')), pathToFileURL(path.join(images, '2560x1440.jpg')).href);
  for (const none of ['', undefined, path.join(root, 'gone.png'), root]) assert.strictEqual(kde.pictureOf(none), '');
  fs.rmSync(root, { recursive: true });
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
  const plasma = fakePlasma([{ id: 1, screen: 0, plugin: 'org.kde.image' }]);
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
  const saved = [{ id: 1, screen: 0, plugin: 'org.kde.image' }];
  let stored = saved;
  const layer = kde.createKdeLayer({ saved: () => stored, save: (s) => (stored = s), plasma, dir: '/nonexistent/p' });
  await assert.rejects(layer.detach(), /no plasmashell/);
  assert.strictEqual(stored, saved);
});

test('at quit with Plasma already gone, as at log out, the wallpaper stays saved and the plugin stays', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-layer-'));
  const plasma = fakePlasma([{ id: 1, screen: 0, plugin: 'org.kde.slideshow' }]);
  let stored = [];
  const layer = kde.createKdeLayer({ saved: () => stored, save: (s) => (stored = s), plasma, dir: path.join(root, 'p'), pid: 7 });
  await layer.attach('http://x');
  plasma.restoreSync = () => false;
  layer.detachSync();
  assert.deepStrictEqual(stored, [{ id: 1, plugin: 'org.kde.slideshow' }]);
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

test('a layer is told once to bring a window up: at once when it is waiting, else with its next question', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const bridge = createBridge({ screen() {} }, { waitMs: 50 });
  t.after(() => bridge.close());
  const url = await bridge.listen();
  const next = () => fetch(`${url}/next?screen=0,0,800,600&after=0`).then((r) => r.json());
  assert.deepStrictEqual(await next(), { frame: 0 });

  const waiting = next();
  await new Promise((resolve) => setTimeout(resolve, 10));
  bridge.raise(42);
  assert.deepStrictEqual(await waiting, { frame: 0, raise: 42 });
  assert.deepStrictEqual(await next(), { frame: 0 });

  bridge.raise(42);
  assert.deepStrictEqual(await next(), { frame: 0, raise: 42 });

  // a layer that comes back long after the click brings nothing up
  bridge.raise(42);
  t.mock.timers.tick(6000);
  assert.deepStrictEqual(await next(), { frame: 0 });
});

test('a wallpaper that cannot be saved is not replaced', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-layer-'));
  const plasma = fakePlasma([{ id: 1, screen: 0, plugin: 'org.kde.image' }]);
  const layer = kde.createKdeLayer({ saved: () => [], save: () => false, plasma, dir: path.join(root, 'p'), pid: 7 });
  await assert.rejects(layer.attach('http://x'), /could not be saved/);
  assert.deepStrictEqual(plasma.calls, []);
  fs.rmSync(root, { recursive: true });
});

test('the bridge turns away another user of the computer, whatever word they know', async (t) => {
  const heard = [];
  const bridge = createBridge({ screen: (key) => heard.push(key) }, { ownUser: async () => false });
  t.after(() => bridge.close());
  const url = await bridge.listen();
  assert.strictEqual((await fetch(`${url}/next?screen=0,0,1,1`)).status, 403);
  assert.deepStrictEqual(heard, []);
});

test('an address no bridge can read is refused, and the app goes on', async (t) => {
  const bridge = createBridge({ screen() {} });
  t.after(() => bridge.close());
  const url = new URL(await bridge.listen());
  const status = await new Promise((resolve, reject) => {
    http.get({ host: url.hostname, port: url.port, path: '//' }, (res) => resolve(res.statusCode)).on('error', reject);
  });
  assert.strictEqual(status, 400);
});

test('who holds the other end of a connection is read from the system table', () => {
  const table = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 1
   1: 0100007F:C350 0100007F:1F90 01 00000000:00000000 00:00000000 00000000  1001        0 2
   2: 0100007F:1F90 0100007F:C350 01 00000000:00000000 00:00000000 00000000  1000        0 3
   3: 0000000000000000FFFF00000100007F:C351 0000000000000000FFFF00000100007F:1F90 01 0:0 00:0 00000000  1002 0 4`;
  assert.strictEqual(uidOfPeer(table, { remotePort: 50000, localPort: 8080 }), 1001);
  assert.strictEqual(uidOfPeer(table, { remotePort: 50001, localPort: 8080 }), 1002);
  assert.strictEqual(uidOfPeer(table, { remotePort: 4, localPort: 8080 }), null);
});

test('the watcher of a run that ended leaves the Home a later run has put up', () => {
  const desktops = [made(1, 0, kde.PLUGIN), made(2, 1, kde.PLUGIN)];
  desktops[0].readConfig = () => 'ended';
  desktops[1].readConfig = () => 'later';
  onDesktops(kde.restoreScript([], 'ended'), desktops);
  assert.deepStrictEqual(desktops.map((d) => d.wallpaperPlugin), ['org.kde.image', kde.PLUGIN]);
  // at Home off and at a start, every Home goes
  onDesktops(kde.restoreScript([]), desktops);
  assert.deepStrictEqual(desktops.map((d) => d.wallpaperPlugin), ['org.kde.image', 'org.kde.image']);
});

test('each run puts its own name on the desktops, and its watcher is told that name', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-layer-'));
  const plasma = fakePlasma([{ id: 1, screen: 0, plugin: 'org.kde.image' }]);
  const applied = [];
  plasma.apply = async (url, before, run) => applied.push(run);
  plasma.watch = (pid, saved, run) => (applied.push(run), () => {});
  const layer = kde.createKdeLayer({ saved: () => [], save: () => true, plasma, dir: path.join(root, 'p'), pid: 7 });
  await layer.attach('http://x');
  assert.match(applied[0], /^[0-9a-f-]{36}$/);
  assert.strictEqual(applied[0], applied[1]);
  fs.rmSync(root, { recursive: true });
});

test('a screen that keeps its wallpaper gets back the one it had and is not given Home', () => {
  const desktops = onDesktops(kde.applyScript('http://127.0.0.1:1/t', {}, 'run', { 1: 'org.kde.color', 2: 'org.kde.image' }), [
    made(1, 0, kde.PLUGIN),
    made(2, 1, 'org.kde.slideshow'),
    made(3, 2, 'org.kde.image'),
  ]);
  assert.deepStrictEqual(
    desktops.map((d) => d.wallpaperPlugin),
    ['org.kde.color', 'org.kde.slideshow', kde.PLUGIN],
  );
});

test('a picture that was dropped is served no more', async (t) => {
  const bridge = createBridge({ screen() {} }, { waitMs: 50 });
  t.after(() => bridge.close());
  const url = await bridge.listen();
  const key = '0,0,1,1';
  bridge.setFrame(key, { getSize: () => ({ width: 1, height: 1 }), toBitmap: () => Buffer.alloc(4) });
  assert.strictEqual((await fetch(`${url}/frame?screen=${key}`)).status, 200);
  bridge.drop(key);
  assert.strictEqual((await fetch(`${url}/frame?screen=${key}`)).status, 404);
});
