/** What a part of a frame is called on screen, in words a person uses. */

import { hasWords } from './drop';

const NAMES: Record<string, string> = {
  a: 'Link',
  article: 'Card',
  aside: 'Side part',
  blockquote: 'Quote',
  body: 'Whole frame',
  button: 'Button',
  canvas: 'Drawing',
  figure: 'Picture',
  footer: 'Footer',
  form: 'Form',
  header: 'Header',
  hr: 'Line',
  html: 'Whole frame',
  iframe: 'Embedded page',
  img: 'Picture',
  input: 'Field',
  label: 'Label',
  li: 'List item',
  main: 'Main part',
  nav: 'Menu',
  ol: 'List',
  picture: 'Picture',
  section: 'Section',
  select: 'Dropdown',
  svg: 'Drawing',
  table: 'Table',
  td: 'Cell',
  textarea: 'Field',
  th: 'Cell',
  tr: 'Row',
  ul: 'List',
  video: 'Video',
};

const short = (s: string | null | undefined) => {
  const words = (s ?? '').replace(/\s+/g, ' ').trim();
  return words.length > 32 ? `${words.slice(0, 31).trimEnd()}…` : words;
};

/** The words that stand for a field: its label, or what it shows while empty. */
function labelOf(el: Element): string {
  const said = el.getAttribute('aria-label');
  if (said) return short(said);
  const by = el.getAttribute('aria-labelledby');
  const labels = (el as HTMLInputElement).labels;
  return short(
    (by && el.ownerDocument.getElementById(by)?.textContent) ||
      labels?.[0]?.textContent ||
      el.getAttribute('placeholder'),
  );
}

/** The name a person gave to a part in the list of layers. */
export const NAME = 'data-kb-name';

/** The name of a part, as the badge under a selection says it. */
export function nameOf(el: Element): string {
  return el.getAttribute(NAME)?.trim() || saidOf(el);
}

function saidOf(el: Element): string {
  const tag = el.localName;
  if (tag === 'body' || tag === 'html') return 'Whole frame';
  if (/^(input|select|textarea)$/.test(tag)) {
    const type = el.getAttribute('type') ?? '';
    if (/^(button|submit|reset)$/.test(type)) return 'Button';
    const label = labelOf(el);
    if (/^(checkbox|radio)$/.test(type)) return label || 'Tick box';
    return label || NAMES[tag];
  }
  const role = el.getAttribute('role');
  const said = short(el.getAttribute('aria-label'));
  if (role === 'button') return 'Button';
  if (/^h[1-6]$/.test(tag) || role === 'heading') return 'Heading';
  if (tag === 'form' || tag === 'section' || tag === 'nav' || tag === 'dialog') {
    if (said) return tag === 'form' && !/\bform$/i.test(said) ? `${said} form` : said;
    const title = short(el.querySelector('h1, h2, h3, h4, legend')?.textContent);
    if (tag === 'form') return title ? `${title} form` : 'Form';
    return title || NAMES[tag] || 'Group';
  }
  // the label around a tick box is, to a person, the tick box
  if (tag === 'label' && el.querySelector(':scope > input:is([type="checkbox"], [type="radio"])')) return 'Checkbox';
  if (tag === 'svg' && said) return said;
  if (el.hasAttribute('data-kb-hollow')) return 'Container';
  if (NAMES[tag]) return NAMES[tag];
  if (said) return said;
  if (/^(p|span|b|i|em|strong|small|code|pre|time|legend|figcaption|caption|dt|dd|summary)$/.test(tag)) return 'Text';
  if (el.hasAttribute('data-kb-group')) return 'Group';
  // as the Properties panel and the list of layers call it: words make it text, an empty box is a shape
  if (hasWords(el)) return 'Text';
  const css = el.children.length ? undefined : el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!css || (role !== 'img' && /flex|grid/.test(css.display))) return 'Container';
  return /^50%/.test(css.borderTopLeftRadius) ? 'Ellipse' : 'Rectangle';
}
