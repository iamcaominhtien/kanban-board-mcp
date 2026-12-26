/**
 * Request keys: a create named with one, and sent again because the answer was lost or slow, makes one thing on the
 * server. The key stays until the server answers, so a second press of the same button is the same create.
 */

/** Where a key is kept between two presses: a component's ref, or a slot of `keySlot`. */
export interface KeyHolder {
  current: string | null;
}

/** A new key. `crypto.randomUUID` is missing on a plain http address, so the bytes are drawn by hand. */
export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const slots = new Map<string, KeyHolder>();

/** The key of one button that no component outlives, by what it makes (`"test-ticket:<idea>:<assumption>"`). */
export function keySlot(name: string): KeyHolder {
  const held = slots.get(name) ?? { current: null };
  slots.set(name, held);
  return held;
}

interface KeyUsed {
  code: 'request_key_used';
  /** The ticket the key made, when it made one ticket. */
  ticket_id?: string;
}

/** The server's refusal of a key that already made something from other words, or null. */
export function keyUsed(err: unknown): KeyUsed | null {
  const data = (err as { response?: { data?: { code?: unknown; detail?: unknown } } } | null)?.response?.data;
  const detail = data?.detail as Partial<KeyUsed> | undefined;
  if (detail?.code === 'request_key_used') return detail as KeyUsed;
  return data?.code === 'request_key_used' ? (data as KeyUsed) : null;
}

/**
 * Sends a create under the key of `holder`.
 * @param holder - Keeps the key while the create has no answer.
 * @param send - Sends the request with the key in it.
 * @returns What `send` answered; its error is thrown on.
 */
export async function sendKeyed<T>(holder: KeyHolder, send: (requestKey: string) => Promise<T>): Promise<T> {
  holder.current ??= newRequestKey();
  try {
    const out = await send(holder.current);
    holder.current = null;
    return out;
  } catch (err) {
    // the key made something from other words, and that was said: the next press is a new create
    if (keyUsed(err)) holder.current = null;
    throw err;
  }
}
