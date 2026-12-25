/** Find the `!important` rule that would still win over a value set on the element itself. */

/**
 * The selector of the first rule that forces `prop` on `el`, or `null`. A value the element forces on itself
 * (`!important` in its own style) beats any such rule, so ask only for a value written without it.
 */
export function importantOverride(el: Element, prop: string): string | null {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const forced = (style: CSSStyleDeclaration) =>
    style.getPropertyPriority(prop) === 'important' ||
    // A shorthand (`margin`) is forced over when any part of it is
    Array.from(style).some((p) => p.startsWith(`${prop}-`) && style.getPropertyPriority(p) === 'important');
  const search = (rules: CSSRuleList, outer: string | null): string | null => {
    for (const rule of Array.from(rules)) {
      const media = (rule as CSSMediaRule).media;
      if (media && win?.matchMedia && !win.matchMedia(media.mediaText).matches) continue;
      const condition = (rule as CSSSupportsRule).conditionText;
      if (!media && condition && win?.CSS?.supports && rule.cssText.startsWith('@supports')) {
        if (!win.CSS.supports(condition)) continue;
      }
      const { selectorText, style } = rule as CSSStyleRule;
      // A nested rule is written relative to the rule around it
      let selector: string | null = selectorText ?? null;
      if (selector && outer) {
        selector = selector.includes('&') ? selector.replace(/&/g, `:is(${outer})`) : `:is(${outer}) ${selector}`;
      }
      if (selector && style && forced(style)) {
        try {
          if (el.matches(selector)) return selector;
        } catch {
          // a selector this browser cannot test
        }
      }
      const inner = (rule as CSSGroupingRule).cssRules;
      if (inner?.length) {
        const found = search(inner, selector ?? outer);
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
    const found = search(rules, null);
    if (found) return found;
  }
  return null;
}
