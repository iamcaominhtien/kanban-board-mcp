const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { buildBackendLaunchSpec, buildExportCommand, prepareProgramsPath } = require('../main-helpers');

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

test('the copy is replaced for a new version or a missing file, and kept otherwise', () => {
  const { args } = mounted();
  prepareProgramsPath(args);
  const source = path.join(args.resourcesPath, 'kanban-mcp-stdio', 'kanban-server');
  fs.writeFileSync(source, 'kanban-server two');
  prepareProgramsPath(args);
  assert.equal(read(args.userDataPath, 'kanban-server'), 'kanban-server one');
  prepareProgramsPath({ ...args, version: '1.0.1' });
  assert.equal(read(args.userDataPath, 'kanban-server'), 'kanban-server two');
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
  assert.deepEqual(pkg.build.linux.extraResources, pkg.build.win.extraResources);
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
  assert.match(release, /dist-desktop\/\*\.AppImage\n\s+dist-desktop\/\*\.deb/);
  assert.match(release, /add-to-release\.sh [^\n]*\*\.AppImage dist-desktop\/\*\.deb/);
});
