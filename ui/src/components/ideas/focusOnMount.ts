/**
 * A `ref` that focuses its element as it is put on the page, at the point of the commit where React's `autoFocus`
 * would. Keep it a module-level function: React calls a ref again whenever the function changes.
 */
export function focusOnMount(el: HTMLElement | null) {
  el?.focus();
}
