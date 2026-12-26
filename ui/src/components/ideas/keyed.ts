/**
 * Pairs each item of a list with no ids of its own with a key made of its words, and of which copy of them it is.
 * Not for a list whose words are edited in place: there the key would change with every letter.
 */
export function keyed<T>(items: readonly T[], words: (item: T) => string): [string, T][] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const text = words(item);
    const copy = seen.get(text) ?? 0;
    seen.set(text, copy + 1);
    return [`${copy}:${text}`, item];
  });
}
