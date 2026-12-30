/** Whether what the chat opens has room beside it (issue #541: a link under an answer leaves the chat open). */

/** Whether the open chat leaves nothing beside it (a narrow window, or the dock maximized): it has to make way. */
export function chatCoversThePage(): boolean {
  return document.documentElement.style.getPropertyValue('--as-chat-w') === '0px';
}
