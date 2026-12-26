/**
 * Why a drawing did not load, in the words its card shows: only a refusal of the server means it is gone or not yours.
 *
 * @param error - The query's error, null when the request answered with nothing.
 * @param what - "diagram", "sketch" or "canvas".
 */
export function loadFailure(error: unknown, what: string): { title: string; text: string } {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  const name = what[0].toUpperCase() + what.slice(1);
  return !error || status === 403 || status === 404 || status === 410
    ? { title: `${name} not found`, text: 'It was deleted, or you do not have access.' }
    : { title: `${name} could not be loaded`, text: 'The server did not answer. It shows again once it does.' };
}
