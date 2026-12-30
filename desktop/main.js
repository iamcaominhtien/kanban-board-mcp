const electron = require('electron');
const { app, BrowserWindow, Menu, Notification, Tray, clipboard, ipcMain, dialog, nativeImage, powerMonitor, powerSaveBlocker, shell } = electron;
const os = require('node:os');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { registerMcpServer } = require('./vscode-setup');
const { parseExportArgs, runExportCli } = require('./export-svg');
const { setupUpdater, getUpdateState, checkNow } = require('./updater');
const { startNotifier, systemSettingsUrl } = require('./notifier');
const { buildMenuTemplate, buildDiagnosticsText, resolveCommand, VIEWS } = require('./menu');
const {
  StartupProfiler,
  buildBackendLaunchSpec,
  recordUploadsDir,
  resolveConfigPath,
  buildExportCommand,
  createPowerKeeper,
  getLegacyMcpStdioBinaryPath,
  getMcpStdioBinaryPath,
  isAppUrl,
  isDocsWindowUrl,
  openExternalSafely,
  openPathSafely,
  parseReadyPort,
  prepareProgramsPath,
  programsAreTemporary,
  shouldRecordUploadsDir,
  linuxStdioPaths,
  readPreferences,
  shouldRunVscodeSetup,
  shouldWriteSetupFlag,
  terminateBackendProcess,
  writePreferences,
  mergePreferences,
  askBeforeLosingDrafts,
  copyText,
  pickDataFolder,
  mayChangeBoard,
  withoutAppImageEnv,
} = require('./main-helpers');
const { createHomeWindow } = require('./home-window');
const { createDesktopHome } = require('./home');
const { createScreenBook } = require('./home-screen-book');
const { createNumbers } = require('./home-numbers');
const { createHomeReader } = require('./home-read');
const { createBridge } = require('./home-bridge');
const { createLinuxSignals } = require('./home-signals');
const { createHomeTray } = require('./home-tray');
const { savedWallpapers } = require('./home-prefs');
const { UNKNOWN } = require('./home-state');
const lifecycle = require('./home-lifecycle');
const kde = require('./native/linux-kde');

// Profiler records timestamps for each startup milestone.
// Logs are emitted to the console as [startup] <stage> +<N>ms
const profiler = new StartupProfiler();

// Only this app's window gets it (preload.js asks for it); the server reads it from its standard input
// (KANBAN_NO_API_SECRET=1 starts the app without it, should a window ever be locked out of its own board)
const apiSecret = process.env.KANBAN_NO_API_SECRET ? '' : crypto.randomBytes(24).toString('hex');
let mainWindow = null;
// Docs windows the board popped out (issue #268): they may change the board like the main window
const docsWindows = new Set();
let backendPort = null;
let backendProcess = null;
// What the page tells the menu so the check mark follows the view on screen
let currentView = null;
// The desktop notifier (notifier.js): started once the backend port is known, the only sender of OS notifications
let notifier = null;
// A notification clicked while no page was listening yet (the window had to be created): delivered when it is
let pendingOpen = null;
// "Keep awake while AI runs" (View menu), kept in a small JSON in the user data folder
let preferences = null;
const preferencesFile = () => path.join(app.getPath('userData'), 'preferences.json');
/** Draws each screen's number; made when first asked for. */
let homeNumbers = null;
/** Reads the board once for all pages behind the icons. */
const homeReader = createHomeReader({ port: () => backendPort, secret: () => apiSecret });
const preferencesNow = () => preferences || (preferences = readPreferences(preferencesFile()));
const keepAwakeOn = () => preferencesNow().keepAwake !== false;
// Home on the desktop (home.js), made once the app is ready: the screen and the tray need it
let desktopHome = null;
let quitting = false;
// Polls the board while it is up and holds the computer awake while an AI runs; told when the computer wakes
let powerKeeper = null;

// Where the packaged programs are (an AppImage keeps a copy of them in the data folder)
let programsPath = null;
function packagedProgramsPath() {
  if (!programsPath) {
    programsPath = prepareProgramsPath({
      env: process.env,
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      userDataPath: app.getPath('userData'),
      version: app.getVersion(),
    });
  }
  return programsPath;
}

function exportCommandForHere() {
  return buildExportCommand({ isPackaged: app.isPackaged, execPath: process.execPath, desktopDir: __dirname, env: process.env, noSandbox: app.commandLine.hasSwitch('no-sandbox') });
}

function startBackend() {
  profiler.mark('backend-spawn-start');
  return new Promise((resolve, reject) => {
    const configPath = resolveConfigPath(process.env, app.getPath('home'));
    const spec = buildBackendLaunchSpec({
      isPackaged: app.isPackaged,
      platform: process.platform,
      resourcesPath: process.resourcesPath,
      programsPath: packagedProgramsPath(),
      userDataPath: app.getPath('userData'),
      desktopDir: __dirname,
      baseEnv: process.env,
      exportCommand: exportCommandForHere(),
      configPath,
      apiSecret,
    });
    if (shouldRecordUploadsDir(process.platform)) recordUploadsDir(configPath, spec.options.env.KANBAN_UPLOADS_DIR);

    // Strip macOS quarantine attribute from packaged binary so it can be spawned
    if (process.platform === 'darwin' && app.isPackaged) {
      try {
        const { execFileSync } = require('node:child_process');
        execFileSync('/usr/bin/xattr', ['-d', 'com.apple.quarantine', spec.command], { stdio: 'ignore' });
      } catch { /* attribute may not exist — non-fatal */ }
    }

    // Ensure binary is executable (electron-builder may drop +x bit on some builds). An AppImage's copy in the data
    // folder already has its own mode, for this user only
    if (process.platform !== 'win32' && app.isPackaged && packagedProgramsPath() === process.resourcesPath) {
      try { fs.chmodSync(spec.command, 0o755); } catch { /* non-fatal */ }
    }

    let stderrOutput = '';
    let child;
    try {
      child = spawn(spec.command, spec.args, spec.options);
      profiler.mark('backend-spawned');
      if (apiSecret && child.stdin) {
        child.stdin.on('error', () => { /* the server exited before it read the secret */ });
        child.stdin.write(`${apiSecret}\n`);
      }
    } catch (spawnErr) {
      return reject(new Error(`spawn failed: ${spawnErr.code} — path: ${spec.command}`));
    }

    backendProcess = child;
    let output = '';
    let settled = false;
    let timeoutId;

    child.stdout.on('data', (data) => {
      output += data.toString();
      const port = parseReadyPort(output);
      if (port && !settled) {
        settled = true;
        clearTimeout(timeoutId);
        backendPort = port;
        profiler.mark('backend-ready');
        refreshMenu();
        resolve(backendPort);
      }
    });

    child.stderr.on('data', (data) => {
      const text = data.toString();
      stderrOutput += text;
      console.error('[backend]', text);
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeoutId);
        reject(new Error(`spawn error: ${err.code} (${err.message}) — path: ${spec.command}`));
      }
    });

    child.on('exit', (code, signal) => {
      console.log(`Backend exited with code ${code} signal ${signal}`);
      backendProcess = null;
      backendPort = null;
      // The notifier stops calling the old port; launchBackend gives it the new one once the backend is ready
      if (notifier) notifier.setPort(null);
      refreshMenu();
      if (!settled) {
        settled = true;
        clearTimeout(timeoutId);
        const detail = stderrOutput ? `\nStderr: ${stderrOutput.slice(0, 500)}` : '';
        reject(new Error(`Backend exited before READY signal (code ${code}, signal ${signal}) — path: ${spec.command}${detail}`));
      }
    });

    timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Backend startup timeout (120s) — path: ${spec.command}\nStderr so far: ${stderrOutput.slice(0, 500)}`));
      }
    }, 120000);
  });
}

/** `hidden`: a start at login with Home on shows no window; it is there for the clicks Home passes on. */
function createWindow({ hidden = false } = {}) {
  profiler.mark('window-create-start');
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // Linux takes the window's icon from here (macOS and Windows from the program itself)
    ...(process.platform === 'linux' && app.isPackaged && { icon: path.join(process.resourcesPath, 'icon.png') }),
    show: false,
  });

  // Always load from the local file — this is safe because:
  //   • The CSP header (injected via onHeadersReceived below) explicitly allows
  //     connect-src http://127.0.0.1:* (and ws:// for the sign-in terminal) so API calls to the backend work.
  //   • Loading from file:// means the window shows immediately without waiting
  //     for the server to boot.  The renderer handles the "backend not ready"
  //     state by showing a connecting overlay until it receives the backend-ready IPC.
  const uiPath = path.join(
    app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'),
    'ui', 'dist', 'index.html'
  );
  mainWindow.loadFile(uiPath);

  // One kind of second app window: Docs popped out of the board (index.html?docsWindow=1, issue #268). Any other link
  // the page opens in a new window (a link in a Docs page, a ticket, a comment) goes to the person's browser instead
  // of being dropped silently
  const appUrl = pathToFileURL(uiPath).href;
  const childWindowOptions = {
    width: 1240,
    height: 860,
    minWidth: 720,
    minHeight: 480,
    title: 'Kanban Board',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  };
  // View › Home. Not one of `docsWindows`, which are closed and told things together
  uiIndexFile = uiPath;
  homeWebPreferences = childWindowOptions.webPreferences;
  // smaller than this the board and its widgets no longer fit
  homeWindowOptions = { ...childWindowOptions, width: 1440, height: 900, minWidth: 1024, minHeight: 640, title: 'Home', backgroundColor: '#0e1a3a' };
  wireHomeWindow = (win) => {
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (!isAppUrl(url, appUrl)) void openExternalSafely(shell, url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    // the page is titled "Kanban Board"; this window stays "Home"
    win.on('page-title-updated', (event) => event.preventDefault());
  };
  const wireChildWindow = (win) => {
    docsWindows.add(win);
    win.webContents.on('will-prevent-unload', askBeforeLosingDrafts(dialog, win, () => (quitting = false)));
    win.on('closed', () => docsWindows.delete(win));
    // Child Docs / Workspace windows can pop out further child windows, focus the main window for board links,
    // or open external web links in the OS browser
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isDocsWindowUrl(url, appUrl)) {
        return { action: 'allow', overrideBrowserWindowOptions: childWindowOptions };
      }
      if (isAppUrl(url, appUrl) && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      } else if (!isAppUrl(url, appUrl)) {
        void openExternalSafely(shell, url);
      }
      return { action: 'deny' };
    });
    win.webContents.on('did-create-window', wireChildWindow);
    win.webContents.on('will-navigate', (event, url) => {
      if (!(url.startsWith('file://') || url.startsWith('http://127.0.0.1:'))) event.preventDefault();
    });
  };
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isDocsWindowUrl(url, appUrl)) {
      return { action: 'allow', overrideBrowserWindowOptions: childWindowOptions };
    }
    void openExternalSafely(shell, url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('did-create-window', wireChildWindow);
  // "Stay" also cancels a quit, so closing hides the window again afterwards
  mainWindow.webContents.on('will-prevent-unload', askBeforeLosingDrafts(dialog, mainWindow, () => (quitting = false)));
  // with Home on, the close button hides the window: Home goes on behind the desktop
  mainWindow.on('close', (event) => {
    if (!lifecycle.closeHides({ homeOn: Boolean(desktopHome?.active()), quitting })) return;
    event.preventDefault();
    mainWindow.hide();
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = url.startsWith('file://') || url.startsWith('http://127.0.0.1:');
    if (!allowed) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          [
            "default-src 'self'",
            // the board is a local app: an HTML embed (a srcdoc frame inherits this policy, a site is a page served from
            // 127.0.0.1 that gets it too) runs as it would in a browser tab: inline scripts, CDN libraries, fonts, images
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https:",
            "style-src 'self' 'unsafe-inline' https:",
            "font-src 'self' data: https:",
            "connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:* https: wss:",
            "img-src 'self' data: blob: http://127.0.0.1:* http://localhost:* https:",
            "media-src 'self' data: blob: http://127.0.0.1:* http://localhost:* https:",
            "frame-src 'self' http://127.0.0.1:* http://localhost:* https:",
            "worker-src 'self' blob:",
            "base-uri 'self'",
            "object-src 'none'",
          ].join('; ')
        ]
      }
    });
  });

  mainWindow.once('ready-to-show', () => {
    profiler.mark('window-first-paint');
    if (!hidden) mainWindow.show();
    if (notifier) notifier.refresh(); // the Windows taskbar overlay belongs to the window
  });

  if (process.env.ELECTRON_DEV === '1') {
    mainWindow.webContents.openDevTools();
  }

  const appPage = mainWindow.webContents;
  appPage.on('did-navigate', () => home.reloading(appPage));
  mainWindow.on('closed', () => {
    mainWindow = null;
    refreshMenu();
  });
  refreshMenu();
}

// ── Application menu ────────────────────────────────────────────────────────────────────────────────────────────
// The template is built in menu.js (pure, tested per platform); this part applies it and runs the commands.

function refreshMenu() {
  if (exportArgs) return; // the headless `--export-svg` run has no menu
  const template = buildMenuTemplate({
    platform: process.platform,
    appName: app.name || 'Kanban Board',
    version: app.getVersion(),
    backendRunning: Boolean(backendPort && backendProcess),
    windowOpen: Boolean(mainWindow && !mainWindow.isDestroyed()),
    currentView,
    keepAwake: keepAwakeOn(),
    homeDesktop: desktopHome?.supported() ? { on: desktopHome.view().on } : null,
    update: getUpdateState(),
    dispatch: handleMenuCommand,
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Set when the app's window is first made: what the Home window needs of it
let uiIndexFile = '';
let homeWindowOptions = {};
let homeWebPreferences = {};
let wireHomeWindow = null;
const home = createHomeWindow({
  BrowserWindow,
  options: () => homeWindowOptions,
  indexFile: () => uiIndexFile,
  wire: (win) => wireHomeWindow?.(win),
  getMain: () => mainWindow,
  createMain: () => createWindow(),
  send: (message) => {
    sendToPage(message);
    desktopHome?.raise();
  },
  hears: (sender) => Boolean(desktopHome?.owns(sender)),
});
ipcMain.on('home-action', (event, action) => home.ask(event, action));
ipcMain.on('app-commands-ready', (event) => home.ready(event));

function sendToPage(message) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('app-command', message);
}

const toastInPage = (variant, title, message, action) =>
  sendToPage({ command: 'toast', variant, title, message, action });

/** Opens a link in the browser; when that fails the address is copied instead (and a toast says so). */
async function openLink(url) {
  try {
    await shell.openExternal(url);
  } catch {
    const copied = await copyText(clipboard, url);
    toastInPage('warning', 'Could not open the browser', copied ? 'The address is copied instead. Paste it in a browser.' : `Open this address yourself: ${url}`);
  }
}

function logsDir() {
  return process.env.KANBAN_LOG_DIR || path.join(os.homedir(), '.kanban-board', 'logs');
}

/** Versions and system facts only. Used by Copy Diagnostics Info and the Report an Issue and About windows. */
function collectDiagnostics() {
  return {
    appName: app.name || 'Kanban Board',
    version: app.getVersion(),
    backendRunning: Boolean(backendPort && backendProcess),
    osName: { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[process.platform] || process.platform,
    osVersion: os.release(),
    arch: process.arch,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    language: app.getSystemLocale(), // the OS locale: the app ships only a few Chromium locales (package.json electronLanguages)
  };
}

async function copyDiagnostics() {
  if (await copyText(clipboard, buildDiagnosticsText(collectDiagnostics()))) toastInPage('success', 'Copied', 'Diagnostics info is on the clipboard.');
  else toastInPage('error', 'Could not copy', 'The clipboard refused the diagnostics info. Try again.');
}

async function openFolder(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const error = await shell.openPath(dir);
  if (error) toastInPage('error', 'Could not open the folder', error);
}

async function checkForUpdatesFromMenu() {
  const result = await checkNow();
  if (result.error) {
    toastInPage('error', "Couldn't check for updates", result.error, { label: 'Open releases page', command: 'open-releases' });
  } else if (!result.info) {
    toastInPage('success', "You're up to date", `Kanban Board ${app.getVersion()} is the latest version.`);
  } // else: the corner notice was sent by the updater
}

function handleMenuCommand(id, payload) {
  const action = resolveCommand(id, payload);
  if (action.type === 'link') return void openLink(action.url);
  if (action.type === 'renderer') return sendToPage(action.message);
  switch (action.name) {
    case 'open-home':
      return void home.open();
    case 'home-desktop':
      return void switchHomeFromMenu();
    case 'home-settings':
      return void desktopHome?.openSettings();
    case 'open-logs':
      return void openFolder(logsDir());
    case 'open-data':
      return void openFolder(app.getPath('userData'));
    case 'copy-diagnostics':
      return void copyDiagnostics();
    case 'new-window':
      return void (mainWindow ? mainWindow.show() : createWindow());
    case 'maximize':
      if (mainWindow) mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
      return undefined;
    case 'check-updates':
      return void checkForUpdatesFromMenu();
    case 'keep-awake':
      return void setKeepAwake(!keepAwakeOn());
    default:
      return undefined;
  }
}

/** False when it could not be written. */
function savePreference(change) {
  const file = preferencesFile();
  const { written, kept } = mergePreferences({
    file: readPreferences(file),
    own: preferencesNow(),
    change,
    holds: singleInstance.held(),
  });
  preferences = kept;
  return writePreferences(file, written);
}

// View › Keep awake while AI runs, and the chip in the page that mirrors it (design ai-story-flow R2)
function setKeepAwake(on) {
  savePreference({ keepAwake: Boolean(on) });
  if (powerKeeper) powerKeeper.tick(); // switching it off releases the computer at once
  refreshMenu();
  return keepAwakeOn();
}

ipcMain.handle('keep-awake-get', () => keepAwakeOn());
ipcMain.handle('keep-awake-set', (_event, on) => setKeepAwake(on));

// IPC: the page reports which view is on screen (for the check mark in View)
ipcMain.on('app-state', (_event, state) => {
  const view = state && typeof state.view === 'string' && VIEWS.some((v) => v.id === state.view) ? state.view : null;
  if (view !== currentView) {
    currentView = view;
    refreshMenu();
  }
});

async function startHome() {
  await launchBackend();
  desktopHome.start();
}

// ── Home on the desktop ─────────────────────────────────────────────────────────────────────────────────────────
// home.js decides; this part gives it the app's windows, the tray and the system, and hears the pages.

/** The app's window, shown and in front; made again when it is closed. */
function showBoard() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// only while Home is on, a second start shows the board of the running app instead
const singleInstance = lifecycle.createSingleInstance(app, (_event, argv) => {
  if (!argv.includes(lifecycle.BACKGROUND_FLAG)) showBoard();
});

/** Starting with the computer; a start from there has no window. A failure is logged: Home works without it. */
function startWithComputer(on) {
  // the switches this run was started with (a data folder, no sandbox) belong to the next one too
  const flags = lifecycle.startFlags(process.argv.slice(app.isPackaged ? 1 : 2));
  // an AppImage is started as its file, not as the program inside its temporary mount
  const program = process.env.APPIMAGE ? [process.env.APPIMAGE] : [process.execPath, ...(app.isPackaged ? [] : [__dirname])];
  try {
    lifecycle.setStartWithComputer({
      platform: process.platform,
      on,
      app,
      command: [...program, ...flags],
      configHome: process.env.XDG_CONFIG_HOME || path.join(app.getPath('home'), '.config'),
    });
  } catch (error) {
    console.error('[home] starting with the computer could not be changed:', error.message);
  }
}

function createKdeHomeLayer() {
  if (!kde.supported()) return null;
  return kde.createKdeLayer({
    plasma: kde.createPlasma({ env: withoutAppImageEnv(process.env) }),
    saved: () => savedWallpapers(preferencesNow()),
    save: (saved) => savePreference({ homeKde: { saved } }),
  });
}

/** The menu and the app's pages read Home's state again; the second start follows the switch. */
function homeDesktopChanged() {
  if (desktopHome.active()) singleInstance.take();
  else singleInstance.release();
  refreshMenu();
  const view = desktopHome.view();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('home-desktop', view);
  home.tell('home-desktop', view);
}

/** The app's window and the Home window read the screens again; the pages behind the icons are told by Home itself. */
function homeScreensChanged() {
  for (const win of [mainWindow, home.current()]) {
    if (win && !win.isDestroyed()) win.webContents.send('home-screens', desktopHome.screens.view(win.webContents));
  }
}

/** The windows of "Show numbers", made the first time they are asked for. */
function screenNumbers() {
  homeNumbers ??= createNumbers({ BrowserWindow, windowOptions: () => homeWebPreferences, indexFile: () => uiIndexFile });
  return homeNumbers;
}

function makeDesktopHome() {
  return createDesktopHome({
    BrowserWindow,
    screen: electron.screen,
    book: createScreenBook({ screen: electron.screen, read: preferencesNow, save: savePreference }),
    numbers: screenNumbers,
    screensChanged: homeScreensChanged,
    layer: createKdeHomeLayer(),
    createBridge,
    createSignals: (set) => createLinuxSignals({ set, powerMonitor, env: withoutAppImageEnv(process.env) }),
    createTray: (actions) => createHomeTray({ Tray, Menu, nativeImage, actions }),
    read: preferencesNow,
    save: savePreference,
    windowOptions: () => homeWebPreferences,
    indexFile: () => uiIndexFile,
    wire: (win) => wireHomeWindow?.(win),
    openFallback: (query) => home.open(query),
    startWithComputer,
    // Home changes the system's wallpaper, so only one copy of the app may have it
    claim: () => singleInstance.take(),
    refused: (why) =>
      void dialog.showMessageBox(mainWindow ?? undefined, {
        type: 'info',
        message: 'Home was not turned on',
        detail:
          why === 'unsaved'
            ? 'The settings could not be saved. Check the disk, then try again.'
            : 'Another Kanban Board is running. Quit it first, then try again.',
      }),
    openBoard: showBoard,
    showDesktop: () => mainWindow?.minimize(),
    quit: () => app.quit(),
    changed: homeDesktopChanged,
    tell: (channel, payload) => home.tell(channel, payload),
  });
}

// View › Home on the desktop. The first time it opens the page that says what will change (in the app's window)
async function switchHomeFromMenu() {
  const view = desktopHome.view();
  if (view.on) await desktopHome.turnOff();
  else if (view.introduced) await desktopHome.turnOn();
  else sendToPage({ command: 'home-desktop-first' });
  // a click already flipped the check mark: show what is true
  refreshMenu();
}

/** The app's window or a page of Home: who may resume Home or say a line was read. */
const fromHome = (event) =>
  fromOwnWindow(event) || Boolean(desktopHome?.owns(event.sender)) || Boolean(home.current() && event.sender === home.current().webContents);

ipcMain.handle('home-state-get', (event) => (desktopHome ? desktopHome.state(event.sender) : { ...UNKNOWN }));
ipcMain.handle('home-desktop-get', async () => {
  if (!desktopHome) return { supported: false, on: false };
  // answered at once: what Plasma says about the wallpaper follows, and the page is told if it changed
  void desktopHome.refreshOtherWallpaper();
  return desktopHome.view();
});
ipcMain.handle('home-desktop-set', (event, change) => {
  if (!desktopHome) return { supported: false, on: false };
  return fromOwnWindow(event) ? desktopHome.set(change) : desktopHome.view();
});
ipcMain.handle('home-call-sound', (event) => Boolean(fromHome(event) && notifier?.questionSound()));

// Home on the desktop: each screen's setup. Reads and writes are synchronous, as the browser's own store is.
const onHomeScreens = (channel, answer, otherwise) =>
  ipcMain.on(`home-screens-${channel}`, (event, ...given) => {
    // a synchronous message with no reply would leave the page waiting for good
    try {
      event.returnValue = desktopHome && fromHome(event) ? (answer(event.sender, ...given) ?? otherwise) : otherwise;
    } catch (err) {
      console.error(`[home] home-screens-${channel}:`, err.message);
      event.returnValue = otherwise;
    }
  });
onHomeScreens('settings', (sender) => desktopHome.screens.settings(sender), null);
onHomeScreens('view', (sender) => desktopHome.screens.view(sender), null);
onHomeScreens('adopt', (_sender, before) => desktopHome.screens.adopt(before), false);
onHomeScreens('write', (sender, settings) => desktopHome.screens.write(sender, settings), false);
onHomeScreens('act', (_sender, action) => desktopHome.screens.act(action ?? {}), false);
onHomeScreens('answer', (sender, yes, key) => desktopHome.screens.answer(sender, yes === true, key), false);
onHomeScreens('hello', (sender) => desktopHome.screens.helloShown(sender), false);
// no answer is `null`: the page then goes by what it was last told
onHomeScreens('asking', (sender, ids) => desktopHome.screens.ask(sender, ids), null);
onHomeScreens('numbers', () => desktopHome.screens.showNumbers(), false);
// the pages behind the icons read the board through the app, so that several screens do not each ask the server
ipcMain.handle('home-read', (event, request) => (desktopHome?.owns(event.sender) ? homeReader.read(request ?? {}) : null));
ipcMain.on('home-desktop-resume', (event) => {
  if (fromHome(event)) desktopHome?.resume();
});
ipcMain.on('home-desktop-ack', (event) => {
  if (fromHome(event)) desktopHome?.acknowledge();
});

// IPC: facts for the About and Report an Issue windows (the same as Copy Diagnostics Info)
ipcMain.handle('get-app-info', () => ({
  ...collectDiagnostics(),
  window: mainWindow && !mainWindow.isDestroyed() ? mainWindow.getSize() : null,
}));

// ── Desktop notifications ───────────────────────────────────────────────────────────────────────────────────────
// Clicking a notice brings the window up (created again if it was closed, macOS) and hands the row to the page, which
// opens the thing itself (ticket, run, account). `payload` is the feed row ({...row, action} for a button), a group
// ({group: true, ids, needs, title}), or null for the test notice.
function openFromNotification(payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    pendingOpen = payload;
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (payload) mainWindow.webContents.send('notifications:open', payload);
}

function ensurePowerKeeper() {
  if (powerKeeper) return;
  powerKeeper = createPowerKeeper({
    powerSaveBlocker,
    getPort: () => backendPort,
    getApiSecret: () => apiSecret,
    getKeepAwake: keepAwakeOn,
  });
  powerKeeper.start();
  // After the computer slept the board looks at the runs it thinks are going and ends the ones whose CLI is gone
  powerMonitor.on('resume', () => void powerKeeper.wake());
}

function ensureNotifier(port) {
  if (notifier) return void notifier.setPort(port);
  notifier = startNotifier({
    Notification,
    app,
    nativeImage,
    platform: process.platform,
    apiSecret,
    port,
    getWindow: () => mainWindow,
    onOpen: openFromNotification,
    hideWords: () => Boolean(desktopHome?.screens.hidesWords()),
  });
}

const fromOwnWindow = (event) => Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);

// IPC: the page says who the person is (sent as X-Actor); kept in memory only
ipcMain.handle('notifications-set-actor', (event, name) => {
  if (!fromOwnWindow(event) || !notifier) return false;
  notifier.setActor(name);
  return true;
});

// IPC: {supported, permission: 'granted' | 'denied' | 'default'} for Settings › Notifications
ipcMain.handle('notifications-status', () => {
  if (notifier) return notifier.status();
  const supported = Notification.isSupported();
  return { supported, permission: supported ? 'granted' : 'denied' };
});

// IPC: Send a test — shown now, past the 20 s limit and quiet hours; {ok, reason?}
ipcMain.handle('notifications-test', async () => {
  if (!notifier) ensureNotifier(backendPort);
  return notifier.test();
});

// IPC: the system page where notifications are allowed; false where there is none (Linux)
ipcMain.handle('notifications-open-settings', async () => {
  const url = systemSettingsUrl(process.platform);
  if (!url) return false;
  try {
    await shell.openExternal(url);
    return true;
  } catch {
    return false;
  }
});

// The page started listening for notifications:open: deliver a click that arrived before it did
ipcMain.on('notifications-ready', (event) => {
  if (!fromOwnWindow(event) || !pendingOpen) return;
  const payload = pendingOpen;
  pendingOpen = null;
  event.sender.send('notifications:open', payload);
});

// IPC: renderer asks for backend port
ipcMain.handle('get-backend-port', () => backendPort);

// IPC: the page asks for the secret that lets it change the board (server/api_secret.py). Synchronous, so the first
// request already carries it; only the app's own windows get an answer.
ipcMain.on('get-api-secret', (event) => {
  const own = mayChangeBoard(event.sender, mainWindow, docsWindows, home.current()) || desktopHome?.owns(event.sender);
  event.returnValue = own ? apiSecret : '';
});

// IPC: renderer asks to start the backend again after a failure ("Try again" on the splash)
let backendLaunching = false;
ipcMain.handle('retry-backend', async () => {
  if (backendLaunching) return;
  if (backendPort && backendProcess) {
    // Already running: just tell the (possibly reloaded) renderer again
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('backend-ready', backendPort);
    home.tell('backend-ready', backendPort);
    desktopHome?.tell('backend-ready', backendPort);
    return;
  }
  backendLaunching = true;
  try {
    await launchBackend();
  } finally {
    backendLaunching = false;
  }
});

// IPC: renderer asks to open a folder picker dialog
ipcMain.handle('select-folder', () => {
  const startIn = (preferences || readPreferences(preferencesFile())).lastFolderParent || app.getPath('home');
  // the preferences are read again after the dialog: the person may have changed one while it was open
  return pickDataFolder(dialog, mainWindow, startIn, (parent) => savePreference({ lastFolderParent: parent }));
});

// IPC: open a file with system default application
ipcMain.handle('open-path', (_event, filePath) =>
  openPathSafely(shell, filePath, { confirm: confirmOpenAnyway, realpath: fs.realpathSync }),
);

/** Ask, in a system dialog the page cannot answer, before opening a file that could run a program. */
async function confirmOpenAnyway(name) {
  const options = {
    type: 'warning',
    buttons: ['Cancel', 'Open anyway'],
    defaultId: 0,
    cancelId: 0,
    message: `Open ${name}?`,
    detail: 'This kind of file can run programs on your computer. Open it only if you trust the person who added it.',
  };
  const { response } = mainWindow
    ? await dialog.showMessageBox(mainWindow, options)
    : await dialog.showMessageBox(options);
  return response === 1;
}

// IPC: reveal a file in Finder / Explorer
ipcMain.handle('show-item-in-folder', async (_event, filePath) => {
  if (!filePath || typeof filePath !== 'string') return { success: false, error: 'Invalid path' };
  try {
    shell.showItemInFolder(filePath);
    return { success: true, error: null };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// IPC: open external URL in default browser
ipcMain.handle('open-external', (_event, url) => openExternalSafely(shell, url));

function launchBackend() {
  return startBackend()
    .then((port) => {
      backendPort = port; // Set the global port immediately for any future lookups
      ensureNotifier(port);
      ensurePowerKeeper();

      // VS Code MCP setup — one-time, packaged builds only
      const setupFlag = path.join(app.getPath('userData'), '.vscode-mcp-setup-done');
      const setupFlagExists = fs.existsSync(setupFlag);
      const dbPath = path.join(app.getPath('userData'), 'kanban.db');
      const exportCommand = exportCommandForHere();
      const binaryOptions = {
        isPackaged: app.isPackaged,
        platform: process.platform,
        resourcesPath: packagedProgramsPath(),
        desktopDir: __dirname,
      };
      if (programsAreTemporary({ env: process.env, resourcesPath: process.resourcesPath, programsPath: binaryOptions.resourcesPath })) {
        console.warn('[mcp] the programs are only in the AppImage mount: the editor entries are left as they are');
      } else if (shouldRunVscodeSetup({ isPackaged: app.isPackaged, setupFlagExists })) {
        const result = registerMcpServer(getMcpStdioBinaryPath(binaryOptions), dbPath, { exportCommand });
        if (shouldWriteSetupFlag(result)) {
          try {
            fs.writeFileSync(setupFlag, new Date().toISOString(), 'utf8');
          } catch { /* non-fatal */ }
        }
      } else if (app.isPackaged) {
        // Older versions registered the single-file binary, which is now a folder.
        registerMcpServer(getMcpStdioBinaryPath(binaryOptions), dbPath, {
          migrateFromCommand: [
            getLegacyMcpStdioBinaryPath(binaryOptions),
            ...linuxStdioPaths({ platform: process.platform, userDataPath: app.getPath('userData') }),
          ],
          exportCommand,
        });
      }

      // Notify renderer that the backend is accepting requests
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('backend-ready', port);
      }
      home.tell('backend-ready', port);
      desktopHome?.tell('backend-ready', port);

      profiler.mark('backend-ready-sent');
      console.log('[startup] summary', JSON.stringify(profiler.summary()));
    })
    .catch((err) => {
      console.error('[startup] backend failed:', err.message);
      profiler.mark('backend-error');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('backend-error', err.message);
      }
      // Do not quit — the renderer shows an error state so the user
      // can see what went wrong instead of the app silently disappearing.
    });
}

// `--export-svg` / `--export-png`: a headless run the backend asks for to draw a diagram's picture with the editor itself, or a page an AI drew (no window,
// no backend of its own). Every other start is the normal app.
const exportArgs = parseExportArgs(process.argv);

if (exportArgs) {
  app.whenReady().then(() => runExportCli(require('electron'), exportArgs));
} else {
  app.whenReady().then(() => {
    profiler.mark('app-ready');
    // Windows shows an app's notifications only under its App User Model ID (the installer's appId)
    if (process.platform === 'win32') app.setAppUserModelId('com.kanbanboard.app');
    // macOS shows the system About window (Linux uses these too); Windows gets the in-app one
    app.setAboutPanelOptions({
      applicationName: app.name || 'Kanban Board',
      applicationVersion: app.getVersion(),
      copyright: '© 2026 Cao Minh Tiến · MIT licence',
      website: 'https://github.com/iamcaominhtien/kanban-board-mcp',
    });
    setupUpdater(() => mainWindow, refreshMenu);
    // The menu is set before the window opens. Developer tools are View › Toggle Developer Tools, which only
    // works while this app is in front (it used to be a system-wide shortcut)
    desktopHome = makeDesktopHome();
    // with Home on, a second start only brings the first one's board up
    if (desktopHome.active() && !singleInstance.take()) return void app.quit();
    refreshMenu();
    createWindow({ hidden: lifecycle.startsHidden({ argv: process.argv, homeOn: desktopHome.active() }) });

    // it catches its own errors and shows them in the window; Home comes back either way, so the tray is there
    void startHome();

    app.on('activate', () => {
      // Home alone is not the app: a click on the dock icon brings the app's window back
      if (BrowserWindow.getAllWindows().length === 0 || (!mainWindow && (home.isOpen() || desktopHome.active()))) createWindow();
      else if (desktopHome.active()) showBoard();
    });
  });
}

// From here on a close is a close: Home on only hides the window while the app stays
app.on('before-quit', () => {
  quitting = true;
});

// macOS keeps the app — and the notifier — running with every window closed; quitting stops both. So does Home on
app.on('window-all-closed', () => {
  const homeOn = Boolean(desktopHome?.active());
  if (!exportArgs && lifecycle.quitsWithoutWindows({ platform: process.platform, homeOn })) app.quit();
});

// Not `before-quit`: a window may still be asking whether to stay, and the server must answer it if it does
app.on('will-quit', () => {
  desktopHome?.shutdown();
  if (notifier) notifier.stop();
  if (powerKeeper) powerKeeper.stop();
  if (terminateBackendProcess(backendProcess)) {
    backendProcess = null;
  }
});
