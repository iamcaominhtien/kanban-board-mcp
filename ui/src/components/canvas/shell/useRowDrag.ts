import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/** The row a dragged one would stand before, from the middles of the rows; `rows.length` for the end. */
export function dropAt(middles: number[], y: number): number {
  const at = middles.findIndex((m) => y < m);
  return at < 0 ? middles.length : at;
}

/**
 * Drag a row of a list to another place with the mouse or a pen. The list scrolls near its edges, Escape or a release
 * outside the list cancels, and a line shows the new place. (A finger scrolls the list; the row's menu moves it.)
 * @param list - The element that scrolls; its rows carry `data-row` with their id.
 * @param on - Whether rows can be dragged now.
 * @param onDrop - The dragged id and the one it goes before (null: the end).
 */
export function useRowDrag(
  list: RefObject<HTMLElement | null>,
  on: boolean,
  onDrop: (id: string, before: string | null) => void,
) {
  const [state, setState] = useState<{ id: string; at: number } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const dragged = useRef(false);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback(
    (e: React.PointerEvent, id: string) => {
      dragged.current = false;
      if (!on || e.button !== 0 || e.pointerType === 'touch') return;
      if ((e.target as HTMLElement).closest('input, [data-no-drag]')) return;
      const from = e.clientY;
      let y = from;
      let at = -1;
      let timer: number | undefined;
      const rows = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []);
      const look = () => {
        const r = list.current?.getBoundingClientRect();
        if (!r) return;
        if (y < r.top + 28) list.current!.scrollTop -= 10;
        else if (y > r.bottom - 28) list.current!.scrollTop += 10;
        at = dropAt(
          rows().map((el) => {
            const b = el.getBoundingClientRect();
            return b.top + b.height / 2;
          }),
          y,
        );
        setState((s) => (s?.id === id && s.at === at ? s : { id, at }));
      };
      const move = (ev: PointerEvent) => {
        y = ev.clientY;
        if (!dragged.current) {
          if (Math.abs(y - from) <= 4) return;
          dragged.current = true;
          timer = window.setInterval(look, 40);
        }
        look();
      };
      const end = () => {
        window.clearInterval(timer);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', end);
        window.removeEventListener('keydown', key, true);
        stop.current = null;
        setState(null);
      };
      const up = (ev: PointerEvent) => {
        const was = dragged.current;
        const ids = rows().map((el) => el.dataset.row as string);
        const r = list.current?.getBoundingClientRect();
        const inside = !!r && ev.clientX >= r.left - 8 && ev.clientX <= r.right + 8;
        end();
        if (!was || !inside || at < 0) return;
        const before = ids[at] ?? null;
        const place = ids.indexOf(id);
        if (before !== id && at !== place + 1) drop.current(id, before);
      };
      const key = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape' || !dragged.current) return;
        ev.preventDefault();
        ev.stopPropagation();
        end();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', end);
      window.addEventListener('keydown', key, true);
      stop.current = end;
    },
    [list, on],
  );
  /** Whether the click that follows ends a drag, and so does nothing. */
  const wasDrag = useCallback(() => {
    const was = dragged.current;
    dragged.current = false;
    return was;
  }, []);
  return { state, start, wasDrag };
}
