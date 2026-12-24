import type { EvidenceKind, Idea } from '../../types/idea';
import { evidenceKey } from './evidence';

/** A picture, drawing or link on an idea's page: evidence too, even before it supports an assumption. */
export interface PageEvidence {
  kind: 'sketch' | 'canvas' | 'diagram' | 'picture' | 'link';
  /** The drawing's id, or the address of the picture or link. */
  ref: string;
  title: string;
}

/**
 * The pictures, drawings and links that a page places, each once. A link counts when it is alone on its line, which is
 * how Quick add keeps one; links inside a sentence are only text.
 */
export function pageEvidence(body: string): PageEvidence[] {
  const out = new Map<string, PageEvidence>();
  const add = (kind: PageEvidence['kind'], ref: string, title: string) => {
    if (!out.has(ref)) out.set(ref, { kind, ref, title });
  };
  for (const [, title, , ref] of body.matchAll(/!?\[([^\]\n]*)\]\((sketch:)(sk_[0-9a-f]{8})\)/g))
    add('sketch', ref, title || 'Untitled sketch');
  for (const [, title, ref] of body.matchAll(/!\[([^\]\n]*)\]\(canvas:(cv_[0-9a-f]{8})[^)]*\)/g))
    add('canvas', ref, title || 'Untitled canvas');
  for (const [, title, ref] of body.matchAll(/!?\[([^\]\n]*)\]\(diagram:(dg_[0-9a-f]{8})\)/g))
    add('diagram', ref, title || 'Untitled diagram');
  for (const [, title, ref] of body.matchAll(/!\[([^\]\n]*)\]\(((?:\/uploads\/|https?:\/\/)[^)\s]+)[^)\n]*\)/g))
    add('picture', ref, title || 'Picture');
  for (const [, title, ref] of body.matchAll(/^\[([^\]\n]*)\]\((https?:\/\/[^)\s]+)\)[ \t]*$/gm))
    add('link', ref, title || ref);
  return [...out.values()];
}

/** The evidence on the page that no assumption uses yet. */
export function unusedPageEvidence(idea: Pick<Idea, 'body' | 'assumptions'>): PageEvidence[] {
  const used = idea.assumptions.flatMap((a) => a.evidence.map((e) => e.ref));
  // evidence keeps a drawing as "sketch:sk_…", and an address as it is: one address can start another
  const isUsed = (e: PageEvidence) =>
    used.some((ref) => (e.kind === 'link' || e.kind === 'picture' ? ref === e.ref : ref.includes(e.ref)));
  return pageEvidence(idea.body ?? '').filter((e) => !isUsed(e));
}

/** A piece of the page in the form in which it is kept as evidence. */
export function asEvidence(d: PageEvidence): { kind: EvidenceKind; ref: string; title: string } {
  const label = d.title.replace(/[[\]\n]+/g, ' ');
  switch (d.kind) {
    case 'sketch':
      return { kind: 'sketch', ref: `![${label}](sketch:${d.ref})`, title: d.title };
    case 'canvas':
      return { kind: 'diagram', ref: `![${label}](canvas:${d.ref})`, title: d.title };
    case 'diagram':
      return { kind: 'diagram', ref: `[${label}](diagram:${d.ref})`, title: d.title };
    case 'picture':
      return { kind: 'file', ref: d.ref, title: d.title };
    case 'link':
      return { kind: 'link', ref: d.ref, title: d.title };
  }
}

/** How many cards the Evidence tab lists: each piece once however many assumptions use it, and the page's own. */
export function evidenceCards(idea: Pick<Idea, 'body' | 'assumptions'>): number {
  const pieces = new Set(idea.assumptions.flatMap((a) => a.evidence.map(evidenceKey)));
  return pieces.size + unusedPageEvidence(idea).length;
}
