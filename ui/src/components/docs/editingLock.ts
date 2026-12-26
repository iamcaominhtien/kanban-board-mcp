/**
 * Which pages are open in an editor, among this person's windows: a Web Lock held while the editor is, which the
 * browser lets go however the window goes. Without the API (a plain-http address) no page counts as open.
 */
import { useEffect, useState } from 'react';

const nameOf = (pageId: string) => `docs-editing:${pageId}`;

/** Says that this window is editing the page, for as long as the caller is on screen. */
export function useEditingLock(pageId: string) {
  useEffect(() => {
    let done = () => {};
    const held = new Promise<void>((resolve) => (done = resolve));
    void navigator.locks?.request(nameOf(pageId), { mode: 'shared' }, () => held);
    return () => done();
  }, [pageId]);
}

/** Whether an editor of the page is open, in this window or another; false until the browser has answered. */
export function useOpenElsewhere(pageId: string): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let gone = false;
    const ask = () =>
      void navigator.locks?.query().then(
        ({ held = [] }) => !gone && setOpen(held.some((lock) => lock.name === nameOf(pageId))),
        () => undefined,
      );
    ask();
    // an editor this window has just left lets go a moment after the reading view has asked
    const again = setTimeout(ask, 500);
    return () => {
      gone = true;
      clearTimeout(again);
    };
  }, [pageId]);
  return open;
}
