/** Find the `!important` rule that would still win over a value set on the element itself. */

/**
 * The selector of the first rule that forces `prop` on `el`, or `null`. A value the element forces on itself
 * (`!important` in its own style) beats any such rule, so ask only for a value written without it.
 */
export function importantOverride(el: Element, prop: string): string | null {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const search = (rules: CSSRuleList): string | null => {
    for (const rule of Array.from(rules)) {
      const media = (rule as CSSMediaRule).media;
      if (media && win?.matchMedia && !win.matchMedia(media.mediaText).matches) continue;
      const { selectorText, style } = rule as CSSStyleRule;
      if (selectorText && style?.getPropertyPriority(prop) === 'important') {
        try {
          if (el.matches(selectorText)) return selectorText;
        } catch {
          // a selector this browser cannot test
        }
      }
      const inner = (rule as CSSGroupingRule).cssRules;
      if (inner?.length) {
        const found = search(inner);
        if (found) return found;
      }
    }
    return null;
  };
  for (const sheet of [...Array.from(doc.styleSheets), ...(doc.adoptedStyleSheets ?? [])]) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // another site's stylesheet cannot be read
    }
    const found = search(rules);
    if (found) return found;
  }
  return null;
}
