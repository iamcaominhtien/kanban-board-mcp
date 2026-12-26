import { diagramSvgUrl } from '../api/diagrams';
import { canvasRefOf } from '../components/canvas/canvasRefs';
import { diagramIdOf } from '../components/diagrams/diagramRefs';
import { sketchIdOf } from '../components/sketch/sketchRefs';
import { boardUploadPath } from './uploadAddress';

/** A file or picture a text holds, as the ticket lists it under Attachments. */
export interface TextAttachment {
  type: 'image' | 'file';
  name: string;
  src: string;
  origin: string;
  size?: number;
}

/**
 * The attachments of one text of a ticket.
 *
 * @param origin - Where the text stands ("in Description"), shown under each one.
 */
export function textAttachments(text: string, origin: string): TextAttachment[] {
  const allAttachments: TextAttachment[] = [];
  if (!text) return allAttachments;
  // Images: ![alt](url)
  const imgRegex = /!\[(.*?)\]\((.*?)\)/g;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(text)) !== null) {
    const [, alt, rawSrc] = m;
    // a sketch is attached as its PNG
    const sketchId = sketchIdOf(rawSrc);
    // a canvas is attached as its overview picture
    const canvasRef = canvasRefOf(rawSrc);
    // and a diagram as the picture the board draws of it
    const diagramId = diagramIdOf(rawSrc);
    const src = sketchId
      ? `/uploads/sketches/${sketchId}.png`
      : canvasRef
        ? `/uploads/canvases/${canvasRef.id}/overview.png`
        : diagramId
          ? diagramSvgUrl(diagramId)
          : rawSrc;
    if (src && !src.startsWith('uploading:') && !src.startsWith('diagram:')) {
      allAttachments.push({
        type: 'image',
        name: diagramId ? `${alt || 'diagram'}.svg` : alt || 'image',
        // a full address of this board can carry a port it no longer answers on
        src: boardUploadPath(src) ?? src,
        origin,
      });
    }
  }
  // a diagram written as a link is listed like one written as a picture
  const diagramRegex = /(?<!!)\[([^\]\n]*)\]\((diagram:dg_[0-9a-f]{8})\)/g;
  while ((m = diagramRegex.exec(text)) !== null) {
    allAttachments.push({
      type: 'image',
      name: `${m[1] || 'diagram'}.svg`,
      src: diagramSvgUrl(diagramIdOf(m[2])!),
      origin,
    });
  }
  // Non-image files: [name](url) not preceded by !
  const linkRegex = /(?<!!)\[([^\]]+)\]\(([^)]+)\)/g;
  while ((m = linkRegex.exec(text)) !== null) {
    const [, name, src] = m;
    if (src && (src.startsWith('/uploads/') || src.includes('/uploads/'))) {
      allAttachments.push({
        type: 'file',
        name: name || 'file',
        src: boardUploadPath(src) ?? src,
        origin,
      });
    }
  }
  return allAttachments;
}
