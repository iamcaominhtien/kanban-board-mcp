/**
 * Matches what a screen behind it leaves the keys to: an element with the role of a dialog, or a page that covers the
 * board without being one, as the release page (`data-over-board`).
 */
export const ROLE_DIALOG = '[role="dialog"], [data-over-board]';

/**
 * Matches every dialog that is open over the page, also a native `<dialog>` that takes the whole attention (its role is
 * not an attribute). A native one without `aria-modal` is only a note beside a control.
 */
export const OPEN_DIALOG = `${ROLE_DIALOG}, dialog[aria-modal="true"]`;
