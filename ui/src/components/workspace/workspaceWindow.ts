/**
 * Unified multi-window & multi-tab workspace for Canvas and Docs (`?workspaceWindow=1`).
 *
 * - Each independent window holds an ordered list of tabs (`canvas` or `doc`) persisted in the URL query string
 *   (`?workspaceWindow=1&tabs=c:cv_xxx,d:proj:page&active=0`) so reloads keep every tab intact.
 * - Multiple independent windows can be opened side by side (each gets a unique window name).
 * - `openInWorkspaceTab(tab)` sends an `add-tab` message over BroadcastChannel to the most recently active open
 *   workspace window, or opens a fresh window if none answers within 160 ms.
 */

export const WORKSPACE_WINDOW_PARAM = 'workspaceWindow';
const CHANNEL = 'kanban-workspace-window';
const MARK = 'kanbanWorkspaceWindow';

export type WorkspaceTab =
  | { kind: 'canvas'; canvasId: string; title?: string; pageId?: string }
  | { kind: 'doc'; projectId: string; pageId?: string | null; title?: string };

export type WorkspaceMessage =
  | { type: 'ping'; reqId: string }
  | { type: 'pong'; reqId: string; windowId: string; lastActive: number }
  | { type: 'add-tab'; targetWindowId: string; tab: WorkspaceTab };

type Listener = (msg: WorkspaceMessage) => void;

/** Whether this browser/Electron window is a multi-tab Workspace window. */
export function isWorkspaceWindow(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get(WORKSPACE_WINDOW_PARAM) === '1';
}

/** Stable deduplication key for a tab. */
export function tabKey(tab: WorkspaceTab): string {
  return tab.kind === 'canvas' ? `c:${tab.canvasId}` : `d:${tab.projectId}:${tab.pageId ?? ''}`;
}

/** Serialize one tab into a compact URL token. */
export function encodeTab(tab: WorkspaceTab): string {
  if (tab.kind === 'canvas') {
    return tab.pageId ? `c:${tab.canvasId}@${tab.pageId}` : `c:${tab.canvasId}`;
  }
  return tab.pageId ? `d:${tab.projectId}:${tab.pageId}` : `d:${tab.projectId}`;
}

/** Parse one URL token back into a WorkspaceTab (null when malformed). */
export function decodeTab(raw: string): WorkspaceTab | null {
  const s = raw.trim();
  if (s.startsWith('c:')) {
    const rest = s.slice(2);
    const [canvasId, pageId] = rest.split('@');
    if (!canvasId || !/^cv_[a-zA-Z0-9_-]+$/.test(canvasId)) return null;
    return { kind: 'canvas', canvasId, pageId: pageId || undefined };
  }
  if (s.startsWith('d:')) {
    const rest = s.slice(2);
    const idx = rest.indexOf(':');
    if (idx === -1) {
      return rest ? { kind: 'doc', projectId: rest, pageId: null } : null;
    }
    const projectId = rest.slice(0, idx);
    const pageId = rest.slice(idx + 1) || null;
    return projectId ? { kind: 'doc', projectId, pageId } : null;
  }
  return null;
}

/** Build the URL of a Workspace window with its tabs and active tab index. */
export function workspaceWindowUrl(tabs: WorkspaceTab[], active = 0, base: string = window.location.href): string {
  const url = new URL(base);
  url.hash = '';
  url.search = '';
  url.searchParams.set(WORKSPACE_WINDOW_PARAM, '1');
  if (tabs.length) {
    url.searchParams.set('tabs', tabs.map(encodeTab).join(','));
    const clamped = Math.max(0, Math.min(tabs.length - 1, active));
    url.searchParams.set('active', String(clamped));
  }
  return url.toString();
}

/** Parse `{ tabs, active }` out of a window's query string. */
export function parseWorkspaceUrl(search: string = window.location.search): { tabs: WorkspaceTab[]; active: number } {
  const params = new URLSearchParams(search);
  const raw = params.get('tabs') ?? '';
  const tabs = raw
    .split(',')
    .map(decodeTab)
    .filter((t): t is WorkspaceTab => t !== null);
  const activeRaw = Number(params.get('active') ?? '0');
  const active = Number.isFinite(activeRaw) && tabs.length ? Math.max(0, Math.min(tabs.length - 1, activeRaw)) : 0;
  return { tabs, active };
}

let channel: BroadcastChannel | null | undefined;
const listeners = new Set<Listener>();
const openedWindows = new Set<Window>();

function getChannel(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  try {
    channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    channel = null;
  }
  channel?.addEventListener('message', (e: MessageEvent) => deliver(e.data));
  if (typeof window !== 'undefined') {
    window.addEventListener('message', (e: MessageEvent) => {
      if (e.origin !== window.location.origin && !(e.origin === 'null' && window.location.protocol === 'file:')) return;
      if (e.data && typeof e.data === 'object' && e.data[MARK]) deliver(e.data.msg);
    });
  }
  return channel;
}

function deliver(raw: unknown) {
  if (!raw || typeof raw !== 'object' || typeof (raw as { type?: unknown }).type !== 'string') return;
  for (const fn of [...listeners]) fn(raw as WorkspaceMessage);
}

/** Broadcast a workspace message to other open windows. */
export function sendWorkspaceMessage(msg: WorkspaceMessage): void {
  const ch = getChannel();
  try {
    ch?.postMessage(msg);
  } catch {
    /* ignore closed channel */
  }
  if (typeof window === 'undefined') return;
  const target = window.location.protocol === 'file:' ? '*' : window.location.origin;
  const peers: Window[] = [];
  if (window.opener && !window.opener.closed) peers.push(window.opener as Window);
  for (const w of openedWindows) {
    if (w.closed) openedWindows.delete(w);
    else peers.push(w);
  }
  for (const w of peers) {
    try {
      w.postMessage({ [MARK]: true, msg }, target);
    } catch {
      /* ignore gone peer */
    }
  }
}

/** Subscribe to workspace window messages. */
export function onWorkspaceMessage(fn: Listener): () => void {
  getChannel();
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Always open a brand-new independent Workspace window containing `tabs`. */
export function openInNewWindow(tabs: WorkspaceTab | WorkspaceTab[], active = 0): Window | null {
  const list = Array.isArray(tabs) ? tabs : [tabs];
  const url = workspaceWindowUrl(list, active);
  const name = `kanban-ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const win = window.open(url, name, 'width=1280,height=860,resizable=yes');
  if (win) openedWindows.add(win);
  return win;
}

/**
 * Open `tab` as a new tab in the most recently active Workspace window. If no Workspace window is currently open,
 * opens a new Workspace window with that tab.
 */
export function openInWorkspaceTab(tab: WorkspaceTab): Promise<'tab' | 'window'> {
  return new Promise((resolve) => {
    const reqId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let best: { windowId: string; lastActive: number } | null = null;
    const off = onWorkspaceMessage((msg) => {
      if (msg.type === 'pong' && msg.reqId === reqId) {
        if (!best || msg.lastActive >= best.lastActive) {
          best = { windowId: msg.windowId, lastActive: msg.lastActive };
        }
      }
    });
    sendWorkspaceMessage({ type: 'ping', reqId });
    window.setTimeout(() => {
      off();
      if (best) {
        sendWorkspaceMessage({ type: 'add-tab', targetWindowId: best.windowId, tab });
        resolve('tab');
      } else {
        openInNewWindow(tab);
        resolve('window');
      }
    }, 160);
  });
}
