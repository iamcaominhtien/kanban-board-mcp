/**
 * What an answer that failed says to the person. The server's sentence for a signed-out CLI ends with what the CLI
 * printed (`: Not logged in · Please run /login`): that part is left to "Copy details".
 */
export function answerErrorText(message: string | null | undefined): string {
  if (!message) return 'Claude Code did not answer.';
  return message.replace(/^(Claude Code is signed out\. Sign it in, then try again)[\s\S]*$/, '$1.');
}
