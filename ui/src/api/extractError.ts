/**
 * Extracts a human-readable error message from an Axios error response or any Error.
 * Prefers the backend's `detail` field, then falls back to `message`. A refused field (422) answers with a list of
 * `{loc, msg}`: its messages are joined.
 */
export function extractError(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as any;
    const detail = e?.response?.data?.detail;
    // Idea Space rules answer with {code, message}
    if (detail && typeof detail === 'object' && typeof detail.message === 'string') return detail.message;
    if (Array.isArray(detail)) {
      const messages = detail.map((d) => d?.msg).filter((m) => typeof m === 'string');
      if (messages.length) return messages.join('. ');
    }
    const text = [detail, e?.message].find((t) => t && typeof t === 'string');
    return plain(text ?? 'Unknown error');
  }
  return String(err);
}

/** The words of the request library and of the browser say nothing to a reader: these say what happened. */
function plain(text: string): string {
  if (/^(Network Error|Failed to fetch)$/.test(text))
    return 'The server did not answer. Check that it is running, then try again.';
  // a request that timed out may still have been done: "try again" would make a second one
  if (/^timeout of \d+ms exceeded$/.test(text))
    return 'The server did not answer in time. It may or may not have been done: look before trying again.';
  const status = /^Request failed with status code (\d+)$/.exec(text)?.[1];
  return status ? `The server could not do it (error ${status}).` : text;
}
