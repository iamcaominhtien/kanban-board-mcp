const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Returns the backend HTTP port (set after the server starts).
  // May return null if called before the backend is ready.
  getBackendPort: () => ipcRenderer.invoke('get-backend-port'),

  // The secret that lets this window change the board (the server refuses every other caller)
  getApiSecret: () => ipcRenderer.sendSync('get-api-secret'),

  // Subscribe to backend events: ready comes again when the server starts again, on another port; an error once.
  // Returns a cleanup function to deregister the listener.
  onBackendReady: (callback) => {
    const handler = (_event, port) => callback(port);
    ipcRenderer.on('backend-ready', handler);
    return () => ipcRenderer.removeListener('backend-ready', handler);
  },
  onBackendError: (callback) => {
    const handler = (_event, message) => callback(message);
    ipcRenderer.once('backend-error', handler);
    return () => ipcRenderer.removeListener('backend-error', handler);
  },

  // Starts the backend again after a startup failure (events are re-sent to the renderer).
  retryBackend: () => ipcRenderer.invoke('retry-backend'),

  // Keep the computer awake while AI runs (View menu); the AI Team chip reads and switches it
  getKeepAwake: () => ipcRenderer.invoke('keep-awake-get'),
  setKeepAwake: (on) => ipcRenderer.invoke('keep-awake-set', Boolean(on)),

  // Opens a native folder picker; returns the selected path or null
  selectFolder: () => ipcRenderer.invoke('select-folder'),

  // Opens a local file using the OS default application (e.g. Excel for .xlsx, Word for .docx)
  openPath: (filePath) => ipcRenderer.invoke('open-path', filePath),
  // Reveals a local file in Finder / Explorer
  showItemInFolder: (filePath) => ipcRenderer.invoke('show-item-in-folder', filePath),

  // Opens an external URL in the default web browser
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Auto-update (GitHub releases)
  getUpdateInfo: () => ipcRenderer.invoke('update-get'),
  // { currentVersion, lastCheck: { at, error } | null, info } — for Settings → Updates
  getUpdateStatus: () => ipcRenderer.invoke('update-status'),
  checkForUpdate: () => ipcRenderer.invoke('update-check'),
  // Opens the latest GitHub release in the browser, for downloading the installer by hand
  openReleasesPage: () => ipcRenderer.invoke('update-open-releases'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: (filePath) => ipcRenderer.invoke('update-install', filePath),
  onUpdateAvailable: (callback) => {
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('update-available', handler);
    return () => ipcRenderer.removeListener('update-available', handler);
  },
  onUpdateProgress: (callback) => {
    const handler = (_event, fraction) => callback(fraction);
    ipcRenderer.on('update-progress', handler);
    return () => ipcRenderer.removeListener('update-progress', handler);
  },

  // Application menu: a command from the menu for the page to run ({command, ...}), and what the page tells the menu
  onAppCommand: (callback) => {
    const handler = (_event, message) => callback(message);
    ipcRenderer.on('app-command', handler);
    return () => ipcRenderer.removeListener('app-command', handler);
  },
  setAppState: (state) => ipcRenderer.send('app-state', state),
  // Home: a click on it asks the app's window to act; the app's page says when it listens for such commands
  homeAction: (action) => ipcRenderer.send('home-action', action),
  // a question calls Home: the app plays the chosen sound, once a minute; false: the page has to play it itself
  homeCallSound: () => ipcRenderer.invoke('home-call-sound'),
  // Home on the desktop: what the system says about the moment (covered, locked, battery, ...), and the switch with
  // the state of the windows behind the icons
  getHomeState: () => ipcRenderer.invoke('home-state-get'),
  onHomeState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('home-state', handler);
    return () => ipcRenderer.removeListener('home-state', handler);
  },
  homeDesktop: {
    get: () => ipcRenderer.invoke('home-desktop-get'),
    // {on?, startWithComputer?, displays?}; resolves to the new view
    set: (change) => ipcRenderer.invoke('home-desktop-set', change),
    onChange: (callback) => {
      const handler = (_event, view) => callback(view);
      ipcRenderer.on('home-desktop', handler);
      return () => ipcRenderer.removeListener('home-desktop', handler);
    },
    resume: () => ipcRenderer.send('home-desktop-resume'),
    // the person read the line Home shows about the desktop
    acknowledge: () => ipcRenderer.send('home-desktop-ack'),
  },
  // Home on the desktop: each screen's setup. `null` from `settings` or `view`: this computer has no screens to set up.
  homeScreens: {
    settings: () => ipcRenderer.sendSync('home-screens-settings'),
    view: () => ipcRenderer.sendSync('home-screens-view'),
    adopt: (before) => ipcRenderer.sendSync('home-screens-adopt', before),
    write: (settings) => ipcRenderer.sendSync('home-screens-write', settings),
    // {do: 'change'|'copy'|'undo'|'swap'|'forget', key?, from?, change?}
    act: (action) => ipcRenderer.sendSync('home-screens-act', action),
    // "Is this Screen 2?": yes or no
    // `key` names the asked screen when Settings answers for another one
    answer: (yes, key) => ipcRenderer.sendSync('home-screens-answer', yes, key),
    helloShown: () => ipcRenderer.sendSync('home-screens-hello'),
    // the open questions this page knows of, so that one screen has the AI step forward
    asking: (ids) => ipcRenderer.sendSync('home-screens-asking', ids),
    showNumbers: () => ipcRenderer.sendSync('home-screens-numbers'),
    onChange: (callback) => {
      const handler = (_event, view) => callback(view);
      ipcRenderer.on('home-screens', handler);
      return () => ipcRenderer.removeListener('home-screens', handler);
    },
    onOpenSettings: (callback) => {
      const handler = () => callback();
      ipcRenderer.on('home-screens-open', handler);
      return () => ipcRenderer.removeListener('home-screens-open', handler);
    },
    // {params, etag, since, maxAge, actor}; resolves to {status, etag, body}
    read: (request) => ipcRenderer.invoke('home-read', request),
  },
  // the text zoom of the window (View > Zoom In): Home grows with it
  getZoomFactor: () => webFrame.getZoomFactor(),
  appCommandsReady: () => ipcRenderer.send('app-commands-ready'),
  // Versions and system facts for About and Report an Issue (never tickets, paths, keys or logs)
  getAppInfo: () => ipcRenderer.invoke('get-app-info'),

  // Desktop notifications (desktop/notifier.js in the main process sends them; the page never does)
  notifications: {
    // Who the person is (sent as X-Actor by the notifier); resolves to true once the notifier has it
    setActor: (name) => ipcRenderer.invoke('notifications-set-actor', name),
    // { supported: boolean, permission: 'granted' | 'denied' | 'default' }
    status: () => ipcRenderer.invoke('notifications-status'),
    // "Send a test": { ok: boolean, reason?: string }
    test: () => ipcRenderer.invoke('notifications-test'),
    // Opens System Settings › Notifications (macOS) or Settings › Notifications (Windows); false on Linux
    openSystemSettings: () => ipcRenderer.invoke('notifications-open-settings'),
    // A notice was clicked: the row ({...row, action} for a button, {group: true, ids, needs, title} for a grouped
    // notice). Returns a cleanup function.
    onOpen: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('notifications:open', handler);
      ipcRenderer.send('notifications-ready');
      return () => ipcRenderer.removeListener('notifications:open', handler);
    },
  },

  // Platform info
  platform: process.platform,
});
