// What a route handler of this suite does with an error. A throw out of one ends node, and the whole run with it.

// What Playwright says when the page or the context closed while a handler held the request: the closed target itself,
// or the answer of `route.fetch()`, which is thrown away with the context.
const CLOSED = /Target page, context or browser has been closed|Fetch response has been disposed/;

/** `handler` for `route()`: a request whose page closed is left alone; any other error goes to `failed`. */
export function guarded(handler, failed) {
  return async (route) => {
    try {
      await handler(route);
    } catch (e) {
      if (CLOSED.test(String(e?.message))) return;
      failed(e);
      // the page is still waiting for an answer
      await route.abort().catch(() => {});
    }
  };
}
