import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/Toast';
import { DiagramsProvider } from './components/diagrams/DiagramsProvider';
import { SketchProvider } from './components/sketch/SketchProvider';
import { CanvasProvider } from './components/canvas/CanvasProvider';
import { PreviewProvider } from './components/preview/PreviewContext';
import App from './App.tsx';
import { DocsWindowApp } from './components/docs/DocsWindowApp';
import { WorkspaceWindowApp } from './components/workspace/WorkspaceWindowApp';
import { isWorkspaceWindow } from './components/workspace/workspaceWindow';
import { DatabaseDown } from './components/settings/database/DatabaseDown';
import { isDocsWindow } from './components/docs/docsWindow';
import { PublicPageApp } from './components/docs/PublicPageApp';
import { publicTokenOf } from './components/docs/publicView';
import './index.css';
import { installClientLogging } from './utils/clientLog';

// Home (View › Home) is a screen of its own, in a file of its own: the app does not load it
const HomeApp = lazy(() => import('./home/HomeApp'));
// `?home=1&cast=1`: every character and every state of them, on sample data
const CastPage = lazy(() => import('./home/characters/CastPage'));
// `?home=1&kit=1`: every widget and state with sample data, for development; a build leaves it out
const Kit = import.meta.env.DEV ? lazy(() => import('./home/kit/Kit')) : null;

// `?public=<token>`: a public page, read without signing in; it asks the server for that page and nothing else
const publicToken = publicTokenOf();
if (!publicToken) installClientLogging();

const queryClient = new QueryClient();
const isHome = !publicToken && new URLSearchParams(window.location.search).get('home') === '1';

/** The app, or one of its second windows. */
function AppWindow() {
  if (isWorkspaceWindow()) return <WorkspaceWindowApp />;
  return isDocsWindow() ? <DocsWindowApp /> : <App />;
}

/** Home, or one of its two pages of states. */
function homeScreen(params: URLSearchParams) {
  if (params.get('cast') === '1') return <CastPage state={params.get('state')} />;
  if (Kit && params.get('kit') === '1') return <Kit only={params.get('state')} />;
  return <HomeApp />;
}

/** What this address shows. */
function Screen() {
  if (publicToken) return <PublicPageApp token={publicToken} />;
  if (isHome) {
    const params = new URLSearchParams(window.location.search);
    return <Suspense fallback={null}>{homeScreen(params)}</Suspense>;
  }
  return (
    <>
      <AppWindow />
      <DatabaseDown />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <DiagramsProvider>
          <SketchProvider>
            <CanvasProvider>
              <PreviewProvider>
                <Screen />
              </PreviewProvider>
            </CanvasProvider>
          </SketchProvider>
        </DiagramsProvider>
      </ToastProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
