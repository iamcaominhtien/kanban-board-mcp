const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  buildBackendLaunchSpec,
  getLegacyMcpStdioBinaryPath,
  getMcpStdioBinaryPath,
  isOpenablePath,
  isOpenableUrl,
  openExternalSafely,
  openPathSafely,
  SERVER_DIR,
  parseReadyPort,
  shouldRunVscodeSetup,
  shouldWriteSetupFlag,
  terminateBackendProcess,
} = require('../main-helpers');

test('buildBackendLaunchSpec uses packaged binary and user data db path', () => {
  const spec = buildBackendLaunchSpec({
    isPackaged: true,
    platform: 'win32',
    resourcesPath: 'C:/Kanban/resources',
    userDataPath: 'C:/Users/test/AppData/Roaming/Kanban Board',
    desktopDir: '/repo/desktop',
    baseEnv: { EXISTING: '1' },
  });

  assert.equal(spec.command, 'C:/Kanban/resources/kanban-mcp-stdio/kanban-server.exe');
  assert.deepEqual(spec.args, []);
  assert.equal(spec.options.env.EXISTING, '1');
  assert.equal(
    spec.options.env.KANBAN_DB_PATH,
    'C:/Users/test/AppData/Roaming/Kanban Board/kanban.db'
  );
  assert.equal(
    spec.options.env.KANBAN_UPLOADS_DIR,
    'C:/Users/test/AppData/Roaming/Kanban Board/uploads'
  );
  assert.deepEqual(spec.options.stdio, ['ignore', 'pipe', 'pipe']);
  // the draw.io editor shipped with the app, which the server serves at /drawio
  assert.equal(spec.options.env.KANBAN_DRAWIO_DIR, path.join('C:/Kanban/resources', 'drawio'));
});

// Diagrams spun and failed: the default editor was a self-hosted one nobody ran. The app ships the editor now.
test('the installer ships the draw.io editor that the build fetches', () => {
  const pkg = require('../package.json');
  const shipped = pkg.build.extraResources.find((r) => r.to === 'drawio');
  assert.ok(shipped, 'extraResources has the draw.io editor');
  assert.equal(shipped.from, '../dist-drawio');
  const fs = require('fs');
  const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'fetch-drawio.sh'), 'utf8');
  assert.match(script, /DRAWIO_VERSION="\d+\.\d+\.\d+"/);
  assert.match(script, /DRAWIO_COMMIT="[0-9a-f]{40}"/);
  assert.match(script, /cp LICENSE "\$OUT\/LICENSE"/);
  const build = fs.readFileSync(path.join(__dirname, '..', '..', 'build-desktop.sh'), 'utf8');
  assert.match(build, /fetch-drawio\.sh/);
});

test('buildBackendLaunchSpec uses configured data_folder uploads if config exists', (t) => {
  const fs = require('fs');
  const os = require('os');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-test-'));
  const configPath = path.join(tmpDir, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ data_folder: '/custom/storage/data' }));

  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const spec = buildBackendLaunchSpec({
    isPackaged: true,
    platform: 'darwin',
    resourcesPath: '/Applications/Kanban.app/Contents/Resources',
    userDataPath: '/Users/test/Library/Application Support/Kanban Board',
    desktopDir: '/repo/desktop',
    baseEnv: {},
    configPath,
  });

  assert.equal(spec.options.env.KANBAN_UPLOADS_DIR, path.join('/custom/storage/data', 'uploads'));
  assert.equal(spec.options.env.KANBAN_SECRET_STORE, 'keychain');
});

test('buildBackendLaunchSpec starts the debug build of the Rust workspace in dev mode', () => {
  const spec = buildBackendLaunchSpec({
    isPackaged: false,
    platform: 'darwin',
    resourcesPath: '/Applications/Kanban.app/Contents/Resources',
    userDataPath: '/Users/test/Library/Application Support/Kanban Board',
    desktopDir: '/repo/desktop',
    baseEnv: {},
    existsSync: () => true,
  });

  assert.equal(spec.command, `/repo/${SERVER_DIR}/target/debug/kanban-server`);
  assert.deepEqual(spec.args, []);
  assert.equal(spec.options.cwd, `/repo/${SERVER_DIR}`);
  assert.equal(
    spec.options.env.KANBAN_DB_PATH,
    '/Users/test/Library/Application Support/Kanban Board/kanban.db'
  );
  // a console program: no window on Windows
  assert.equal(spec.options.windowsHide, true);
});

test('buildBackendLaunchSpec adds .exe on Windows and honours KANBAN_SERVER_BIN in dev mode', () => {
  const base = {
    isPackaged: false,
    resourcesPath: '/R',
    userDataPath: '/U',
    desktopDir: '/repo/desktop',
    existsSync: () => true,
  };
  const win = buildBackendLaunchSpec({ ...base, platform: 'win32', baseEnv: {} });
  assert.ok(win.command.endsWith('kanban-server.exe'), win.command);
  const custom = buildBackendLaunchSpec({ ...base, platform: 'linux', baseEnv: { KANBAN_SERVER_BIN: '/opt/ks/kanban-server' } });
  assert.equal(custom.command, '/opt/ks/kanban-server');
});

test('buildBackendLaunchSpec says how to build the server when the dev binary is missing', () => {
  assert.throws(
    () =>
      buildBackendLaunchSpec({
        isPackaged: false,
        platform: 'linux',
        resourcesPath: '/R',
        userDataPath: '/U',
        desktopDir: '/repo/desktop',
        baseEnv: {},
        existsSync: () => false,
      }),
    /cargo build -p kanban-server -p kanban-mcp-stdio/
  );
});

test('the packaged server is a console program started without a window and without Python settings', () => {
  const spec = buildBackendLaunchSpec({
    isPackaged: true,
    platform: 'win32',
    resourcesPath: 'C:/R',
    userDataPath: 'C:/U',
    desktopDir: '/d',
    baseEnv: {},
  });
  assert.equal(spec.options.windowsHide, true);
  assert.equal(spec.options.env.PYTHONUNBUFFERED, undefined);
});

test('parseReadyPort extracts a ready signal from aggregated stdout', () => {
  assert.equal(parseReadyPort('booting\nREADY port=48213\n'), 48213);
  assert.equal(parseReadyPort('booting only\n'), null);
});

test('getLegacyMcpStdioBinaryPath points at the single file older installs registered', () => {
  assert.equal(
    getLegacyMcpStdioBinaryPath({ platform: 'darwin', resourcesPath: '/R' }),
    '/R/kanban-mcp-stdio'
  );
  assert.equal(
    getLegacyMcpStdioBinaryPath({ platform: 'win32', resourcesPath: 'C:/R' }),
    'C:/R/kanban-mcp-stdio.exe'
  );
});

test('getMcpStdioBinaryPath resolves packaged and dev locations', () => {
  assert.equal(
    getMcpStdioBinaryPath({
      isPackaged: true,
      platform: 'darwin',
      resourcesPath: '/Applications/Kanban.app/Contents/Resources',
      desktopDir: '/repo/desktop',
      existsSync: () => false,
    }),
    '/Applications/Kanban.app/Contents/Resources/kanban-mcp-stdio'
  );

  assert.equal(
    getMcpStdioBinaryPath({
      isPackaged: true,
      platform: 'win32',
      resourcesPath: 'C:/App/resources',
      desktopDir: 'C:/repo/desktop',
      existsSync: (p) => p.endsWith('kanban-mcp-stdio/kanban-mcp-stdio.exe'),
    }),
    'C:/App/resources/kanban-mcp-stdio/kanban-mcp-stdio.exe'
  );

  assert.equal(
    getMcpStdioBinaryPath({
      isPackaged: true,
      platform: 'darwin',
      resourcesPath: '/Applications/Kanban.app/Contents/Resources',
      desktopDir: '/repo/desktop',
      existsSync: (p) =>
        p ===
        '/Applications/Kanban.app/Contents/Resources/kanban-mcp-stdio/kanban-mcp-stdio',
    }),
    '/Applications/Kanban.app/Contents/Resources/kanban-mcp-stdio/kanban-mcp-stdio'
  );

  assert.equal(
    getMcpStdioBinaryPath({
      isPackaged: false,
      platform: 'linux',
      resourcesPath: '/ignored',
      desktopDir: '/repo/desktop',
    }),
    `/repo/${SERVER_DIR}/target/debug/kanban-mcp-stdio`
  );

  assert.equal(
    getMcpStdioBinaryPath({
      isPackaged: false,
      platform: 'linux',
      resourcesPath: '/ignored',
      desktopDir: '/repo/desktop',
      env: { KANBAN_SERVER_BIN: '/opt/ks/kanban-server' },
    }),
    '/opt/ks/kanban-mcp-stdio'
  );
});

test('setup flag helpers only mark successful packaged registration states', () => {
  assert.equal(shouldRunVscodeSetup({ isPackaged: true, setupFlagExists: false }), true);
  assert.equal(shouldRunVscodeSetup({ isPackaged: false, setupFlagExists: false }), false);
  assert.equal(shouldRunVscodeSetup({ isPackaged: true, setupFlagExists: true }), false);

  assert.equal(shouldWriteSetupFlag('registered'), true);
  assert.equal(shouldWriteSetupFlag('already-registered'), true);
  assert.equal(shouldWriteSetupFlag('parse-error'), false);
});

test('terminateBackendProcess only kills valid child processes', () => {
  let killed = false;
  assert.equal(
    terminateBackendProcess({
      kill() {
        killed = true;
      },
    }),
    true
  );
  assert.equal(killed, true);
  assert.equal(terminateBackendProcess(null), false);
});
test('the API secret goes to the server on its standard input, never in its environment', () => {
  const apiSecret = require('crypto').randomBytes(12).toString('hex'); // made up for this test
  const spec = buildBackendLaunchSpec({
    isPackaged: true,
    platform: 'darwin',
    resourcesPath: '/R',
    userDataPath: '/U',
    desktopDir: '/D',
    baseEnv: {},
    apiSecret,
  });
  assert.deepEqual(spec.options.stdio, ['pipe', 'pipe', 'pipe']);
  assert.equal(spec.options.env.KANBAN_API_SECRET_STDIN, '1');
  assert.ok(!JSON.stringify(spec.options.env).includes(apiSecret));
  const dev = buildBackendLaunchSpec({
    isPackaged: false,
    platform: 'darwin',
    resourcesPath: '/R',
    userDataPath: '/U',
    desktopDir: '/D/desktop',
    baseEnv: {},
    existsSync: () => true,
    apiSecret,
  });
  assert.deepEqual(dev.options.stdio, ['pipe', 'pipe', 'pipe']);
  assert.ok(!JSON.stringify(dev.options.env).includes(apiSecret));
});

test('isOpenablePath opens documents, images and media but never scripts or programs', () => {
  for (const ok of ['/data/uploads/shot.PNG', 'C:\\work\\report.pdf', '/w/notes.md', '/w/clip.mp4', '/w/sheet.xlsx']) {
    assert.equal(isOpenablePath(ok), true, ok);
  }
  for (const bad of [
    '/w/run.sh', 'C:\\w\\setup.exe', 'C:\\w\\go.bat', '/w/tool.js', '/w/main.py', '/w/page.html',
    '/Applications/Calculator.app', '/w/no-extension', '/w/macro.doc', '\\\\host\\share\\a.pdf', '', null, 42,
  ]) {
    assert.equal(isOpenablePath(bad), false, String(bad));
  }
});

test('isOpenableUrl allows web and mail links only', () => {
  for (const ok of ['https://github.com/x', 'http://localhost:8000/', 'mailto:a@b.c']) {
    assert.equal(isOpenableUrl(ok), true, ok);
  }
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'vscode://open', 'smb://host/share', 'not a url', '', null]) {
    assert.equal(isOpenableUrl(bad), false, String(bad));
  }
});

function fakeShell({ openPathResult = '', fail = null } = {}) {
  const calls = [];
  return {
    calls,
    async openPath(p) {
      calls.push(['openPath', p]);
      if (fail) throw new Error(fail);
      return openPathResult;
    },
    async openExternal(u) {
      calls.push(['openExternal', u]);
      if (fail) throw new Error(fail);
    },
  };
}

test('openPathSafely opens a document, and a program only once the person confirms', async () => {
  const shell = fakeShell();
  assert.deepEqual(await openPathSafely(shell, '/w/report.pdf'), { success: true, error: null });
  // no confirm given: a program is not opened, and the shell is never asked
  assert.deepEqual(await openPathSafely(shell, 'C:\\w\\setup.exe'), { success: false, error: 'Not opened' });
  const asked = [];
  const no = async (name) => (asked.push(name), false);
  assert.deepEqual(await openPathSafely(shell, '/w/run.sh', { confirm: no }), { success: false, error: 'Not opened' });
  const yes = async (name) => (asked.push(name), true);
  assert.deepEqual(await openPathSafely(shell, '/w/notes.ts', { confirm: yes }), { success: true, error: null });
  assert.deepEqual(asked, ['run.sh', 'notes.ts']);
  assert.deepEqual(await openPathSafely(shell, 42), { success: false, error: 'Invalid path' });
  assert.deepEqual(shell.calls, [
    ['openPath', '/w/report.pdf'],
    ['openPath', '/w/notes.ts'],
  ]);
});

test('openPathSafely asks about a link that is named like a document but points at a program', async () => {
  const shell = fakeShell();
  const asked = [];
  const confirm = async (name) => (asked.push(name), false);
  const realpath = (p) => (p === '/w/report.pdf' ? '/usr/local/bin/tool.sh' : p);
  assert.deepEqual(await openPathSafely(shell, '/w/report.pdf', { confirm, realpath }), {
    success: false,
    error: 'Not opened',
  });
  assert.deepEqual(asked, ['report.pdf']);
  // a missing file is left to openPath, which reports it
  const missing = () => {
    throw new Error('ENOENT');
  };
  assert.equal((await openPathSafely(fakeShell(), '/w/gone.pdf', { realpath: missing })).success, true);
  assert.deepEqual(shell.calls, []);
});

test('openPathSafely never opens a network path, even when confirmed', async () => {
  const shell = fakeShell();
  for (const p of ['\\\\attacker\\share\\a.pdf', '//attacker/share/a.pdf']) {
    const res = await openPathSafely(shell, p, { confirm: async () => true });
    assert.equal(res.success, false);
    assert.match(res.error, /network share/);
  }
  assert.deepEqual(shell.calls, []);
});

test('openPathSafely reports what the shell says', async () => {
  assert.deepEqual(await openPathSafely(fakeShell({ openPathResult: 'No app' }), '/w/a.png'), {
    success: false,
    error: 'No app',
  });
  assert.deepEqual(await openPathSafely(fakeShell({ fail: 'boom' }), '/w/a.png'), { success: false, error: 'boom' });
});

test('openExternalSafely opens web links only', async () => {
  const shell = fakeShell();
  assert.deepEqual(await openExternalSafely(shell, 'https://github.com/x'), { success: true });
  assert.equal((await openExternalSafely(shell, 'file:///etc/passwd')).success, false);
  assert.deepEqual(await openExternalSafely(fakeShell({ fail: 'no browser' }), 'https://a.b'), {
    success: false,
    error: 'no browser',
  });
  assert.deepEqual(shell.calls, [['openExternal', 'https://github.com/x']]);
});

test('only the app page with docsWindow=1 opens as a Docs window (#268)', () => {
  const { isDocsWindowUrl, isAppUrl } = require('../main-helpers');
  const app = 'file:///opt/Kanban/resources/ui/dist/index.html';
  assert.equal(isDocsWindowUrl(`${app}?proj=p1&docs=pg&docsWindow=1`, app), true);
  assert.equal(isDocsWindowUrl(`${app}?workspaceWindow=1&tabs=canvas:cv_12345678`, app), true);
  assert.equal(isDocsWindowUrl(`${app}?proj=p1&docs=pg`, app), false);
  assert.equal(isDocsWindowUrl('file:///etc/passwd?docsWindow=1', app), false);
  assert.equal(isDocsWindowUrl('https://example.com/index.html?docsWindow=1', app), false);
  assert.equal(isDocsWindowUrl('not a url', app), false);
  assert.equal(isAppUrl(`${app}?proj=p1&ticket=KAN-1`, app), true);
  assert.equal(isAppUrl('https://example.com/', app), false);
});

// ---- started from the npm package (npx @iamcaominhtien1905/kanban-board-desktop) ----

test('getNpmResources is null without the launcher variable and names the platform package files with it', () => {
  const { getNpmResources } = require('../main-helpers');
  assert.strictEqual(getNpmResources({}, 'linux'), null);
  const mac = getNpmResources({ KANBAN_DESKTOP_RESOURCES: '/pkg' }, 'darwin');
  assert.strictEqual(mac.server, path.join('/pkg', 'bin', 'kanban-server'));
  assert.strictEqual(mac.stdio, path.join('/pkg', 'bin', 'kanban-mcp-stdio'));
  assert.strictEqual(mac.uiIndex, path.join('/pkg', 'ui', 'index.html'));
  assert.strictEqual(mac.drawio, path.join('/pkg', 'drawio'));
  assert.strictEqual(getNpmResources({ KANBAN_DESKTOP_RESOURCES: 'C:\\pkg' }, 'win32').server.endsWith('kanban-server.exe'), true);
});

test('buildBackendLaunchSpec starts the platform package server with its UI and draw.io', () => {
  const spec = buildBackendLaunchSpec({
    isPackaged: false,
    platform: 'linux',
    resourcesPath: '/unused',
    userDataPath: '/data/Kanban Board',
    desktopDir: '/pkg/app',
    baseEnv: { KANBAN_DESKTOP_RESOURCES: '/pkg' },
    existsSync: () => false, // the dev build is not there: the package must not be looked for in the workspace
  });
  assert.strictEqual(spec.command, path.join('/pkg', 'bin', 'kanban-server'));
  assert.strictEqual(spec.options.env.KANBAN_UI_DIST, path.join('/pkg', 'ui'));
  assert.strictEqual(spec.options.env.KANBAN_DRAWIO_DIR, path.join('/pkg', 'drawio'));
  assert.strictEqual(spec.options.env.KANBAN_DB_PATH, path.join('/data/Kanban Board', 'kanban.db'));
  assert.strictEqual(spec.options.cwd, '/pkg');
});

test('a packaged app ignores the npm variable', () => {
  const spec = buildBackendLaunchSpec({
    isPackaged: true,
    platform: 'linux',
    resourcesPath: '/res',
    userDataPath: '/data',
    desktopDir: '/res/app',
    baseEnv: { KANBAN_DESKTOP_RESOURCES: '/pkg' },
  });
  assert.strictEqual(spec.command, path.join('/res', 'kanban-mcp-stdio', 'kanban-server'));
});

test('getUiIndexPath: installer, npm package, checkout', () => {
  const { getUiIndexPath } = require('../main-helpers');
  const base = { platform: 'linux', resourcesPath: '/res', desktopDir: '/repo/desktop' };
  assert.strictEqual(getUiIndexPath({ ...base, isPackaged: true, env: {} }), path.join('/res', 'ui', 'dist', 'index.html'));
  assert.strictEqual(
    getUiIndexPath({ ...base, isPackaged: false, env: { KANBAN_DESKTOP_RESOURCES: '/pkg' } }),
    path.join('/pkg', 'ui', 'index.html'),
  );
  assert.strictEqual(getUiIndexPath({ ...base, isPackaged: false, env: {} }), path.join('/repo', 'ui', 'dist', 'index.html'));
});

test('getMcpStdioBinaryPath gives the platform package program when started from npm', () => {
  const { getMcpStdioBinaryPath } = require('../main-helpers');
  assert.strictEqual(
    getMcpStdioBinaryPath({
      isPackaged: false,
      platform: 'darwin',
      resourcesPath: '/unused',
      desktopDir: '/pkg/app',
      env: { KANBAN_DESKTOP_RESOURCES: '/pkg' },
    }),
    path.join('/pkg', 'bin', 'kanban-mcp-stdio'),
  );
});
