/** "When clicked" in the Properties tab: the frame a click on the selected element goes to in Present. */
import type { CanvasDoc, DeletedEntry } from '../../../api/canvases';
import { setAttribute, together } from '../edit/source';
import { idOf } from '../edit/session';
import type { OneStep, PartsApi } from '../edit/parts';
import { layerName } from '../edit/tree';
import { LINK, linkOf, linkState, titleFrom } from '../links';
import { orderedBoards } from '../planeMath';
import { orderedPages } from '../shell/names';
import { menuAt, type Entries, type MenuAt } from '../shell/PopMenu';
import { ShellIcon } from '../shell/ShellIcon';
import shell from '../shell/Shell.module.css';
import styles from './Props.module.css';

/** What the section needs from the canvas around the open frame. */
export interface LinkDeps {
  doc: CanvasDoc;
  /** "Recently deleted", to say what a link led to. */
  deleted: DeletedEntry[];
  showMenu: (at: MenuAt, entries: Entries, label: string, testId: string) => void;
  /** Put an entry of "Recently deleted" back. */
  bringBack: (entryId: string, name: string) => void;
  say: (text: string, action?: { label: string; run: () => void }) => void;
}

/** An address a link element already goes to outside the canvas. */
export const WEB = /^(https?:|mailto:|tel:)/i;

/** "When clicked": where an element goes in Present, and what to do when that frame is gone. */
export function LinkSection({
  el,
  boardId,
  api,
  links,
}: {
  el: HTMLElement;
  /** The open frame. */
  boardId: string;
  api: PartsApi;
  links: LinkDeps;
}) {
  const { doc, deleted, showMenu, bringBack, say } = links;
  const to = linkOf(el);
  const here = doc.boards.find((b) => b.id === boardId);
  if (!here) return null;
  const state = to ? linkState(doc, to, deleted) : null;
  const broken = !!state && state.kind !== 'frame';
  const value = !state
    ? 'Do nothing'
    : state.kind === 'frame'
      ? titleFrom(doc, state.board, here.page)
      : state.kind === 'deleted'
        ? 'Frame was deleted'
        : 'Frame is not on this canvas';

  const set = (next: string | null, after?: (step: OneStep) => void) => {
    const step: OneStep = {};
    // a link goes to one place: an address typed before gives way to the frame
    const web = next !== null && el.localName === 'a' && WEB.test(el.getAttribute('href') ?? '');
    api.write(
      [el],
      ([x]) =>
        (s) =>
          together(s, [
            (now) => setAttribute(now, idOf(x), LINK, next),
            ...(web ? [(now: string) => setAttribute(now, idOf(x), 'href', '#')] : []),
          ]),
      step,
      () => after?.(step),
    );
  };
  const remove = () => {
    const name = layerName(el);
    set(null, (step) =>
      say(`Removed the link from “${name}”.`, {
        label: 'Undo',
        run: () => step.tag !== undefined && api.undoTo(step.tag),
      }),
    );
  };

  const pick = (button: HTMLElement) => {
    const frame = (id: string, label: string) => ({
      label,
      icon: 'frame' as const,
      checked: id === to || undefined,
      off: id === boardId ? 'A link goes to another frame' : undefined,
      run: () => set(id),
      testId: `link-to-${id}`,
    });
    // the frame you are in comes last: it cannot be picked
    const mine = [
      ...orderedBoards(doc, here.page)
        .filter((b) => b.id !== boardId)
        .map((b) => frame(b.id, b.name)),
      frame(boardId, `${here.name} (this frame)`),
    ];
    const others = orderedPages(doc.pages)
      .filter((p) => p.id !== here.page)
      .flatMap((p) => orderedBoards(doc, p.id).map((b) => frame(b.id, titleFrom(doc, b, here.page))));
    const entries: Entries = [
      { label: 'Do nothing', checked: !to || undefined, run: () => to && remove(), testId: 'link-none' },
    ];
    // with one frame on the canvas there is nothing to go to
    if (doc.boards.length > 1) entries.push('sep', ...mine, ...(others.length ? (['sep', ...others] as Entries) : []));
    showMenu(menuAt(button), entries, 'Go to frame', 'link-menu');
  };

  return (
    <section className={styles.group} aria-label="When clicked" data-testid="props-link">
      <h4 className={styles.section}>When clicked</h4>
      <div className={styles.body}>
        <div className={styles.label}>
          <span>Go to frame</span>
          <button
            type="button"
            className={`${styles.field} ${styles.choose} ${broken ? styles.broken : ''}`}
            aria-haspopup="menu"
            aria-label={`Go to frame: ${value}`}
            onClick={(e) => pick(e.currentTarget)}
            data-testid="props-link-to"
          >
            <span className={styles.chosen}>{value}</span>
            <ShellIcon name="down" size={14} />
          </button>
        </div>
        {!broken && <p className={styles.muted}>Works in Present.</p>}
        {!broken && doc.boards.length < 2 && <p className={styles.muted}>Add another frame to link to it.</p>}
        {broken && (
          <>
            <p className={styles.gone} role="status">
              {state?.kind === 'deleted'
                ? 'The frame this went to was deleted. In Present, clicking says so.'
                : 'The frame this went to is not on this canvas. In Present, clicking says so.'}
            </p>
            <div className={styles.actions}>
              {state?.kind === 'deleted' && (
                <button
                  type="button"
                  className={shell.btn}
                  onClick={() => bringBack(state.entryId, state.name)}
                  data-testid="props-link-back"
                >
                  Bring it back
                </button>
              )}
              <button type="button" className={shell.btn} onClick={remove} data-testid="props-link-remove">
                Remove link
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
