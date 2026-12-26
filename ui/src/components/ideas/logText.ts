import { uploadUrl } from '../../api/tickets';
import type { IdeaIconName } from './ideaIcons';

/** The first line of a markdown text as plain words, for places that show one line of it. */
export function plainText(markdown: string): string {
  const line = markdown
    // a hidden comment is not a word of the line; one written as code is. One left open takes the rest as it stands,
    // or each of many would be read to the end
    .replace(
      /(`[^`\n]*`)|<!--[\s\S]*?-->|<!--[\s\S]*/g,
      (found, code: string | undefined) => code ?? (found.endsWith('-->') ? '' : found),
    )
    // an address may hold a pair of brackets itself: `javascript:alert(1)`, `…/A_(b)`
    .replace(/!\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .split('\n')
    .map((l) => l.replace(/^\s*(?:#{1,6}|>|[-*+](?=\s)|\d+\.|:::\s*\w*)\s*/, ''))
    .find((l) => l.trim());
  return (line ?? '')
    .replace(/\*\*|__|~~|==|`/g, '')
    .replace(/(^|[^\w\\])[*_](?=\S)([^*_]*[^\s*_\\])[*_](?!\w)/g, '$1$2')
    .replace(/\\(?=[\\`*_[\]<>#+.!-])/g, '')
    .trim();
}

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

/**
 * Where an attachment of a log entry leads and the icon it is drawn with. Its address was sent by whoever wrote the
 * entry, so only an upload, a web or a mail address is a link: anything else (`javascript:`, `data:`) gets no `href`.
 */
export function attachmentLink(file: { name: string; url: string }): { href?: string; icon: IdeaIconName } {
  const image = IMAGE.test(file.name);
  if (file.url.startsWith('/uploads/'))
    return { href: uploadUrl(file.url, file.name), icon: image ? 'image' : 'attach' };
  let parsed: URL;
  try {
    parsed = new URL(file.url, window.location.origin);
  } catch {
    return { icon: 'attach' };
  }
  if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) return { icon: 'attach' };
  if (parsed.pathname.includes('/workspace/file')) {
    // the plain address answers a preview as data; anything but a picture is handed over as the file
    const href = image ? file.url : `${file.url}${parsed.search ? '&' : '?'}download=true`;
    return { href, icon: image ? 'image' : file.name.startsWith('workspace/') ? 'folder' : 'attach' };
  }
  return { href: file.url, icon: image ? 'image' : 'link' };
}
