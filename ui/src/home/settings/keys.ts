/** Tab goes round a modal panel's controls: nothing behind it is reached. */
export function keepInside(e: KeyboardEvent, panel: HTMLElement | null) {
  // of a row of radios Tab reaches the chosen one alone
  const all = [...(panel?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])') ?? [])];
  const [first, last] = [all[0], all[all.length - 1]];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  // from the panel itself, or the page, Tab goes to its first or last control too
  if (at >= 0 && all[at] !== (e.shiftKey ? first : last)) return;
  e.preventDefault();
  (e.shiftKey ? last : first)?.focus();
}
