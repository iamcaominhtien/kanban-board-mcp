/** Where typed text can go back to. */
const FIELD = 'input, textarea, [contenteditable="true"]';
/** Long enough for the caller to put the drawing into its text and the caret back. */
const CARET_BACK_MS = 150;

/**
 * Keeps the letters typed while a drawing is saved on its way out. The sketch editor is still on top then, so they
 * would be lost. A field of the sketch editor itself keeps what is typed into it.
 * @returns `release`, to call once: `true` types the kept letters where the caret is after a moment (the drawing went
 *   back into its text), `false` drops them (the editor stays open).
 */
export function holdTyping() {
  let typed = '';
  const keep = (e: KeyboardEvent) => {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.matches('input, textarea')) return;
    e.preventDefault();
    e.stopPropagation();
    typed += e.key;
  };
  window.addEventListener('keydown', keep, true);
  const stop = () => window.removeEventListener('keydown', keep, true);
  let released = false;
  return {
    release(type: boolean) {
      if (released) return;
      released = true;
      if (!type) return stop();
      // still keeping while the caret is on its way, so the letters stay in their order
      window.setTimeout(() => {
        stop();
        const at = document.activeElement;
        if (typed && at instanceof HTMLElement && at.matches(FIELD)) document.execCommand('insertText', false, typed);
      }, CARET_BACK_MS);
    },
  };
}
