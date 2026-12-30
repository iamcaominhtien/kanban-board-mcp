// One reading of `GET /api/home` for all pages of Home behind the icons: screens that ask the same question at about
// the same time share one request, so that five screens cost the server what one does.

/** A server that does not answer in this time is not there. */
const TIMEOUT_MS = 4000;
/** Different screens ask different questions; more than this many answers are not kept. */
const KEPT = 12;

/** The query of one question; only what `/api/home` knows. */
function queryOf(params) {
  const query = new URLSearchParams();
  for (const name of ['project', 'days', 'since']) {
    const value = params?.[name];
    if (typeof value === 'string' || typeof value === 'number') query.set(name, String(value));
  }
  return query.toString();
}

/**
 * @param {object} deps
 * @param {() => number|null} deps.port - where the app's server listens
 * @param {() => string} deps.secret
 * @param {typeof fetch} [deps.fetch]
 * @param {() => number} [deps.now]
 */
function createHomeReader({ port, secret, fetch: get = fetch, now = Date.now }) {
  const answers = new Map();

  async function load(query, actor) {
    const headers = { 'X-Kanban-Secret': secret(), ...(actor && { 'X-Actor': actor }) };
    const response = await get(`http://127.0.0.1:${port()}/api/home?${query}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = response.status === 200 ? await response.text() : null;
    return { status: response.status, etag: response.headers.get('etag') ?? '', body };
  }

  /**
   * The answer to one question. An answer is shared when it was asked for no earlier than `since` (the page's last
   * sign that something changed) and not longer than `maxAge` ago.
   *
   * @returns {Promise<{status: number, etag: string, body: string|null}>} status 304 and no body when `etag` is the
   *   answer's own tag; status 0 when the server did not answer
   */
  async function read({ params, etag, since = 0, maxAge = 0, actor }) {
    const query = queryOf(params);
    const key = `${actor ?? ''}\n${query}`;
    let entry = answers.get(key);
    const at = now();
    if (!entry || entry.at < since || at - entry.at > maxAge) {
      entry = { at, answer: load(query, actor).catch(() => null) };
      answers.delete(key);
      answers.set(key, entry);
      if (answers.size > KEPT) answers.delete(answers.keys().next().value);
    }
    const answer = await entry.answer;
    // what failed is asked again by the next page
    const failed = !answer || (answer.status !== 200 && answer.status !== 404);
    if (failed && answers.get(key) === entry) answers.delete(key);
    if (!answer) return { status: 0, etag: '', body: null };
    if (etag && answer.status === 200 && etag === answer.etag) return { status: 304, etag, body: null };
    return answer;
  }

  return { read };
}

module.exports = { createHomeReader, queryOf };
