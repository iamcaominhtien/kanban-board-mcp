import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { resolveOrigin } from '../api/resolveOrigin';
import { NOT_THE_PAGES_BEING_READ } from '../api/aiLog';
import { applyAiEvent } from '../api/aiRunCache';
import { createBatcher } from './invalidationBatcher';
import { keysFor, topicsOf } from './invalidationTopics';

/**
 * Subscribe to server events, reconnecting on failure. The AI's typed events (`ai.step`, `ai.run`, `ai.message`)
 * patch the cache (api/aiRunCache.ts); every other announcement invalidates React Query caches.
 */
export function useSSEInvalidation() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let es: EventSource | undefined;
    let retryTimeout: ReturnType<typeof setTimeout>;
    let mounted = true;

    // An AI editing the board fires a burst of events: refetch once per burst, and while a run keeps streaming (an
    // event a second) no more than once a second.
    const batcher = createBatcher((topics) => {
      const keys = keysFor(topics);
      if (!keys) void queryClient.invalidateQueries(NOT_THE_PAGES_BEING_READ);
      else keys.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
    });
    function handleMessage(event: MessageEvent<string>) {
      // A run's steps, states and messages carry their data: patch the cache instead of refetching.
      if (applyAiEvent(queryClient, event.data)) return;
      batcher.push(topicsOf(event.data));
    }

    // A tab that slept (laptop lid, background throttling) may hold a dead stream and miss changes.
    function handleVisible() {
      if (document.visibilityState !== 'visible' || !mounted) return;
      if (!es || es.readyState === EventSource.CLOSED) {
        clearTimeout(retryTimeout);
        connect();
      } else {
        queryClient.invalidateQueries(NOT_THE_PAGES_BEING_READ);
      }
    }

    function connect() {
      if (!mounted) return;
      // Re-resolve on every attempt (not just once) - in Electron the real
      // port is only known after the backend-ready IPC event fires, which
      // can happen after this effect first runs. Re-resolving on each retry
      // means a stale/wrong origin self-corrects instead of looping forever.
      const origin = resolveOrigin();
      es = new EventSource(`${origin}/events`);
      queryClient.invalidateQueries(NOT_THE_PAGES_BEING_READ);

      es.onmessage = handleMessage;

      es.onerror = () => {
        if (es) es.close();
        retryTimeout = setTimeout(connect, 3000);
      };
    }

    connect();
    document.addEventListener('visibilitychange', handleVisible);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisible);
      clearTimeout(retryTimeout);
      batcher.cancel();
      if (es) {
        es.close();
        // @ts-expect-error: intentionally nulling to prevent late callbacks
        es = null;
      }
    };
  }, [queryClient]);
}
