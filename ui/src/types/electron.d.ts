interface UpdateInfo {
  version: string;
  notes: string;
  releaseUrl: string | null;
  assetName: string;
  assetSize: number;
  /** Linux: the app only links to the release page, it does not download or install. */
  linkOnly?: boolean;
  /** Set when the info comes from a check the user started from Settings. */
  manual?: boolean;
}

interface UpdateCheckResult {
  at: string;
  error: string | null;
}

interface UpdateStatus {
  currentVersion: string;
  lastCheck: UpdateCheckResult | null;
  info: UpdateInfo | null;
}

interface AppCommandMessage {
  command: string;
  [key: string]: unknown;
}

interface AppInfo {
  appName: string;
  version: string;
  backendRunning: boolean;
  osName: string;
  osVersion: string;
  arch: string;
  electron: string;
  chrome: string;
  language: string;
  window?: number[] | null;
}

interface Window {
  electronAPI?: {
    getBackendPort: () => Promise<number | null>;
    /** The secret that lets this window change the board; the server refuses every other caller (server/api_secret.py). */
    getApiSecret?: () => string;
    selectFolder?: () => Promise<string | null>;
    openPath?: (filePath: string) => Promise<{ success: boolean; error?: string | null }>;
    showItemInFolder?: (filePath: string) => Promise<{ success: boolean; error?: string | null }>;
    openExternal?: (url: string) => Promise<{ success: boolean; error?: string }>;
    onBackendReady?: (callback: (port: number) => void) => () => void;
    onBackendError?: (callback: (message: string) => void) => () => void;
    retryBackend?: () => Promise<number>;
    getUpdateInfo?: () => Promise<UpdateInfo | null>;
    getUpdateStatus?: () => Promise<UpdateStatus>;
    checkForUpdate?: () => Promise<{ info: UpdateInfo | null; lastCheck: UpdateCheckResult | null; error?: string }>;
    openReleasesPage?: () => Promise<void>;
    downloadUpdate?: () => Promise<{ filePath?: string; error?: string }>;
    installUpdate?: (filePath: string) => Promise<{ success: boolean; error?: string }>;
    onUpdateAvailable?: (callback: (info: UpdateInfo) => void) => () => void;
    onUpdateProgress?: (callback: (fraction: number) => void) => () => void;
    /** A command from the application menu (Settings page, New Ticket, a window, a toast…). Desktop only. */
    onAppCommand?: (callback: (message: AppCommandMessage) => void) => () => void;
    /** Tells the menu which view is on screen, for its check mark. */
    setAppState?: (state: { view: string }) => void;
    /** Home asks the app's window to do something (`home/actions.ts`). Desktop only. */
    homeAction?: (action: AppCommandMessage) => void;
    /** A question calls Home: the app plays the chosen sound; `false`: the page has to. Desktop only. */
    homeCallSound?: () => Promise<boolean>;
    /** The app's page listens for commands now: one that waited for the window is sent. Desktop only. */
    appCommandsReady?: () => void;
    /** What the system says about the moment, for Home. Desktop only. */
    getHomeState?: () => Promise<import('../home/desktop/view').SystemState>;
    onHomeState?: (callback: (state: import('../home/desktop/view').SystemState) => void) => () => void;
    /** Home on the desktop: the switch and the windows behind the icons. Desktop only. */
    homeDesktop?: {
      get: () => Promise<import('../home/desktop/view').DesktopView>;
      set: (
        change: Partial<import('../home/desktop/view').DesktopView>,
      ) => Promise<import('../home/desktop/view').DesktopView>;
      onChange: (callback: (view: import('../home/desktop/view').DesktopView) => void) => () => void;
      resume: () => void;
      acknowledge: () => void;
    };
    /**
     * Home on the desktop: each screen's setup (`desktop/home-screen-book.js`). `settings` and `view` give `null` where
     * there are no screens to set up. Desktop only.
     */
    homeScreens?: {
      settings: () => { settings: import('../home/settings').HomeSettings; adopt: boolean } | null;
      view: () => import('../home/desktop/screens').ScreensView | null;
      adopt: (before: import('../home/settings').HomeSettings | null) => boolean;
      write: (settings: import('../home/settings').HomeSettings) => boolean;
      act: (action: import('../home/desktop/screens').ScreenAction) => boolean;
      answer: (yes: boolean, key?: string) => boolean;
      helloShown: () => void;
      asking: (ids: string[]) => boolean | null;
      showNumbers: () => void;
      onChange: (callback: (view: import('../home/desktop/screens').ScreensView) => void) => () => void;
      onOpenSettings: (callback: () => void) => () => void;
      read: (request: {
        params: Record<string, string | number | undefined>;
        etag: string;
        since: number;
        maxAge: number;
        actor: string | null;
      }) => Promise<{ status: number; etag: string; body: string | null } | null>;
    };
    /** The window's zoom (View › Zoom In). Desktop only. */
    getZoomFactor?: () => number;
    /** Versions and system facts, for About and Report an Issue. */
    getAppInfo?: () => Promise<AppInfo>;
    /** Whether the computer is kept awake while an AI run is starting or running (View › Keep awake while AI runs). */
    getKeepAwake?: () => Promise<boolean>;
    /** Turn Keep awake while AI runs on or off; resolves to the new state. */
    setKeepAwake?: (on: boolean) => Promise<boolean>;
    platform: string;
  };
}
