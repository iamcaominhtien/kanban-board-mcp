/** Where typed text can go back to. */
const FIELD = 'input, textarea, [contenteditable="true"]';
/** The sketch editor, whose own fields are not a way back. */
const SKETCH = '[data-sketch-layer]';
/** How long the caret may take to come back. After that the kept keys are dropped. */
const WAIT_MS = 1000;
/** Keys that would change or leave the text if they reached it before the kept letters. */
const SWALLOWED = new Set(['Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

/** Types one run of letters, or one line break (`'\n'`), into the field that has the caret. */
function typeInto(field: HTMLElement, part: string) {
  if (part !== '\n') document.execCommand('insertText', false, part);
  else if (field instanceof HTMLTextAreaElement) document.execCommand('insertText', false, '\n');
  else if (!(field instanceof HTMLInputElement)) {
    // a rich editor breaks the paragraph on the key itself; a plain editable surface does not
    const enter = { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true };
    if (field.dispatchEvent(new KeyboardEvent('keydown', enter))) document.execCommand('insertParagraph');
  }
}

/**
 * Keeps what is typed while a drawing is saved on its way out, and until the caret is back in the text. The sketch
 * editor is still on top at first, so letters would be lost; a Backspace that reached the text before them would
 * delete the drawing. A field of the sketch editor itself keeps what is typed into it.
 * @returns `release`, to call once: `true` types the kept keys where the caret comes back (the drawing went back into
 *   its text), `false` drops them (the editor stays open).
 */
export function holdTyping() {
  let typed = '';
  let replaying = false;
  const keep = (e: KeyboardEvent) => {
    if (replaying) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.matches('input, textarea') && target.closest(SKETCH)) return;
    const shortcut = e.ctrlKey || e.metaKey || e.altKey;
    if (e.key === 'Backspace') typed = typed.slice(0, -1);
    else if (e.key === 'Enter' && !shortcut) typed += '\n';
    else if (e.key.length === 1 && !shortcut) typed += e.key;
    else if (!SWALLOWED.has(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('keydown', keep, true);
  const stop = () => window.removeEventListener('keydown', keep, true);
  let released = false;
  return {
    release(type: boolean) {
      if (released) return;
      released = true;
      if (!type) return stop();
      const until = Date.now() + WAIT_MS;
      // still keeping while the caret is on its way, so the keys stay in their order
      const look = () => {
        const at = document.activeElement;
        const back = at instanceof HTMLElement && at.matches(FIELD) && !at.closest(SKETCH) ? at : null;
        if (!back) {
          if (Date.now() < until) window.requestAnimationFrame(look);
          else stop();
          return;
        }
        if (!typed) return stop();
        // one part a frame: the editor reads the letters before the line break that follows them
        const part = typed.startsWith('\n') ? '\n' : typed.split('\n')[0];
        typed = typed.slice(part.length);
        replaying = true;
        typeInto(back, part);
        replaying = false;
        window.requestAnimationFrame(look);
      };
      window.requestAnimationFrame(look);
    },
  };
}
