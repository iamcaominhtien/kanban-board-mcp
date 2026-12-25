import { resolveOrigin } from '../../api/resolveOrigin';
import { workspaceFileUrl } from '../../api/tickets';
import type { PreviewItem } from './types';

const FILE = /^\/tickets\/([^/]+)\/workspace\/file$/;
const PICTURE = /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i;

/**
 * The workspace file a link names with the board's plain address, `/tickets/{id}/workspace/file?path=…`. That address
 * answers a preview as data, so followed as a link it shows raw JSON; the app opens the file in its viewer instead.
 * @param href - The link's address as written.
 * @param page - The address of the page that holds the link.
 * @returns The item for the viewer; null for any other address, a download, or a picture (served as it is).
 */
export function workspaceFileItem(href: string, page = window.location.href): PreviewItem | null {
  // an address written without a host is the board's own, also in the desktop app, whose page is a file: read
  // against that file, on a Windows drive, it would gain the drive letter
  const rooted = /^\/(?!\/)/.test(href);
  let url: URL;
  try {
    url = new URL(href, rooted ? resolveOrigin() : page);
  } catch {
    return null;
  }
  const own = rooted || [window.location.origin, resolveOrigin()].includes(url.origin);
  const ticket = FILE.exec(url.pathname)?.[1];
  const path = url.searchParams.get('path');
  if (!own || !ticket || !path || url.searchParams.has('download') || PICTURE.test(path)) return null;
  let ticketId: string;
  try {
    ticketId = decodeURIComponent(ticket);
  } catch {
    return null;
  }
  const src = workspaceFileUrl(ticketId, path, true);
  return {
    id: path,
    name: path.split('/').pop() || path,
    src,
    downloadUrl: src,
    usedIn: [`${ticketId} workspace · ${path}`],
  };
}
