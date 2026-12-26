import { memo, useMemo, type ComponentProps } from 'react';
import { LineIcon, type LineIconName } from './ui/LineIcon';
import ReactMarkdown, { defaultUrlTransform, type ExtraProps } from 'react-markdown';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { resolveOrigin } from '../api/resolveOrigin';
import { FileAttachmentCard } from './FileAttachmentCard';
import { isVideoName } from './preview/kinds';
import { galleryAround, previewAttrs, usePreview } from './preview/PreviewContext';
import { useResolveRefs, useResolveTickets, useRestorePage } from '../api/docs';
import { useProjectsByPrefix } from '../api/projects';
import { useToast } from './Toast';
import { RefChip } from './docs/RefChip';
import { DiagramEmbed } from './diagrams/DiagramEmbed';
import { DIAGRAM_SCHEME, diagramIdOf, hasDiagram } from './diagrams/diagramRefs';
import { SketchEmbed } from './sketch/SketchEmbed';
import { SKETCH_SCHEME, hasSketch, sketchIdOf } from './sketch/sketchRefs';
import { CanvasChip, CanvasEmbed } from './canvas/CanvasEmbed';
import { CANVAS_SCHEME, canvasRefOf, hasCanvas } from './canvas/canvasRefs';
import { useDocsRefs } from './docs/DocsRefsContext';
import { MentionPill } from './ai/MentionPill';
import {
  isDetectedTicket,
  linkifyDocs,
  parseDocRef,
  remarkDocs,
  remarkOpenCommentStaysWords,
  remarkTextTags,
  REF_SCHEME,
  TICKET_SCHEME,
} from '../utils/docsMarkdown';
import type { DocsRefRequest } from '../types/docs';
import { splitAlignBlocks, stripAlignMarkers } from '../utils/markdownAlign';
import styles from './MarkdownRenderer.module.css';
import { boardUploadPath, uploadSrc } from '../utils/uploadAddress';

const MARKDOWN_SCHEMA = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'img', 'mark', 'a', 'u'],
  attributes: {
    ...(defaultSchema.attributes ?? {}),
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title'],
    mark: ['class', 'className'],
    blockquote: ['dataCallout'],
    h1: ['id'],
    h2: ['id'],
    h3: ['id'],
    h4: ['id'],
    h5: ['id'],
    h6: ['id'],
  },
  clobberPrefix: 'docs-',
  protocols: {
    ...(defaultSchema.protocols ?? {}),
    href: ['http', 'https', 'mailto', 'docref', 'dockey', 'member', 'diagram', 'sketch', 'canvas'],
    src: ['http', 'https', 'diagram', 'sketch', 'canvas'],
  },
};

/** Turns on the Docs extras: [[page]] and ticket-key chips, callouts and heading anchors. */
export interface DocsRenderOptions {
  projectId: string;
  onOpenPage?: (pageId: string, anchor?: string | null) => void;
  onOpenTicket?: (ticketId: string) => void;
  /** Writes a ticket key in the sentence as plain text that opens it, as the boards draw an AI answer; no chip. */
  ticketsAsText?: boolean;
}

const NO_REFS: DocsRefRequest[] = [];
const CALLOUT_ICONS: Record<string, LineIconName> = {
  info: 'info',
  warning: 'warning',
  danger: 'blocked',
  tip: 'bulb',
};

/** Whether a line starts with a tick of its own, as "Already confirmed" writes what an idea had checked. */
function isTicked(children: React.ReactNode): boolean {
  const first = Array.isArray(children) ? children[0] : children;
  return typeof first === 'string' && first.startsWith('✓ ');
}

/** A list item, greyed when its box is ticked. */
function TaskListItem({ node: _n, children, className, ...props }: ComponentProps<'li'> & ExtraProps) {
  return (
    <li
      {...props}
      className={[className, isTicked(children) && styles.tickedItem].filter(Boolean).join(' ') || undefined}
    >
      {children}
    </li>
  );
}

/** A task box that can be ticked: the field around the text handles the click. */
function TickBox({ node: _n, ...props }: ComponentProps<'input'> & ExtraProps) {
  if (props.type !== 'checkbox') return <input {...props} />;
  return <input {...props} disabled={false} readOnly aria-label="Task done" style={{ cursor: 'pointer' }} />;
}

/** A paragraph of a line drawn inline: its words alone. */
function InlineParagraph({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

/** A paragraph of a text: a box around a diagram, the small print of a report, a ticked line. */
function BlockParagraph({ node, children: inner }: ComponentProps<'p'> & ExtraProps) {
  // a diagram or sketch is a block: it cannot live inside a <p>
  if (hasDiagram(node) || hasSketch(node) || hasCanvas(node)) return <div>{inner}</div>;
  // the usage line a team's closing report ends with ("Run #3 · 12,300 tokens · sonnet", the server wraps it
  // in <sub>, which this renderer drops): small grey print
  let text = typeof inner === 'string' ? inner : '';
  if (Array.isArray(inner)) text = inner.join('');
  const usage = /^(?:<sub>)?(Run #\d+ · [^<]+?)(?:<\/sub>)?$/.exec(text.trim());
  if (usage)
    return (
      <p style={{ fontSize: 12, color: '#9AA8A0', lineHeight: 1.5 }} data-testid="report-usage">
        {usage[1]}
      </p>
    );
  return <p className={isTicked(inner) ? styles.ticked : undefined}>{inner}</p>;
}

interface MarkdownRendererProps {
  children: string;
  docs?: DocsRenderOptions;
  /** Never turn references into pills (e.g. raw previews). */
  plain?: boolean;
  /** Render a single line inline (acceptance criteria): paragraphs are unwrapped. */
  inline?: boolean;
  /**
   * Text a model wrote: nothing in it is fetched from another host without a press, so that text which steers the
   * model cannot send what it read in the address of a picture.
   */
  untrusted?: boolean;
  /** Task boxes can be pressed: the caller hears the click and changes the text. Otherwise they are disabled. */
  tickable?: boolean;
}

function MarkdownImage({ src, alt, ...props }: React.ImgHTMLAttributes<HTMLImageElement>) {
  const preview = usePreview();
  if (!src || src.startsWith('uploading:')) return null;
  const resolvedSrc = uploadSrc(src);

  let cleanAlt = alt || '';
  let imageWidth: string | undefined = undefined;
  if (alt) {
    const sizeMatch = alt.match(/^(.*?)\s*\|\s*(?:width=)?(\d+(?:%|px)?)(?:x(\d+(?:%|px)?))?$/i);
    const numOnlyMatch = !sizeMatch ? alt.match(/^(\d+(?:%|px)?)$/) : null;
    if (sizeMatch) {
      cleanAlt = sizeMatch[1].trim();
      const w = sizeMatch[2];
      imageWidth = /^\d+$/.test(w) ? `${w}px` : w;
    } else if (numOnlyMatch) {
      cleanAlt = '';
      const w = numOnlyMatch[1];
      imageWidth = /^\d+$/.test(w) ? `${w}px` : w;
    }
  }

  const name = cleanAlt || src.split('/').pop() || 'image';

  function open(el: HTMLElement) {
    const { items, index } = galleryAround(el);
    preview.open(items, index);
  }

  return (
    <img
      src={resolvedSrc}
      alt={cleanAlt}
      loading="lazy"
      {...previewAttrs(boardUploadPath(src) ?? src, name)}
      tabIndex={0}
      role="button"
      aria-label={`Open ${name}`}
      style={{
        cursor: 'zoom-in',
        width: imageWidth,
        maxWidth: '100%',
        height: 'auto',
        borderRadius: '6px',
      }}
      onClick={(e) => open(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open(e.currentTarget);
        }
      }}
      title="Click to preview"
      {...props}
    />
  );
}

/**
 * Render Markdown with callouts, images, file cards and doc-reference pills.
 * @param props.children - Markdown source.
 * @param props.docs - Options for resolving doc references.
 * @param props.plain - Never turn references into pills (e.g. raw previews).
 * @param props.inline - Render a single line inline: paragraphs are unwrapped.
 * @param props.untrusted - A model wrote the text: draw no picture or video from another host.
 */
function MarkdownRendererImpl({ children, docs: docsProp, plain, inline, untrusted, tickable }: MarkdownRendererProps) {
  const Wrapper = (inline ? 'span' : 'div') as 'div';
  const refs = useDocsRefs();
  const toast = useToast();
  // only the Docs mode draws ticket chips, so only it needs the projects' prefixes
  const projects = useProjectsByPrefix(!!(docsProp ?? (refs && !plain)));
  const restorePage = useRestorePage(refs?.projectId ?? '');
  const ticketSurface = !docsProp && !!refs && !plain;
  const docs: DocsRenderOptions | undefined =
    docsProp ??
    (refs && !plain
      ? { projectId: refs.projectId, onOpenPage: (id, a) => refs.peek(id, a), onOpenTicket: refs.openTicket }
      : undefined);
  // Clean up any stray uploading:... placeholders before rendering, and preprocess raw <img> tags
  let cleanedContent = children ? children.replace(/!\[Uploading [^\]]*\]\(uploading:[^)]+\)/g, '') : '';
  // Support both /api/uploads/ and /uploads/ interchangeably
  cleanedContent = cleanedContent.replace(/\/api\/uploads\//g, '/uploads/');

  // Convert Pandoc/Kramdown/Obsidian style image attributes: ![alt](url){width=...} -> ![alt|width](url)
  cleanedContent = cleanedContent.replace(
    /!\[([^\]]*)\]\(([^)]+)\)\{(?:width=)?(\d+(?:%|px)?)[^}]*\}/gi,
    (_match, alt, url, width) => `![${alt ? `${alt}|${width}` : width}](${url})`,
  );

  if (cleanedContent.includes('<img')) {
    cleanedContent = cleanedContent.replace(/<img\s+([^>]*?)>/gi, (_match, attrs) => {
      const srcMatch = attrs.match(/src=["']([^"']+)["']/i);
      const altMatch = attrs.match(/alt=["']([^"']*)["']/i);
      const widthMatch = attrs.match(/width=["']([^"']*)["']/i);
      if (!srcMatch) return '';
      const src = srcMatch[1];
      const alt = altMatch ? altMatch[1] : '';
      const width = widthMatch ? widthMatch[1] : '';
      if (width) {
        return `![${alt ? `${alt}|${width}` : width}](${src})`;
      }
      return `![${alt}](${src})`;
    });
  }

  // @[Name](member:id) is stored as written; render it as a link so the `a` renderer can make the chip
  cleanedContent = cleanedContent.replace(/@\[([^\]]+)\]\(member:([^)\s]+)\)/g, '[@$1](member:$2)');

  const linked = useMemo(
    () => (docs ? linkifyDocs(cleanedContent) : { markdown: cleanedContent, refs: NO_REFS }),
    [docs, cleanedContent],
  );
  const segments = useMemo(
    () =>
      inline ? [{ align: null, markdown: stripAlignMarkers(linked.markdown) }] : splitAlignBlocks(linked.markdown),
    [inline, linked.markdown],
  );
  const resolved = useResolveRefs(docs?.projectId ?? '', linked.refs, true);
  // on a ticket, a key of another project (a ticket promoted from an idea of one) is looked up in that project: asked
  // of this one it would read as "not found"
  const projectOf = (key: string) => projects?.get(key.slice(0, key.lastIndexOf('-')));
  const isElsewhere = (key: string) => ticketSurface && !!projectOf(key) && projectOf(key) !== docs?.projectId;
  const elsewhere = linked.refs.flatMap((r) => (r.kind === 'ticket' && isElsewhere(r.key) ? [r.key] : []));
  const found = useResolveTickets(
    [...new Set(elsewhere.map(projectOf))].flatMap((projectId) =>
      projectId ? [{ projectId, keys: [...new Set(elsewhere.filter((k) => projectOf(k) === projectId))] }] : [],
    ),
  );
  const resolvedPages = new Map<string, NonNullable<typeof resolved.data>[number]>();
  const resolvedTickets = new Map<string, NonNullable<typeof resolved.data>[number]>();
  linked.refs.forEach((ref, i) => {
    const res = resolved.data?.[i];
    if (!res) return;
    if (ref.kind === 'page') resolvedPages.set(`${ref.title}#${ref.anchor ?? ''}`, res);
    else if (!isElsewhere(ref.key)) resolvedTickets.set(ref.key, res);
  });
  for (const res of found) if (res.key) resolvedTickets.set(res.key, res);

  // One ReactMarkdown per aligned block: `::: center` / `::: right` blocks from the editor (utils/markdownAlign.ts)
  const renderMarkdown = (source: string, key?: number) => (
    <ReactMarkdown
      key={key}
      remarkPlugins={
        docs
          ? [remarkOpenCommentStaysWords, remarkGfm, remarkDocs, remarkTextTags]
          : [remarkOpenCommentStaysWords, remarkGfm, remarkTextTags]
      }
      rehypePlugins={[[rehypeSanitize, MARKDOWN_SCHEMA]]}
      urlTransform={(url) =>
        url.startsWith(REF_SCHEME) ||
        url.startsWith(TICKET_SCHEME) ||
        url.startsWith('member:') ||
        url.startsWith(DIAGRAM_SCHEME) ||
        url.startsWith(SKETCH_SCHEME) ||
        url.startsWith(CANVAS_SCHEME)
          ? url
          : defaultUrlTransform(url)
      }
      components={{
        ...(inline
          ? { p: InlineParagraph }
          : {
              p: BlockParagraph,
              li: TaskListItem,
              ...(tickable && { input: TickBox }),
            }),
        table: ({ node: _n, children: inner, ...props }) => (
          <div className={styles.tableWrap}>
            <table {...props}>{inner}</table>
          </div>
        ),
        blockquote: ({ node, children: inner, ...props }) => {
          const kind = (node?.properties as { dataCallout?: string } | undefined)?.dataCallout;
          if (!kind) return <blockquote {...props}>{inner}</blockquote>;
          return (
            <div className={`${styles.callout} ${styles[`callout_${kind}`] ?? ''}`} role="note">
              <span className={styles.calloutIcon} aria-hidden="true">
                {CALLOUT_ICONS[kind] && <LineIcon name={CALLOUT_ICONS[kind]} size={16} />}
              </span>
              <div className={styles.calloutBody}>{inner}</div>
            </div>
          );
        },
        img: ({ src, alt, ...props }) => {
          const diagramId = diagramIdOf(src);
          if (diagramId) return <DiagramEmbed id={diagramId} label={alt ?? ''} small />;
          const sketchId = sketchIdOf(src);
          if (sketchId) return <SketchEmbed id={sketchId} label={alt ?? ''} small />;
          const canvasRef = canvasRefOf(src);
          if (canvasRef)
            return (
              <CanvasEmbed
                id={canvasRef.id}
                label={alt ?? ''}
                boardId={canvasRef.boardId}
                pageId={canvasRef.pageId}
                small
              />
            );
          // only an upload of this app is drawn: any other picture is a link to press
          if (untrusted && src && !src.startsWith('/uploads/'))
            return (
              <a href={src} target="_blank" rel="noopener noreferrer">
                {alt || src}
              </a>
            );
          return <MarkdownImage src={src} alt={alt} {...props} />;
        },
        a: ({ href, children, ...props }) => {
          const diagramId = diagramIdOf(href);
          if (diagramId) return <DiagramEmbed id={diagramId} label={String(children ?? '')} small />;
          const sketchId = sketchIdOf(href);
          if (sketchId) return <SketchEmbed id={sketchId} label={String(children ?? '')} small />;
          const canvasRef = canvasRefOf(href);
          if (canvasRef)
            return <CanvasChip id={canvasRef.id} label={String(children ?? '')} boardId={canvasRef.boardId} />;
          if (href?.startsWith('member:')) {
            // A person is a round blue pill; an AI member a pill in its own colour with a hover card
            return <MentionPill memberId={href.slice(7)}>{children}</MentionPill>;
          }
          if (docs && href?.startsWith(TICKET_SCHEME)) {
            const key = href.slice(TICKET_SCHEME.length);
            // a key found in plain text (`dockey:` is only written by linkifyDocs) that is neither a ticket nor
            // has a project's prefix, like a screen id `MH-005`, stays text instead of a "not found" chip
            if (!isDetectedTicket(key, resolvedTickets.get(key)?.status, projects)) return <>{children}</>;
            if (docs.ticketsAsText) {
              // one the person cannot reach stays words: there is nothing to open
              const found = resolvedTickets.get(key);
              if (found && found.status !== 'ok') return <>{children}</>;
              return (
                // not a <button>: its box lets a line break between "(" and the key
                <span
                  role="button"
                  tabIndex={0}
                  className="is-ticket-text"
                  data-testid={`ref-ticket-${key}`}
                  onClick={() => docs.onOpenTicket?.(key)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    docs.onOpenTicket?.(key);
                  }}
                >
                  {key}
                </span>
              );
            }
            return (
              <RefChip
                kind="ticket"
                label={key}
                result={resolvedTickets.get(key)}
                surface={ticketSurface ? 'ticket' : 'docs'}
                onOpenTicket={docs.onOpenTicket}
              />
            );
          }
          if (docs && href?.startsWith(REF_SCHEME)) {
            const ref = parseDocRef(href);
            return (
              <RefChip
                kind="page"
                label={String(children)}
                result={ref ? resolvedPages.get(`${ref.title}#${ref.anchor ?? ''}`) : undefined}
                projectId={docs.projectId}
                pageTitle={ref?.title}
                anchor={ref?.anchor ?? null}
                surface={ticketSurface ? 'ticket' : 'docs'}
                onPeek={ticketSurface ? refs?.peek : undefined}
                onOpenInDocs={ticketSurface ? refs?.openInDocs : undefined}
                onOpenPage={docs.onOpenPage}
                onRestorePage={
                  ticketSurface
                    ? (id) => restorePage.mutate(id, { onSuccess: () => toast.success('Page restored') })
                    : undefined
                }
              />
            );
          }
          if (href && (href.startsWith('/uploads/') || (!untrusted && href.includes('/uploads/')))) {
            const fileName = typeof children === 'string' ? children : String(children || '');
            if (isVideoName(fileName) || isVideoName(href)) {
              // a video plays right where it is posted (the card under it still opens the full preview)
              const src = href.startsWith('/') ? `${resolveOrigin()}${href}` : href;
              return (
                <span style={{ display: 'block', margin: '6px 0' }}>
                  <video
                    src={src}
                    controls
                    preload="metadata"
                    aria-label={fileName}
                    style={{ display: 'block', maxWidth: '100%', maxHeight: 380, borderRadius: 8, background: '#000' }}
                  />
                  <FileAttachmentCard url={href} fileName={fileName} />
                </span>
              );
            }
            return <FileAttachmentCard url={href} fileName={fileName} />;
          }
          return (
            <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
              {children}
            </a>
          );
        },
      }}
    >
      {source}
    </ReactMarkdown>
  );

  return (
    <Wrapper
      className={styles.markdown}
      style={inline ? { display: 'inline', fontSize: 'inherit', lineHeight: 'inherit', color: 'inherit' } : undefined}
      data-preview-scope
    >
      {segments.length === 1 && !segments[0].align
        ? renderMarkdown(segments[0].markdown)
        : segments.map((seg, i) =>
            seg.align ? (
              <div key={i} className={styles.aligned} style={{ textAlign: seg.align }}>
                {renderMarkdown(seg.markdown)}
              </div>
            ) : (
              renderMarkdown(seg.markdown, i)
            ),
          )}
    </Wrapper>
  );
}

/**
 * Render Markdown with callouts, images, file cards and doc-reference pills (see MarkdownRendererImpl). It renders
 * again only when its props change: a list of comments re-rendered (an AI run's counters, a refetch) parsed every
 * comment again and mounted its pictures afresh, which made a ticket full of screenshots stutter.
 */
export const MarkdownRenderer = memo(MarkdownRendererImpl);
