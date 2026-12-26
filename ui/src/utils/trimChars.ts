/**
 * `text` without the characters of `chars` at its end. A regular expression anchored at the end tries every start, so a
 * long run of them inside a line takes quadratic time.
 */
export function withoutEnd(text: string, chars: string): string {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end -= 1;
  return text.slice(0, end);
}
