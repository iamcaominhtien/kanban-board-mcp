/**
 * The editor's link mark with the attributes of schema.json only (`href`, `title`). `target` and `rel` are still
 * written on every `<a>` from the options, but are no longer stored on each link. StarterKit does not export its
 * `Link`, and the package is not a direct dependency of the UI, so the extension is taken from a configured kit.
 */

import {
  flattenExtensions,
  type AnyExtension,
  type Attribute,
  type JSONContent,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken,
  type Mark,
  type Node,
  type RenderContext,
} from '@tiptap/core';
import StarterKit, { type StarterKitOptions } from '@tiptap/starter-kit';
import { markdownDestination } from '../../utils/linkAddress';
import { keepPipeLines } from './table';

/**
 * One node of a link's text that holds a picture. The picture takes the address, and the link's title where it has
 * none of its own (hovering shows the picture's title first, so what is seen stays the same).
 */
function linked(node: JSONContent, attrs: { href: string; title: string | null }): JSONContent {
  if (node.type === 'image')
    return { ...node, attrs: { ...node.attrs, href: attrs.href, title: node.attrs?.title || attrs.title } };
  if (node.type !== 'text') return node;
  return { ...node, marks: [...(node.marks ?? []), { type: 'link', attrs }] };
}

/**
 * A link or picture title between quotes that do not end it early: `"…"`, `'…'` when it holds `"`, and `"` behind a
 * backslash when it holds both. The server's writer does the same.
 */
export function quotedTitle(title: string): string {
  // a backslash before punctuation, or at the end, would be read as an escape: write it twice
  const t = title.replace(/\\(?=[!-/:-@[-`{-~]|$)/g, String.raw`\\`);
  if (!t.includes('"')) return `"${t}"`;
  if (!t.includes("'")) return `'${t}'`;
  const escaped = t.replace(/"/g, String.raw`\"`);
  return `"${escaped}"`;
}

/**
 * The `link` mark configured with `options`, keeping only `href` (default `''`) and `title`.
 * @param options - The StarterKit `link` options.
 */
export function richLink(options: NonNullable<StarterKitOptions['link']>): AnyExtension {
  const base = flattenExtensions([StarterKit.configure({ link: options })]).find((e) => e.name === 'link') as
    Mark | undefined;
  if (!base) throw new Error('StarterKit has no link extension');
  return base.extend({
    addAttributes() {
      const parent = (this.parent?.() ?? {}) as Record<string, Attribute>;
      return { href: { ...parent.href, default: '' }, title: parent.title ?? { default: null } };
    },
    // a picture is a block and cannot carry the mark: it holds the address itself (`href`, schema.json)
    parseMarkdown(token: MarkdownToken, helpers: MarkdownParseHelpers) {
      const attrs = { href: token.href as string, title: (token.title as string | undefined) || null };
      const content = helpers.parseInline(token.tokens ?? []);
      if (!content.some((n) => n.type === 'image')) return helpers.applyMark('link', content, attrs);
      return content.map((n) => linked(n, attrs));
    },
    renderMarkdown: (node: JSONContent, h: MarkdownRendererHelpers) => {
      const href = markdownDestination(String(node.attrs?.href ?? ''));
      const title = node.attrs?.title;
      const after = title ? ` ${quotedTitle(String(title))}` : '';
      return `[${h.renderChildren(node)}](${href}${after})`;
    },
  });
}

/**
 * The paragraph node, which also reads a linked picture alone on its line (`[![alt](picture)](address)`) as a
 * picture block, as it reads an unlinked one.
 */
export function richParagraph(): AnyExtension {
  const base = flattenExtensions([StarterKit]).find((e) => e.name === 'paragraph') as Node | undefined;
  const read = base?.config.parseMarkdown as
    ((token: MarkdownToken, helpers: MarkdownParseHelpers) => JSONContent | JSONContent[]) | undefined;
  // the base writer does not use `this`
  const write = base?.config.renderMarkdown as
    ((node: JSONContent, helpers: MarkdownRendererHelpers, context: RenderContext) => string) | undefined;
  if (!base || !read || !write) throw new Error('StarterKit has no paragraph extension');
  return base.extend({
    parseMarkdown(token: MarkdownToken, helpers: MarkdownParseHelpers) {
      const [only, ...more] = token.tokens ?? [];
      const inside = only?.type === 'link' && !more.length ? (only.tokens ?? []) : [];
      if (inside.length === 1 && inside[0].type === 'image') return helpers.parseChildren([only]);
      return read(token, helpers);
    },
    renderMarkdown(node, helpers, context) {
      return keepPipeLines(write(node, helpers, context));
    },
  });
}
