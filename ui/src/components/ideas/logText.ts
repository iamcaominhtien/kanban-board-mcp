import { uploadUrl } from '../../api/tickets';
import { keepWords } from './brackets';
import type { IdeaIconName } from './ideaIcons';

/** The address of a link after its title; it may hold a pair of brackets itself: `javascript:alert(1)`, `…/A_(b)`. */
const ADDRESS = /\((?:[^()]|\([^()]*\))*\)/y;

/** The first line of a markdown text as plain words, for places that show one line of it. */
export function plainText(markdown: string): string {
  // a hidden comment is not a word of the line; one written as code is. One left open takes the rest as it stands,
  // or each of many would be read to the end
  const shown = markdown.replace(
    /(`[^`\n]*`)|<!--[\s\S]*?-->|<!--[\s\S]*/g,
    (found, code: string | undefined) => code ?? (found.endsWith('-->') ? '' : found),
  );
  const pictures = keepWords(shown, { open: '![', tail: ADDRESS });
  const wikis = keepWords(pictures, { open: '[[', tail: /\]/y });
  const line = keepWords(wikis, { open: '[', tail: ADDRESS })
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

/** A file of a workspace: the plain address answers a preview as data; all but a picture is handed over as the file. */
function workspaceLink(file: { name: string; url: string }, search: string, image: boolean) {
  if (image) return { href: file.url, icon: 'image' as const };
  const href = `${file.url}${search ? '&' : '?'}download=true`;
  return { href, icon: file.name.startsWith('workspace/') ? ('folder' as const) : ('attach' as const) };
}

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
  if (parsed.pathname.includes('/workspace/file')) return workspaceLink(file, parsed.search, image);
  return { href: file.url, icon: image ? 'image' : 'link' };
}
