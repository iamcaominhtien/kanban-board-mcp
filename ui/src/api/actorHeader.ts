/**
 * The `X-Actor` header: the named project member the app acts as (localStorage `kanbanActor`; the board's own user
 * when unset).
 */

/** What an encoded value starts with (RFC 8187); the server decodes what follows. */
const ENCODED = "UTF-8''";

/**
 * A name as a header value. A browser refuses a request whose header holds a character outside ISO-8859-1, so
 * anything but printable ASCII is sent percent-encoded; a plain name goes as it is.
 */
export function encodeActor(name: string): string {
  if (/^[\x20-\x7e]*$/.test(name) && !name.startsWith(ENCODED)) return name;
  // a lone surrogate would make encodeURIComponent throw: the UTF-8 round trip replaces it
  return ENCODED + encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(name)));
}

/** The name of the member this window acts as; null for the board's own user. */
export function chosenActor(): string | null {
  try {
    return localStorage.getItem('kanbanActor') || null;
  } catch {
    return null;
  }
}

/** The `X-Actor` value of the person acting now (null: none chosen, or no storage). */
export function actorHeaderValue(): string | null {
  const name = chosenActor();
  return name ? encodeActor(name) : null;
}
