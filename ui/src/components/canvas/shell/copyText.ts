/**
 * Copies words. On a plain http address (another computer of the house) a browser has no clipboard for pages, so the
 * older way is tried: a hidden field that is selected and copied.
 * @returns Whether the words were copied.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // not allowed: the older way may still be
  }
  const had = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand?.('copy') ?? false;
  } catch {
    return false;
  } finally {
    field.remove();
    had?.focus?.({ preventScroll: true });
  }
}
