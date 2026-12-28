const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  buildBackendLaunchSpec,
  buildExportCommand,
  linuxStdioPaths,
  prepareProgramsPath,
  shouldRecordUploadsDir,
  withoutAppImageEnv,
  programsAreTemporary,
} = require('../main-helpers');
const { registerMcpServer } = require('../vscode-setup');

/** A mounted AppImage's Resources and an empty data folder, both temporary. */
function mounted(files = ['kanban-server', 'kanban-mcp-stdio']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-appimage-'));
  const resourcesPath = path.join(root, 'mount', 'resources');
  const userDataPath = path.join(root, 'data');
  fs.mkdirSync(path.join(resourcesPath, 'kanban-mcp-stdio'), { recursive: true });
  fs.mkdirSync(userDataPath);
  for (const name of files) fs.writeFileSync(path.join(resourcesPath, 'kanban-mcp-stdio', name), `${name} one`);
  const args = { env: { APPIMAGE: '/home/me/Kanban-Board.AppImage' }, isPackaged: true, resourcesPath, userDataPath, version: '1.0.0' };
  return { root, args };
}
const read = (dir, name) => fs.readFileSync(path.join(dir, 'kanban-mcp-stdio', name), 'utf8');

test('outside an AppImage the programs are read from Resources and nothing is copied', () => {
  const { args } = mounted();
  assert.equal(prepareProgramsPath({ ...args, env: {} }), args.resourcesPath);
  assert.equal(prepareProgramsPath({ ...args, isPackaged: false }), args.resourcesPath);
  assert.deepEqual(fs.readdirSync(args.userDataPath), []);
});

test('an AppImage copies its programs to the data folder, executable, and they outlive the mount', () => {
  const { root, args } = mounted();
  assert.equal(prepareProgramsPath(args), args.userDataPath);
  fs.rmSync(path.join(root, 'mount'), { recursive: true });
  assert.equal(read(args.userDataPath, 'kanban-mcp-stdio'), 'kanban-mcp-stdio one');
  assert.equal(read(args.userDataPath, 'kanban-server'), 'kanban-server one');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(path.join(args.userDataPath, 'kanban-mcp-stdio', 'kanban-server')).mode & 0o111, 0o111);
  }
});

test('the copy is replaced for a new build or a missing file, and kept otherwise', () => {
  const { args } = mounted();
  prepareProgramsPath(args);
  const source = path.join(args.resourcesPath, 'kanban-mcp-stdio', 'kanban-server');
  // an unchanged mount is not copied again
  const copy = path.join(args.userDataPath, 'kanban-mcp-stdio', 'kanban-server');
  fs.writeFileSync(copy, 'left alone');
  prepareProgramsPath(args);
  assert.equal(read(args.userDataPath, 'kanban-server'), 'left alone');
  // another build under the same version number: its program differs
  fs.writeFileSync(source, 'kanban-server rebuilt');
  prepareProgramsPath(args);
  assert.equal(read(args.userDataPath, 'kanban-server'), 'kanban-server rebuilt');
  fs.writeFileSync(copy, 'stale');
  prepareProgramsPath({ ...args, version: '1.0.1' });
  assert.equal(read(args.userDataPath, 'kanban-server'), 'kanban-server rebuilt');
  fs.rmSync(path.join(args.userDataPath, 'kanban-mcp-stdio', 'kanban-mcp-stdio'));
  prepareProgramsPath({ ...args, version: '1.0.1' });
  assert.equal(read(args.userDataPath, 'kanban-mcp-stdio'), 'kanban-mcp-stdio one');
});

test('when the copy fails the mounted programs are used', () => {
  const { args } = mounted();
  const full = { ...fs, copyFileSync: () => { throw new Error('ENOSPC'); } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(prepareProgramsPath({ ...args, fsImpl: full }), args.resourcesPath);
    // a copy that stops halfway leaves no temporary file behind
    const half = { ...fs, renameSync: () => { throw new Error('ENOSPC'); } };
    assert.equal(prepareProgramsPath({ ...args, fsImpl: half }), args.resourcesPath);
    assert.deepEqual(fs.readdirSync(path.join(args.userDataPath, 'kanban-mcp-stdio')), []);
  } finally {
    console.warn = warn;
  }
});

test('the server is started from the programs folder, its UI from Resources', () => {
  const spec = buildBackendLaunchSpec({
    isPackaged: true,
    platform: 'linux',
    resourcesPath: '/tmp/.mount_x/resources',
    programsPath: '/home/me/.config/Kanban Board',
    userDataPath: '/home/me/.config/Kanban Board',
    desktopDir: '/unused',
    baseEnv: {},
  });
  assert.equal(spec.command, path.join('/home/me/.config/Kanban Board', 'kanban-mcp-stdio', 'kanban-server'));
  assert.equal(spec.options.env.KANBAN_UI_DIST, path.join('/tmp/.mount_x/resources', 'ui', 'dist'));
});

test('the export command of an AppImage is the AppImage file, not the mounted program', () => {
  const args = { isPackaged: true, execPath: '/tmp/.mount_x/kanban-board', desktopDir: '/d' };
  assert.deepEqual(buildExportCommand({ ...args, env: { APPIMAGE: '/a/K.AppImage' } }), ['/a/K.AppImage']);
  assert.deepEqual(buildExportCommand({ ...args, env: {} }), ['/tmp/.mount_x/kanban-board']);
  assert.deepEqual(buildExportCommand(args), ['/tmp/.mount_x/kanban-board']);
});

const pkg = require('../package.json');
const release = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'release.yml'), 'utf8');

test('the packages have the names the README and the release page use', () => {
  assert.deepEqual(pkg.build.linux.target.map((t) => [t.target, t.arch]), [['AppImage', ['x64']], ['deb', ['x64']]]);
  assert.equal(pkg.build.appImage.artifactName, 'Kanban-Board-${version}.${ext}');
  assert.equal(pkg.build.deb.artifactName, 'kanban-board_${version}_amd64.${ext}');
  assert.equal(pkg.build.deb.packageName, 'kanban-board');
});

test('the deb asks for the libraries Electron loads, also the ones a small system lacks', () => {
  // setting `depends` replaces electron-builder's own list, so it is whole here
  for (const lib of ['libgtk-3-0', 'libnss3', 'libnotify4', 'libsecret-1-0', 'libgbm1', 'libasound2t64 | libasound2']) {
    assert.ok(pkg.build.deb.depends.includes(lib), lib);
  }
});

test('the Linux app carries the server and MCP programs, an icon and its desktop entry name', () => {
  assert.deepEqual(pkg.build.linux.extraResources, [...pkg.build.win.extraResources, { from: 'build/icon.png', to: 'icon.png' }]);
  // no auto update on Linux: no update files are written (writing them fails a build that knows no GitHub remote)
  assert.equal(pkg.build.linux.publish, null);
  assert.ok(fs.existsSync(path.join(__dirname, '..', pkg.build.linux.icon)));
  assert.equal(pkg.desktopName, `${pkg.build.linux.executableName}.desktop`);
  // the window's class is the executable's name (seen with xprop on the installed deb); a panel groups the window
  // under the menu entry only when the two match
  assert.equal(pkg.build.linux.desktop.entry.StartupWMClass, pkg.build.linux.executableName);
});

test('the release builds Linux on the oldest hosted ubuntu, starts the AppImage, and keeps and uploads both files', () => {
  assert.match(release, /os: \[macos-latest, windows-latest, ubuntu-22\.04\]/);
  assert.match(release, /fail-fast: false/);
  assert.match(release, /smoke-appimage\.sh dist-desktop\/\*\.AppImage/);
  assert.match(release, /sudo dpkg -r kanban-board\n/);
  assert.match(release, /dist-desktop\/\*\.AppImage\n\s+dist-desktop\/\*\.deb/);
  assert.match(release, /add-to-release\.sh [^\n]*\*\.AppImage dist-desktop\/\*\.deb/);
});

test('the server gets none of what the AppImage adds to the environment', () => {
  const mount = '/tmp/.mount_abc';
  const env = {
    APPIMAGE: '/a/K.AppImage', APPDIR: mount, ARGV0: './K.AppImage', OWD: '/a',
    PATH: `${mount}:${mount}/usr/sbin:/usr/bin:/bin`,
    LD_LIBRARY_PATH: `${mount}/usr/lib:`,
    XDG_DATA_DIRS: `${mount}/usr/share:/usr/share`,
    GSETTINGS_SCHEMA_DIR: `${mount}/usr/share/glib-2.0/schemas:`,
    HOME: '/home/me',
  };
  assert.deepEqual(withoutAppImageEnv(env), { PATH: '/usr/bin:/bin', XDG_DATA_DIRS: '/usr/share', HOME: '/home/me' });
  assert.equal(env.APPIMAGE, '/a/K.AppImage'); // the app's own environment stays
  const own = { LD_LIBRARY_PATH: '/opt/mine:', PATH: '/usr/bin' };
  assert.equal(withoutAppImageEnv(own), own);
  const spec = buildBackendLaunchSpec({
    isPackaged: true, platform: 'linux', resourcesPath: `${mount}/resources`, userDataPath: '/d', desktopDir: '/x', baseEnv: env,
  });
  assert.equal(spec.options.env.LD_LIBRARY_PATH, undefined);
  assert.equal(spec.options.env.APPIMAGE, undefined);
});

test('on Linux the keys stay in the file the web version reads; macOS and Windows use the keychain', () => {
  const spec = (platform) =>
    buildBackendLaunchSpec({ isPackaged: true, platform, resourcesPath: '/r', userDataPath: '/d', desktopDir: '/x', baseEnv: {} });
  assert.equal(spec('linux').options.env.KANBAN_SECRET_STORE, undefined);
  for (const platform of ['darwin', 'win32']) assert.equal(spec(platform).options.env.KANBAN_SECRET_STORE, 'keychain');
});

test('on Linux the app does not tell the shared config where its uploads are', () => {
  assert.equal(shouldRecordUploadsDir('linux'), false);
  assert.equal(shouldRecordUploadsDir('darwin'), true);
  assert.equal(shouldRecordUploadsDir('win32'), true);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(shouldRecordUploadsDir\(process\.platform\)\) recordUploadsDir\(/);
});

test('a VS Code entry that names the other Linux package is moved to the running one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-vscode-'));
  const config = path.join(dir, 'mcp.json');
  const [deb, appImage] = linuxStdioPaths({ platform: 'linux', userDataPath: '/home/me/.config/kanban-board-desktop' });
  assert.equal(deb, '/opt/Kanban Board/resources/kanban-mcp-stdio/kanban-mcp-stdio');
  assert.equal(appImage, '/home/me/.config/kanban-board-desktop/kanban-mcp-stdio/kanban-mcp-stdio');
  assert.deepEqual(linuxStdioPaths({ platform: 'win32', userDataPath: '/d' }), []);
  const register = (command) =>
    registerMcpServer(command, '/d/kanban.db', { getConfigPath: () => config, migrateFromCommand: ['/legacy', deb, appImage] });
  const write = (command) => fs.writeFileSync(config, JSON.stringify({ servers: { 'kanban-board': { command } } }));
  const command = () => JSON.parse(fs.readFileSync(config, 'utf8')).servers['kanban-board'].command;
  write(appImage);
  assert.equal(register(deb), 'registered');
  assert.equal(command(), deb);
  write('/my/own/program');
  assert.equal(register(deb), 'not-stale');
  assert.equal(command(), '/my/own/program');
});

test('an app started without the sandbox draws its export the same way', () => {
  const args = { isPackaged: true, execPath: '/opt/k', desktopDir: '/d', env: { APPIMAGE: '/a/K.AppImage' } };
  assert.deepEqual(buildExportCommand({ ...args, noSandbox: true }), ['/a/K.AppImage', '--no-sandbox']);
  assert.deepEqual(buildExportCommand(args), ['/a/K.AppImage']);
});

test('programs that are only in the AppImage mount are not registered with MCP clients', () => {
  const env = { APPIMAGE: '/a/K.AppImage' };
  const resourcesPath = '/tmp/.mount_x/resources';
  assert.equal(programsAreTemporary({ env, resourcesPath, programsPath: resourcesPath }), true);
  assert.equal(programsAreTemporary({ env, resourcesPath, programsPath: '/home/me/data' }), false);
  assert.equal(programsAreTemporary({ env: {}, resourcesPath, programsPath: resourcesPath }), false);
});

test('a copy left half done by a killed start is removed by the next one', () => {
  const { args } = mounted();
  const target = path.join(args.userDataPath, 'kanban-mcp-stdio');
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, 'kanban-server.999999999.tmp'), 'half');
  fs.writeFileSync(path.join(target, `kanban-server.${process.ppid}.tmp`), 'another start is writing');
  prepareProgramsPath(args);
  assert.deepEqual(fs.readdirSync(target).sort(), ['kanban-mcp-stdio', 'kanban-server', `kanban-server.${process.ppid}.tmp`]);
});

test('the export command of an AppImage started without FUSE keeps that switch', () => {
  const env = { APPIMAGE: '/a/K.AppImage', APPDIR: '/tmp/appimage_extracted_0123' };
  const args = { isPackaged: true, execPath: '/tmp/appimage_extracted_0123/kanban-board', desktopDir: '/x', env, noSandbox: true };
  assert.deepEqual(buildExportCommand(args), ['/a/K.AppImage', '--appimage-extract-and-run', '--no-sandbox']);
  assert.deepEqual(buildExportCommand({ ...args, env: { ...env, APPDIR: '/tmp/.mount_x' }, noSandbox: false }), ['/a/K.AppImage']);
});

test('no relative folder that the AppImage added stays in the data folders', () => {
  const env = { APPIMAGE: '/a/K.AppImage', APPDIR: '/tmp/.mount_x', XDG_DATA_DIRS: './share/:/usr/share/gnome:/tmp/.mount_x/usr/share:/usr/share' };
  assert.equal(withoutAppImageEnv(env).XDG_DATA_DIRS, '/usr/share/gnome:/usr/share');
});

test('the Linux packages carry the window icon', () => {
  const { build } = require('../package.json');
  assert.ok(build.linux.extraResources.some((r) => r.from === 'build/icon.png' && r.to === 'icon.png'));
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'build', 'icon.png')));
});

test('asked to download on Linux, the updater refuses and fetches nothing', async () => {
  const handlers = {};
  let fetched = 0;
  const release = { tag_name: 'v99.0.0', assets: [] };
  const electron = {
    app: { getVersion: () => '1.0.0', isPackaged: false, getPath: () => os.tmpdir() },
    ipcMain: { handle: (channel, handler) => { handlers[channel] = handler; } },
    net: { fetch: async () => { fetched += 1; return { ok: true, json: async () => release }; } },
    shell: {},
  };
  const Module = require('node:module');
  const load = Module._load;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Module._load = (request, ...rest) => (request === 'electron' ? electron : load(request, ...rest));
  Object.defineProperty(process, 'platform', { value: 'linux' });
  try {
    delete require.cache[require.resolve('../updater')];
    require('../updater').setupUpdater(() => null);
    release.assets = [{ name: 'Kanban-Board-99.0.0.AppImage', browser_download_url: 'https://github.com/iamcaominhtien/kanban-board-mcp/releases/download/v99.0.0/Kanban-Board-99.0.0.AppImage', size: 1 }];
    const { info } = await handlers['update-check']();
    assert.equal(info.linkOnly, true);
    const before = fetched;
    assert.match((await handlers['update-download']()).error, /releases page/);
    assert.equal(fetched, before);
  } finally {
    Module._load = load;
    Object.defineProperty(process, 'platform', platform);
    delete require.cache[require.resolve('../updater')];
  }
});

test('the copied programs can be run by their owner only', { skip: process.platform === 'win32' }, () => {
  const { args } = mounted();
  prepareProgramsPath(args);
  for (const name of ['kanban-server', 'kanban-mcp-stdio']) {
    const { mode } = fs.statSync(path.join(args.userDataPath, 'kanban-mcp-stdio', name));
    assert.equal(mode & 0o777, 0o700);
  }
});
