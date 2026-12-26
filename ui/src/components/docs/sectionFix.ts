import type { DocsPage, RichDoc } from '../../types/docs';
import { draftDoc, publishedDoc, replaceSectionRefs } from './richPage';

/** What pointing a reference at another section writes, and where. */
export interface SectionFix {
  /** `draft` when the person has one: publishing would delete it, and the words in it. */
  into: 'draft' | 'page';
  /** The new text; null when the draft holds no such reference (any more). */
  body: { content: RichDoc } | { markdown: string } | null;
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * Points the references to a gone section at another one, in the person's draft of the page or, with no draft, in the
 * published page.
 *
 * @param page - The page as read for this person, their draft included.
 * @param from - The page title and the section the references name.
 * @param to - The section they are to name.
 */
export function sectionFix(page: DocsPage, from: { title: string; anchor: string }, to: string): SectionFix {
  const into = page.draft ? 'draft' : 'page';
  const doc = page.draft ? draftDoc(page.draft) : publishedDoc(page);
  if (doc) {
    const content = replaceSectionRefs(doc, from, to);
    return { into, body: content ? { content } : null };
  }
  const text = (page.draft ?? page).markdown;
  const markdown = text.replace(
    new RegExp(String.raw`\[\[${escaped(from.title)}#${escaped(from.anchor)}(?=[\]|])`, 'g'),
    () => `[[${from.title}#${to}`,
  );
  return { into, body: markdown === text ? null : { markdown } };
}
