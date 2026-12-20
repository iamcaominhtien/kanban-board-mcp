const WIDTH_QUERY_RE = /@(?:media|container)\b[^{]*\b(?:max-width|min-width|width)\b/i;
const FIXED_PX_RE = /^(\d+(?:\.\d+)?)px$/i;
const FIXED_WIDTH_THRESHOLD = 760;

/**
 * Inspect a loaded same-origin HTML document to tell whether it is built to reflow across
 * Desktop / Tablet / Phone viewports, or whether it is a fixed-width artboard / spec sheet.
 * @param doc - The iframe's contentDocument.
 */
export function isDocumentResponsive(doc: Document | null | undefined): boolean {
  if (!doc) return false;

  const hasViewport = !!doc.querySelector('meta[name="viewport" i]');
  if (!hasViewport) return false;

  // Check inline <style> blocks for width-based @media / @container rules
  const styles = doc.querySelectorAll('style');
  for (let i = 0; i < styles.length; i++) {
    if (WIDTH_QUERY_RE.test(styles[i].textContent ?? '')) return true;
  }

  // Check linked stylesheets when same-origin
  try {
    for (let i = 0; i < doc.styleSheets.length; i++) {
      const sheet = doc.styleSheets[i];
      let rules: CSSRuleList | undefined;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!rules) continue;
      for (let j = 0; j < rules.length; j++) {
        if (WIDTH_QUERY_RE.test(rules[j].cssText)) return true;
      }
    }
  } catch {
    // ignore cross-origin stylesheet errors
  }

  // No width media query: treat as fixed if the top-level content wrapper locks a large pixel width
  const body = doc.body;
  if (!body) return false;
  const container: Element =
    body.firstElementChild && body.firstElementChild.tagName.toLowerCase() === 'x-dc' ? body.firstElementChild : body;
  for (let i = 0; i < container.children.length; i++) {
    const el = container.children[i];
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'helmet' || tag === 'link') continue;
    if (el instanceof HTMLElement) {
      const m = FIXED_PX_RE.exec(el.style.width.trim());
      if (m && Number(m[1]) > FIXED_WIDTH_THRESHOLD) return false;
    }
    break;
  }

  return true;
}
