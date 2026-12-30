import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/Toast';
import { DiagramsProvider } from './components/diagrams/DiagramsProvider';
import { SketchProvider } from './components/sketch/SketchProvider';
import { CanvasProvider } from './components/canvas/CanvasProvider';
import { PreviewProvider } from './components/preview/PreviewContext';
import { publicTokenOf } from './components/docs/publicView';
import './index.css';
import { installClientLogging } from './utils/clientLog';

// The board and Home (View › Home) are screens of their own, each in a file of its own: neither loads the other.
// Home stays in memory behind the desktop icons all day, so it must not bring the board's code and styles with it.
const BoardScreen = lazy(() => import('./BoardScreen'));
const HomeApp = lazy(() => import('./home/HomeApp'));
// `?lock=1`: the lock screen, to look at
const LockPage = lazy(() => import('./home/lock/LockPage'));
// `?home=1&cast=1`: every character and every state of them, on sample data
const CastPage = lazy(() => import('./home/characters/CastPage'));
// `?home=1&number=2`: the big number one screen shows while Settings asks which screen is which
const ScreenNumber = lazy(() => import('./home/ScreenNumber').then((m) => ({ default: m.ScreenNumber })));
// `?home=1&kit=1`: every widget and state with sample data, for development; a build leaves it out
const Kit = import.meta.env.DEV ? lazy(() => import('./home/kit/Kit')) : null;

// `?public=<token>`: a public page, read without signing in; it asks the server for that page and nothing else
const publicToken = publicTokenOf();
if (!publicToken) installClientLogging();

const queryClient = new QueryClient();
const isHome = !publicToken && new URLSearchParams(window.location.search).get('home') === '1';
const isLock = !publicToken && new URLSearchParams(window.location.search).get('lock') === '1';

/** Home, one of its two pages of states, or the number of a screen. */
function homeScreen(params: URLSearchParams) {
  if (params.get('cast') === '1') return <CastPage state={params.get('state')} />;
  if (Kit && params.get('kit') === '1') return <Kit only={params.get('state')} />;
  const number = params.get('number');
  if (number) return <ScreenNumber number={number} until={Number(params.get('until')) || undefined} />;
  return <HomeApp />;
}

/** What this address shows. */
function Screen() {
  if (isLock) return <LockPage />;
  if (isHome) return homeScreen(new URLSearchParams(window.location.search));
  return <BoardScreen publicToken={publicToken} />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <DiagramsProvider>
          <SketchProvider>
            <CanvasProvider>
              <PreviewProvider>
                <Suspense fallback={null}>
                  <Screen />
                </Suspense>
              </PreviewProvider>
            </CanvasProvider>
          </SketchProvider>
        </DiagramsProvider>
      </ToastProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
