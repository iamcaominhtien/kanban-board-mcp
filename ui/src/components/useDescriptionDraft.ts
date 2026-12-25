/**
 * A ticket description typed just before a reload: kept in the browser until the server has it, and offered back when
 * the ticket is opened again, as an idea page offers its text back.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  dropDraft,
  dropSlot,
  keepDraft,
  nextDraft,
  ownSlot,
  setAside,
  withOpenWindows,
  type PageDraft,
} from '../utils/leftoverDrafts';
import { currentActor } from './notifications/notificationUi';

/** Where one person's unsent description of one ticket is kept. */
const prefixOf = (ticketId: string) => `ticket-draft:${ticketId}:${encodeURIComponent(currentActor().toLowerCase())}:`;

/**
 * The unsent description of the open ticket.
 * @param ticketId - The open ticket, if any.
 * @param saved - The description as last read from the server.
 */
export function useDescriptionDraft(ticketId: string | undefined, saved: string) {
  const [offer, setOffer] = useState<(PageDraft & { ticketId: string }) | null>(null);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  // the text last sent: what is typed after it is written on it, though the server has not answered yet
  const sent = useRef<{ ticketId: string; value: string } | null>(null);

  // `answered`: an offer was just answered, and this window's own slot holds what is on its way to the server
  const look = useCallback((id: string, answered = false) => {
    withOpenWindows((open) => {
      const prefix = prefixOf(id);
      const found = nextDraft(prefix, savedRef.current, open);
      if (!found || (answered && found.slot === ownSlot(prefix))) return setOffer(null);
      setOffer({ ...setAside(prefix, found), ticketId: id });
    });
  }, []);

  useEffect(() => {
    setOffer(null);
    if (ticketId) look(ticketId);
  }, [ticketId, look]);

  // the server turned out to hold the offered text after all
  useEffect(() => {
    if (offer && offer.ticketId === ticketId && offer.text === saved) {
      dropSlot(offer.slot!, offer.text);
      setOffer(null);
    }
  }, [offer, saved, ticketId]);

  /** Stores what is typed, before anything is sent. */
  const keep = useCallback((id: string, text: string) => {
    // the text the server is known to hold, and the one on its way to it: it may have arrived or not
    const base = savedRef.current;
    const also = sent.current?.ticketId === id ? sent.current.value : undefined;
    if (text === (also ?? base)) dropDraft(prefixOf(id));
    else keepDraft(prefixOf(id), { text, base, also });
  }, []);

  /** Sends `text` through `send`, and forgets the stored copy once the server has taken it. */
  const track = useCallback((id: string, text: string, send: () => Promise<unknown>) => {
    sent.current = { ticketId: id, value: text };
    // resolves even when the ticket is closed by then
    return send().then(
      () => dropDraft(prefixOf(id), text),
      (error: unknown) => {
        sent.current = null;
        throw error;
      },
    );
  }, []);

  /** The offer is answered: the text was taken or thrown away. */
  const settle = useCallback(() => {
    if (!offer) return;
    dropSlot(offer.slot!, offer.text);
    setOffer(null);
    look(offer.ticketId, true);
  }, [offer, look]);

  return { offer: offer && offer.ticketId === ticketId ? offer : null, keep, track, settle };
}
