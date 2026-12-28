/**
 * Matches every dialog that is open over the page, also a native `<dialog>` that takes the whole attention (its role is
 * not an attribute). A native one without `aria-modal` is only a note beside a control.
 */
export const OPEN_DIALOG = '[role="dialog"], dialog[aria-modal="true"]';
