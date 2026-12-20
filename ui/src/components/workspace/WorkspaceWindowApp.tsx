import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useCanvas as useCanvasQuery } from '../../api/canvases';
import { useDocsPage } from '../../api/docs';
import { useProject } from '../../api/projects';
import { useBackendStatus } from '../../hooks/useBackendStatus';
import { useSSEInvalidation } from '../../hooks/useSSEInvalidation';
import { useTheme } from '../../hooks/useTheme';
import { currentActor } from '../canvas/CanvasProvider';
import { DocsSpace } from '../docs/DocsSpace';
import { Splash } from '../Splash';
import { CanvasesDirectory } from './CanvasesDirectory';
import { DocsDirectory } from './DocsDirectory';
import {
  onWorkspaceMessage,
  openInNewWindow,
  parseWorkspaceUrl,
  sendWorkspaceMessage,
  tabKey,
  workspaceWindowUrl,
  type WorkspaceTab,
} from './workspaceWindow';
import styles from './WorkspaceWindow.module.css';

const CanvasEditor = lazy(() => import('../canvas/CanvasEditor').then((m) => ({ default: m.CanvasEditor })));

/** Renders a single tab's live title (auto-resolved from React Query cache). */
function TabLabel({ tab }: { tab: WorkspaceTab }) {
  const canvasQ = useCanvasQuery(tab.kind === 'canvas' ? tab.canvasId : '');
  const docQ = useDocsPage(tab.kind === 'doc' ? (tab.pageId ?? null) : null);
  const projQ = useProject(tab.kind === 'doc' ? tab.projectId : '');

  if (tab.kind === 'canvas') {
    return <span className={styles.tabTitle}>{canvasQ.data?.title || tab.title || tab.canvasId}</span>;
  }
  const title = docQ.data?.title || tab.title || (projQ.data ? `Docs · ${projQ.data.name}` : 'Docs');
  return <span className={styles.tabTitle}>{title}</span>;
}

/** Renders a Docs tab inside the workspace window. */
function DocTabPane({ projectId, pageId }: { projectId: string; pageId: string | null }) {
  const proj = useProject(projectId).data;
  const [reqPage, setReqPage] = useState<string | null>(pageId);

  useEffect(() => {
    setReqPage(pageId);
  }, [pageId]);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: 12, gap: 12, background: 'var(--bg, #EEF3EF)' }}>
      <DocsSpace
        projectId={projectId}
        projectName={proj?.name ?? ''}
        requestedPageId={reqPage}
        onRequestHandled={() => setReqPage(null)}
        onOpenTicket={(ticketId) => {
          const url = new URL(window.location.href);
          url.hash = '';
          url.search = '';
          url.searchParams.set('proj', projectId);
          url.searchParams.set('ticket', ticketId);
          window.open(url.toString(), '_blank');
        }}
      />
    </div>
  );
}

/**
 * Multi-tab, multi-window Workspace host (`?workspaceWindow=1`): holds any mix of Canvas and Docs tabs,
 * syncs them into the URL for reload resilience, lets you pop any tab into its own window, and accepts new tabs
 * sent from the main board via BroadcastChannel.
 */
export function WorkspaceWindowApp() {
  useSSEInvalidation();
  useTheme();
  const { status, errorMessage, retry } = useBackendStatus();

  const initial = useRef(parseWorkspaceUrl());
  const [tabs, setTabs] = useState<WorkspaceTab[]>(initial.current.tabs);
  const [active, setActive] = useState<number>(initial.current.active);
  const [showPicker, setShowPicker] = useState<boolean>(initial.current.tabs.length === 0);
  const [pickerKind, setPickerKind] = useState<'canvases' | 'docs'>('canvases');
  const windowIdRef = useRef(`ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);
  const lastActiveRef = useRef<number>(Date.now());

  // Track last interaction / focus so `openInWorkspaceTab` picks the most recently used window
  useEffect(() => {
    const touch = () => {
      lastActiveRef.current = Date.now();
    };
    window.addEventListener('focus', touch);
    window.addEventListener('pointerdown', touch);
    return () => {
      window.removeEventListener('focus', touch);
      window.removeEventListener('pointerdown', touch);
    };
  }, []);

  // Sync tabs & active index into the URL so Cmd+R restores everything
  useEffect(() => {
    try {
      const next = workspaceWindowUrl(tabs, active);
      const u = new URL(next);
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    } catch {
      /* ignore */
    }
  }, [tabs, active]);

  const addOrFocusTab = useCallback((tab: WorkspaceTab) => {
    setShowPicker(false);
    setTabs((prev) => {
      const k = tabKey(tab);
      const idx = prev.findIndex((t) => tabKey(t) === k);
      if (idx !== -1) {
        setActive(idx);
        return prev;
      }
      setActive(prev.length);
      return [...prev, tab];
    });
  }, []);

  const closeTab = useCallback(
    (idx: number) => {
      setTabs((prev) => {
        const next = prev.filter((_, i) => i !== idx);
        if (!next.length) {
          setActive(0);
          setShowPicker(true);
        } else if (idx <= active) {
          setActive(Math.max(0, active - 1));
        }
        return next;
      });
    },
    [active],
  );

  const popOutTab = useCallback(
    (idx: number) => {
      const tab = tabs[idx];
      if (!tab) return;
      openInNewWindow(tab);
      closeTab(idx);
    },
    [tabs, closeTab],
  );

  // Listen to BroadcastChannel for `ping` and `add-tab` from the main board or other windows
  useEffect(() => {
    return onWorkspaceMessage((msg) => {
      if (msg.type === 'ping') {
        sendWorkspaceMessage({
          type: 'pong',
          reqId: msg.reqId,
          windowId: windowIdRef.current,
          lastActive: lastActiveRef.current,
        });
      } else if (msg.type === 'add-tab' && msg.targetWindowId === windowIdRef.current) {
        addOrFocusTab(msg.tab);
        try {
          window.focus();
        } catch {
          /* ignore */
        }
      }
    });
  }, [addOrFocusTab]);

  const currentTab = !showPicker ? tabs[active] : undefined;
  const isDark = currentTab?.kind === 'canvas';

  useEffect(() => {
    if (!currentTab) document.title = 'Kanban Workspace';
    else if (currentTab.kind === 'canvas') document.title = `Canvas · ${currentTab.title || currentTab.canvasId}`;
    else document.title = `Docs · ${currentTab.title || 'Page'}`;
  }, [currentTab]);

  const splash = <Splash status={status} errorMessage={errorMessage} onRetryBackend={retry} />;
  if (status !== 'ready') return splash;

  return (
    <div className={`${styles.shell} ${isDark ? styles.shellDark : ''}`} data-testid="workspace-window">
      {splash}
      <header className={styles.tabBar} role="tablist" aria-label="Workspace tabs">
        {tabs.map((t, idx) => {
          const isOn = !showPicker && idx === active;
          return (
            <div
              key={`${tabKey(t)}-${idx}`}
              role="tab"
              aria-selected={isOn}
              className={`${styles.tab} ${isOn ? styles.tabOn : ''}`}
              onClick={() => {
                setShowPicker(false);
                setActive(idx);
              }}
            >
              <span className={`${styles.tabKind} ${t.kind === 'canvas' ? styles.kindCanvas : styles.kindDoc}`}>
                {t.kind === 'canvas' ? 'C' : 'D'}
              </span>
              <TabLabel tab={t} />
              {tabs.length > 1 && (
                <button
                  type="button"
                  className={styles.tabMiniBtn}
                  title="Move tab to a new window"
                  aria-label="Move tab to a new window"
                  onClick={(e) => {
                    e.stopPropagation();
                    popOutTab(idx);
                  }}
                >
                  ↗
                </button>
              )}
              <button
                type="button"
                className={styles.tabMiniBtn}
                title="Close tab"
                aria-label="Close tab"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(idx);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className={styles.addBtn}
          title="Open another Canvas or Doc in a new tab"
          aria-label="New tab"
          onClick={() => setShowPicker((v) => (tabs.length ? !v : true))}
        >
          +
        </button>
        <span className={styles.spacer} />
        <button
          type="button"
          className={styles.winBtn}
          title="Open another independent Workspace window"
          onClick={() => openInNewWindow([])}
        >
          ↗ New window
        </button>
      </header>

      <main className={styles.main}>
        {showPicker || !currentTab ? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div className={styles.pickerHead}>
              <button
                type="button"
                className={`${styles.pickerTab} ${pickerKind === 'canvases' ? styles.pickerTabOn : ''}`}
                onClick={() => setPickerKind('canvases')}
              >
                Canvases
              </button>
              <button
                type="button"
                className={`${styles.pickerTab} ${pickerKind === 'docs' ? styles.pickerTabOn : ''}`}
                onClick={() => setPickerKind('docs')}
              >
                Docs
              </button>
            </div>
            {pickerKind === 'canvases' ? (
              <CanvasesDirectory
                compact
                onOpenCanvas={(item) => addOrFocusTab({ kind: 'canvas', canvasId: item.id, title: item.title })}
                onOpenInTab={(item) => addOrFocusTab({ kind: 'canvas', canvasId: item.id, title: item.title })}
              />
            ) : (
              <DocsDirectory
                compact
                onOpenDoc={(item) =>
                  addOrFocusTab({ kind: 'doc', projectId: item.projectId, pageId: item.id, title: item.title })
                }
                onOpenInTab={(item) =>
                  addOrFocusTab({ kind: 'doc', projectId: item.projectId, pageId: item.id, title: item.title })
                }
              />
            )}
          </div>
        ) : currentTab.kind === 'canvas' ? (
          <Suspense fallback={<div style={{ margin: 'auto', color: '#8ea195' }}>Loading canvas…</div>}>
            <CanvasEditor
              key={currentTab.canvasId}
              canvasId={currentTab.canvasId}
              request={{
                ownerKind: 'doc',
                ownerId: '',
                canvasId: currentTab.canvasId,
                pageId: currentTab.pageId,
              }}
              variant="page"
              inline
              me={currentActor()}
              onClose={() => closeTab(active)}
            />
          </Suspense>
        ) : (
          <DocTabPane
            key={`${currentTab.projectId}:${currentTab.pageId ?? ''}`}
            projectId={currentTab.projectId}
            pageId={currentTab.pageId ?? null}
          />
        )}
      </main>
    </div>
  );
}
