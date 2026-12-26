import Image from '@tiptap/extension-image';
import { markdownDestination, pictureLinkAddress } from '../../../../utils/linkAddress';
import { quotedTitle } from '../../../../richdoc/extensions/link';

/** Image whose width round-trips as `![alt|480](url)`, and its link as `[![alt](url)](address)`. */
export const DocImage = Image.extend({
  addAttributes() {
    const parent = this.parent?.() as Record<string, object> | undefined;
    return {
      ...parent,
      // schema.json (format 1): an image always has a src, '' when unknown
      src: { ...parent?.src, default: '' },
      width: {
        default: null,
        parseHTML: (el) => {
          const w = el.getAttribute('width') ?? el.style.width;
          return w ? Number.parseInt(w, 10) || null : null;
        },
        renderHTML: (attrs) =>
          attrs.width ? { width: attrs.width, style: `width:${attrs.width}px;max-width:100%;height:auto` } : {},
      },
    };
  },

  parseMarkdown(token, h) {
    const raw = (token as unknown as { text?: string }).text ?? '';
    const m = /^(.*?)\s*\|\s*(?:width=)?(\d+)(?:px)?(?:x\d+(?:px)?)?$/i.exec(raw);
    const t = token as unknown as { href: string; title?: string | null };
    return h.createNode('image', {
      src: t.href,
      title: t.title ?? null,
      alt: m ? m[1] : raw,
      width: m ? Number.parseInt(m[2], 10) : null,
    });
  },

  renderMarkdown(node) {
    const a = node.attrs ?? {};
    const alt = `${a.alt ?? ''}${a.width ? `|${a.width}` : ''}`;
    const title = a.title ? ` ${quotedTitle(String(a.title))}` : '';
    const picture = `![${alt}](${markdownDestination(String(a.src ?? ''))}${title})`;
    return a.href ? `[${picture}](${pictureLinkAddress(String(a.href))})` : picture;
  },
}).configure({ inline: false, allowBase64: false });
