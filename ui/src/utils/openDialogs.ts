/**
 * Matches a page that covers the board and is a native `<dialog>`, as the release page: marked, because its role is not
 * an attribute, and not `aria-modal`, because the chat beside it stays in use.
 */
const PAGE_DIALOG = 'dialog[data-page]';

/** Matches what has the role of a dialog: an element with the attribute, or a page that is a native `<dialog>`. */
export const ROLE_DIALOG = `[role="dialog"], ${PAGE_DIALOG}`;

/**
 * Matches every dialog that is open over the page, also a native `<dialog>` that takes the whole attention (its role is
 * not an attribute). A native one without `aria-modal` or `data-page` is only a note beside a control.
 */
export const OPEN_DIALOG = `${ROLE_DIALOG}, dialog[aria-modal="true"]`;
