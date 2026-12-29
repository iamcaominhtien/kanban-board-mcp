/**
 * "First part is ready to look at" opens a release at a picture: the bell notes which one, and the release page takes it
 * once, also when it is mounted a moment later.
 */
import { useEffect, useState } from 'react';

interface Wanted {
  release: string;
  ticket: string;
}

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

/** Asks the page of `release` to bring the picture of `ticket` into view. */
export function requestPictureFocus(release: string, ticket: string) {
  wanted = { release, ticket };
  for (const listener of listeners) listener();
}

/** The ticket whose picture was asked for in this release, and how to say it has been dealt with. */
export function usePictureFocus(release: string): [string | null, () => void] {
  const read = () => (wanted?.release === release ? wanted.ticket : null);
  const [ticket, setTicket] = useState(read);
  useEffect(() => {
    const listener = () => setTicket(read());
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  });
  const done = () => {
    wanted = null;
    setTicket(null);
  };
  return [ticket, done];
}
