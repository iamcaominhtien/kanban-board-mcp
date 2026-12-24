import { useMemo, useState } from 'react';
import type { CanvasThread } from '../../api/canvases';
import { MarkdownRenderer } from '../MarkdownRenderer';
import styles from './Canvas.module.css';

export type CommentFilter = 'open' | 'resolved' | 'board' | 'mine' | 'ai';

/** Whether a thread passes the filters. Open is on by default; the others narrow it. */
export function filterThreads(threads: CanvasThread[], on: Set<CommentFilter>, boardId: string | null, me: string) {
  return threads.filter((t) => {
    if (on.has('open') && !on.has('resolved') && t.status !== 'open') return false;
    if (on.has('resolved') && !on.has('open') && t.status !== 'resolved') return false;
    if (on.has('board') && t.boardId !== boardId) return false;
    if (on.has('mine') && t.createdBy !== me && !t.comments.some((c) => c.author === me)) return false;
    if (on.has('ai') && !t.byAi) return false;
    return true;
  });
}

/** Preserve single line breaks outside fenced code blocks so plain comments keep their line breaks in Markdown. */
function preserveLineBreaks(text: string): string {
  let fenced = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      return fenced || !line.trim() ? line : `${line}  `;
    })
    .join('\n');
}

const COLLAPSE_CHARS = 1200;
const COLLAPSE_LINES = 8;

/** How a thread was placed: on an element, a box, a drawing, a point, the whole frame or the plane. */
export function anchorBadge(t: CanvasThread): string {
  const k = t.anchor?.kind;
  if (k === 'element') return 'Element';
  if (k === 'box') return 'Box';
  if (k === 'freehand') return 'Draw';
  if (k === 'point' || t.anchor?.sel || t.anchor?.text) return 'Pin';
  return t.boardId ? 'Frame' : 'Plane';
}

/** The words of a comment, with its pictures; a long one is folded. */
export function CanvasCommentBody({
  body,
  onImageClick,
}: {
  body: string;
  onImageClick: (src: string, alt: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isLong = body.length > COLLAPSE_CHARS || body.split('\n').length > COLLAPSE_LINES;
  const md = useMemo(() => preserveLineBreaks(body), [body]);
  return (
    <div
      className={styles.commentText}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'IMG') {
          e.stopPropagation();
          const img = target as HTMLImageElement;
          onImageClick(img.src, img.alt || 'Attachment');
        }
      }}
    >
      <div
        style={
          isLong && !expanded
            ? { maxHeight: 168, overflow: 'hidden', maskImage: 'linear-gradient(180deg, #000 72%, transparent 100%)' }
            : undefined
        }
      >
        <MarkdownRenderer>{md}</MarkdownRenderer>
      </div>
      {isLong && (
        <button
          type="button"
          data-testid="canvas-comment-expand"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--lk-accent, #2e6f40)',
            fontSize: 11.5,
            fontWeight: 600,
            padding: '2px 0',
            cursor: 'pointer',
          }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}
