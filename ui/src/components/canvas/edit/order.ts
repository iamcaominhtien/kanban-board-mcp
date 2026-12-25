/**
 * The order of two strings by their code units. It is the same on every computer, and only equal strings tie, which
 * `localeCompare` does not promise for two ways of writing one Vietnamese letter.
 */
export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
