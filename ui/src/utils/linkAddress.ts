/**
 * A link's address as `[text](address)` can hold it. Parentheses in pairs stay; with one that has no partner, or
 * pairs inside pairs, all of them are percent-encoded, or the address would be cut at the first one.
 *
 * @param href - The address of the link.
 */
export function markdownAddress(href: string): string {
  let depth = 0;
  for (const c of href) {
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    if (depth < 0 || depth > 1) break;
  }
  return depth === 0 ? href : href.replace(/\(/g, '%28').replace(/\)/g, '%29');
}

/**
 * The address as it stands between the parentheses of `[text](…)` and `![alt](…)`: between angle brackets when it
 * holds a space or a tab, or the text would be read as words. An address the brackets cannot hold either (`<`, `>`,
 * a line break, a last backslash) stays as it is. The server's writer does the same.
 *
 * @param href - The address of the link or the picture.
 */
export function markdownDestination(href: string): string {
  const t = href.trim();
  return /[ \t]/.test(t) && !/[<>\r\n]|(?:\\$)/.test(t) ? `<${t}>` : href;
}

/**
 * A picture's link as `[![alt](picture)](address)` can hold it: {@link markdownAddress}, and white space
 * percent-encoded, or the address would end at the first space.
 *
 * @param href - The address the picture links to.
 */
export function pictureLinkAddress(href: string): string {
  return markdownAddress(href.trim()).replace(/[\s<>]/g, (c) => encodeURIComponent(c));
}
