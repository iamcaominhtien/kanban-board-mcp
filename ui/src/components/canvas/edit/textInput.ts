/**
 * Typing from the editor's own input, over the frame. The frame runs nothing and hears nothing, so this works the same
 * in every browser; while an input method is composing (Vietnamese, CJK) nothing is taken until it is done.
 */
export function followTyping(
  input: HTMLInputElement | HTMLTextAreaElement,
  onText: (text: string) => void,
): () => void {
  let composing = false;
  let last = input.value;
  const take = () => {
    if (composing || input.value === last) return;
    last = input.value;
    onText(last);
  };
  const start = () => {
    composing = true;
  };
  const end = () => {
    composing = false;
    take();
  };
  input.addEventListener('compositionstart', start);
  input.addEventListener('compositionend', end);
  input.addEventListener('input', take);
  return () => {
    input.removeEventListener('compositionstart', start);
    input.removeEventListener('compositionend', end);
    input.removeEventListener('input', take);
  };
}
