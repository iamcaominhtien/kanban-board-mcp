/**
 * For a create, or the action of a dialog that has a Cancel: sent at once even when the browser says it is offline, so
 * that it fails where the person sees it. Left to TanStack Query it would wait and go out on reconnect, after Cancel.
 */
export const SEND_NOW = { networkMode: 'always' } as const;
