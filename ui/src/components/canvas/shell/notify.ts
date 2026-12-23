import { createContext, useContext, useMemo } from 'react';
import { useToast } from '../../Toast';

/** Says what just happened, with one way to act on it. What it returns takes that message away, if it still shows. */
export type Say = (text: string, action?: { label: string; run: () => void }) => () => void;

/** Inside the canvas editor messages show above its tool bar; elsewhere (the large view) they are the app's own. */
export const SayContext = createContext<Say | null>(null);

export const LINK_COPIED = 'Link copied. Paste it in a ticket or a Docs page.';

/** Two parts of a message as one line: “Could not save. Try again.” */
export function oneLine(title: string, detail?: string): string {
  if (!detail) return title;
  return /[.!?…:]$/.test(title) ? `${title} ${detail}` : `${title}. ${detail}`;
}

/** `success` and `error` with the app's own signature, shown where the person is looking. */
export function useNotify() {
  const say = useContext(SayContext);
  const toast = useToast();
  return useMemo(
    () =>
      say
        ? {
            success: (title: string, detail?: string) => void say(oneLine(title, detail)),
            error: (title: string, detail?: string) => void say(oneLine(title, detail)),
          }
        : {
            success: (title: string, detail?: string) => void toast.success(title, detail),
            error: (title: string, detail?: string) => void toast.error(title, detail),
          },
    [say, toast],
  );
}
