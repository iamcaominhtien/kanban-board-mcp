/**
 * A link's address as `[text](address)` can hold it. Parentheses in pairs stay; with one that has no partner, or
 * pairs inside pairs, all of them are percent-encoded, or the address would be cut at the first one.
 *
 * @param href - The address of the link.
 */
export function markdownAddress(href: string): string {
  let depth = 0;
  for (const c of href) {
    depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    if (depth < 0 || depth > 1) break;
  }
  return depth === 0 ? href : href.replace(/\(/g, '%28').replace(/\)/g, '%29');
}
