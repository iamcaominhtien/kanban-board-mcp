/** A wish for Home in words: whether it can be asked here, the call, and the layout that came back. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { client } from '../../api/client';
import { overlaps } from '../arrange/grid';
import { gridOf, nameOf } from '../arrange/useArrange';
import type { Box, Place } from '../layout';
import { WIDGETS } from '../widgets';

/** The longest wish the server takes. */
export const WISH_MAX = 500;

/** A layout Claude proposes, and what it says it changed. */
export interface Proposal {
  places: Place[];
  note: string;
}

export interface WishLine {
  text: string;
  bad?: boolean;
}

/** Why Claude cannot be asked: `null` when it can, `undefined` while that is not known. */
export function useWishOff(asked: boolean, allowed: boolean): string | null | undefined {
  const [missing, setMissing] = useState<string | null>();
  useEffect(() => {
    if (!asked || !allowed) return undefined;
    let live = true;
    client
      .get<{ ready: boolean; message: string }>('/api/home/wish')
      .then((r) => live && setMissing(r.data.ready ? null : r.data.message))
      // the send says what is wrong, if it still is
      .catch(() => live && setMissing(null));
    return () => {
      live = false;
    };
  }, [asked, allowed]);
  return allowed ? missing : 'Ask AI for a layout is off in Settings.';
}

/** The words of a call that gave no layout. */
function lineOf(error: unknown): WishLine {
  const answer = (error as { response?: { status?: number; data?: { detail?: unknown } } }).response;
  const words = answer?.data?.detail;
  if (typeof words === 'string' && answer?.status !== 500) return { text: words, bad: answer?.status !== 422 };
  return { text: "Claude didn't answer. Nothing changed.", bad: true };
}

/** An empty Ticket is stored with no ticket at all, or with ''. */
const sameTicket = (a: Place, b: Place) => (a.ticket || undefined) === (b.ticket || undefined);

/**
 * A Ticket Claude left as it was goes on picking its ticket itself. One that had none to show was not told to Claude:
 * it stays where nothing was put on it.
 */
function automatic(proposed: Place[], current: readonly Place[]): Place[] {
  const placed = proposed.map((place) => {
    const was = current.find((p) => p.auto !== undefined && p.id === place.id && sameTicket(p, place));
    return was ? { ...place, ticket: undefined, auto: was.auto } : place;
  });
  const waiting = current
    .filter((p) => p.auto !== undefined && !p.ticket)
    .filter((p) => !placed.some((other) => other.auto === p.auto || overlaps(other, p)))
    .map(({ ticket: _, ...p }) => p);
  return [...placed, ...waiting];
}

export interface WishOptions {
  box: Box;
  places: readonly Place[];
  waiting: number;
  onProposal: (proposal: Proposal) => void;
}

/** Sends one wish at a time; `stop` gives the one under way up. */
export function useWish({ box, places, waiting, onProposal }: WishOptions) {
  const [asking, setAsking] = useState(false);
  const [line, setLine] = useState<WishLine | null>(null);
  const call = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    call.current?.abort();
    call.current = null;
    setAsking(false);
  }, []);
  // a menu that closes gives its call up
  useEffect(() => stop, [stop]);

  const send = (wish: string) => {
    const words = wish.trim();
    if (!words || call.current) return;
    const own = new AbortController();
    call.current = own;
    setAsking(true);
    setLine(null);
    const body = {
      wish: words,
      grid: gridOf(box),
      widgets: WIDGETS.map(({ id, sizes }) => ({ id, name: nameOf(id), sizes })),
      current: places.filter((p) => p.auto === undefined || p.ticket).map(({ auto: _, ...p }) => p),
      waiting,
    };
    client
      .post<Proposal>('/api/home/wish', body, { signal: own.signal, rawKeys: ['widgets', 'current'] })
      .then((r) => call.current === own && onProposal({ ...r.data, places: automatic(r.data.places, places) }))
      .catch((error: unknown) => call.current === own && setLine(lineOf(error)))
      .finally(() => {
        if (call.current !== own) return;
        call.current = null;
        setAsking(false);
      });
  };

  return { asking, line, setLine, send, stop };
}
