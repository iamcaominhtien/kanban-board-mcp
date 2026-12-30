/**
 * The keys of the rows of "Needs your yes" and "Done for you", and where the focus goes when the button that was
 * pressed goes away (design/detail: desk.ask.* and desk.done.*).
 */
import { useEffect, useRef, useState } from 'react';

/** The letters that press a button of the row that has the focus: yes, no, undo. */
const LETTERS = new Set(['y', 'n', 'u']);

const rowsOf = (cards: HTMLElement, list: string) => [...cards.querySelectorAll<HTMLElement>(`[data-row="${list}"]`)];

/** The button an arrow key lands on: what answers the row, else its first one. */
const buttonOf = (row: HTMLElement) =>
  row.querySelector<HTMLButtonElement>('[data-key="y"], [data-key="u"]') ?? row.querySelector('button');

/** Where the focus was: the list and the place of its row. */
interface Place {
  list: string;
  index: number;
  element: HTMLElement;
}

/** What takes the focus of a button that is gone: the same button of the row at that place, or of one before it. */
function next(cards: HTMLElement, { list, index }: Place): HTMLElement | null {
  const rows = rowsOf(cards, list);
  const key = list === 'ask' ? 'y' : 'u';
  const after = [...rows.slice(index), ...rows.slice(0, index).reverse()];
  const button = after.map((row) => row.querySelector<HTMLElement>(`[data-key="${key}"]`)).find(Boolean);
  return button ?? cards.querySelector<HTMLElement>('h2');
}

function step(cards: HTMLElement, row: HTMLElement, by: number) {
  const rows = rowsOf(cards, row.dataset.row ?? '');
  const to = rows[rows.indexOf(row) + by];
  if (to) buttonOf(to)?.focus();
}

/** The row a key is meant for: the one the focus is in, or from the heading of a card its first one. */
function rowFor(at: HTMLElement): { row: HTMLElement; fromHeading: boolean } | null {
  const own = at.closest<HTMLElement>('[data-row]');
  if (own) return { row: own, fromHeading: false };
  const first = at.matches('h2') ? at.closest('section')?.querySelector<HTMLElement>('[data-row]') : null;
  return first ? { row: first, fromHeading: true } : null;
}

/** Moves or presses for one key; false for a key that is not of the list. */
function act(cards: HTMLElement, { row, fromHeading }: { row: HTMLElement; fromHeading: boolean }, key: string) {
  const letter = key.toLowerCase();
  // a button that only leads elsewhere is not an answer: its letter does nothing
  if (LETTERS.has(letter)) row.querySelector<HTMLButtonElement>(`[data-key="${letter}"]:not([data-leads])`)?.click();
  else if (key === 'ArrowDown' && fromHeading) buttonOf(row)?.focus();
  else if (key === 'ArrowDown') step(cards, row, 1);
  else if (key === 'ArrowUp') step(cards, row, -1);
  else return false;
  return true;
}

function onKey(cards: HTMLElement, event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // a key that is held down answers one row, not the whole list
  if (event.repeat && !event.key.startsWith('Arrow')) {
    if (event.key === 'Enter') event.preventDefault();
    return;
  }
  const found = rowFor(event.target as HTMLElement);
  if (!found || !act(cards, found, event.key)) return;
  event.preventDefault();
  // the board has keys of its own: these stay in the list
  event.stopPropagation();
}

/** A ref for the element that holds the two cards. */
export function useListFocus() {
  const [cards, setCards] = useState<HTMLElement | null>(null);
  const place = useRef<Place | null>(null);

  useEffect(() => {
    if (!cards) return;
    const keys = (event: KeyboardEvent) => onKey(cards, event);
    const focused = (event: FocusEvent) => {
      const element = event.target as HTMLElement;
      const row = element.closest<HTMLElement>('[data-row]');
      const list = row?.dataset.row;
      place.current = row && list ? { list, index: rowsOf(cards, list).indexOf(row), element } : null;
    };
    cards.addEventListener('keydown', keys);
    cards.addEventListener('focusin', focused);
    return () => {
      cards.removeEventListener('keydown', keys);
      cards.removeEventListener('focusin', focused);
    };
  }, [cards]);

  // after every render: only a focus that was lost with its button is put somewhere
  useEffect(() => {
    const was = place.current;
    if (!cards || !was || was.element.isConnected || document.activeElement !== document.body) return;
    place.current = null;
    next(cards, was)?.focus();
  });

  return setCards;
}
