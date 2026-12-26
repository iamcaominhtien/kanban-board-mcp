import { useEffect, useMemo, useRef, useState } from 'react';
import { toggleTask } from '../utils/taskBoxes';
import { MarkdownRenderer } from './MarkdownRenderer';
import { markdownToHtml, htmlToMarkdown, diagramBlockElement, isSafeUrl } from '../utils/markdownWysiwyg';
import type { EditorSurface } from '../api/editorAi';
import { indentListItem } from '../utils/listIndent';
import { contentEditableAdapter } from './ai/editor/adapters';
import { EditorAiSelectionBar, useEditorAi } from './ai/editor/useEditorAi';
import { useDiagrams } from './diagrams/DiagramsContext';
import { DiagramIcon } from './diagrams/DiagramIcon';
import { useDiagramStarter } from './diagrams/useDiagramStarter';
import { DIAGRAM_LINE } from './diagrams/diagramRefs';
import { firstDiagramFile } from './diagrams/diagramFile';
import { SketchIcon } from './sketch/SketchIcon';
import { useSketchBlocks } from './sketch/useSketchBlocks';
import { CanvasIcon } from './canvas/CanvasIcon';
import { useCanvasBlocks } from './canvas/useCanvasBlocks';
import diagramStyles from './diagrams/Diagrams.module.css';
import { resolveOrigin } from '../api/resolveOrigin';
import { RefSuggester, type SuggestMember } from './docs/RefSuggester';
import { useDocsRefs } from './docs/DocsRefsContext';
import { expandRefChip, setKeyPrefix, snapRefTokens, tokenAtCaret } from '../utils/docRefTokens';
import styles from './MarkdownEditor.module.css';

const SUPPORTED_UPLOAD_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const FILE_INPUT_ACCEPT = SUPPORTED_UPLOAD_IMAGE_TYPES.join(',');

/** How long after a click the next press still belongs to the same double or triple click. */
const DOUBLE_CLICK_MS = 600;

/** What in the rendered text does something of its own when clicked, so the click is not a wish to edit. */
const OWN_TARGETS = '.dk-chip, a, button, input, video, audio, [role="button"], [role="menu"], [role="dialog"]';

/** Whether a click on the rendered text was for something in it (a link, file, picture or pill), not for editing. */
function isForItsOwnTarget(target: Element, view: Element): boolean {
  // a viewer opened from the text is drawn outside it, but React still sends its clicks here
  if (!view.contains(target)) return true;
  const own = target.closest(OWN_TARGETS);
  return !!own && own !== view && view.contains(own);
}

/** `markdown`, or nothing when it holds only quote marks and space: an empty quote draws nothing. */
function words(markdown: string): string {
  return markdown.replace(/^[\s>]*$/gm, '').trim() ? markdown : '';
}

/** Normalise a URL (without double-encoding) so it is safe to assign to href/src. */
function normalizeUrl(url: string): string | null {
  try {
    return encodeURI(decodeURI(url));
  } catch {
    return null;
  }
}

function uploadErrorMessage(err: unknown): string {
  const e = err as { response?: { status?: number; data?: { detail?: unknown } } };
  const status = e?.response?.status;
  const detail = e?.response?.data?.detail;
  if (status === 413) return 'File exceeds allowed limit (maximum 100MB).';
  if (typeof detail === 'string' && detail) return `Upload failed: ${detail}`;
  return 'Failed to upload file. Please try again.';
}

/** An image as Markdown, `![alt](src)`: the name may hold brackets, the address never holds "](". */
const PICTURE_MARKDOWN = /^!\[([\s\S]*)\]\(([^\n]*)\)$/;
/** The first link of a Markdown text, `[label](href)`, its label and address, or null. */
export function firstLink(markdown: string): [label: string, href: string] | null {
  for (const line of markdown.split(/[\n\r\u2028\u2029]/)) {
    // where the first `[` of a line leads to no link, no later one does either
    const open = line.indexOf('[');
    const middle = open < 0 ? -1 : line.indexOf('](', open + 1);
    const end = middle < 0 ? -1 : line.indexOf(')', middle + 2);
    if (end >= 0) return [line.slice(open + 1, middle), line.slice(middle + 2, end)];
  }
  return null;
}

/** The picture an uploaded image's Markdown stands for. Null when its address is not safe to load. */
function pictureNode(alt: string, src: string): HTMLImageElement | null {
  const resolved = src.startsWith('/uploads/') ? `${resolveOrigin()}${src}` : src;
  const safe =
    resolved.startsWith('https://') || resolved.startsWith('http://') || resolved.startsWith('/')
      ? normalizeUrl(resolved)
      : null;
  if (!safe) return null;
  const img = document.createElement('img');
  img.src = safe;
  // a bracket or a backslash in a picture's name would break its Markdown: a space stands for it
  img.alt = alt.replace(/[[\]\\\n]+/g, ' ').trim();
  return img;
}

/** The link to an uploaded file. Null when the answer holds no address. */
function linkNode(res: { markdown?: string; url?: string; name?: string }, fileName: string): HTMLAnchorElement | null {
  const link = firstLink(res.markdown ?? '');
  // the server's own address first: a file's name stands in the Markdown too, and can read like an address
  const href = res.url || (link && isSafeUrl(link[1]) ? normalizeUrl(link[1]) : null);
  if (!href) return null;
  const a = document.createElement('a');
  a.href = href;
  const label = res.name || link?.[0] || fileName;
  a.textContent = label;
  // a bracket in the name would end the label early: store it escaped, as the text shows it
  if (/[[\]]/.test(label)) a.dataset.mdLabel = label.replace(/[\\[\]]/g, String.raw`\$&`);
  return a;
}

/**
 * Puts an uploaded picture or link into `editor`, at `saved` (the caret when the file was given) or at the end, and
 * moves the caret past it. A file that `waited` for its turn goes at the caret as it is now instead.
 */
function putUpload(node: HTMLElement, editor: HTMLElement | null, saved: Range | null, waited: boolean) {
  const sel = window.getSelection();
  // after waiting: at the caret, which the file before moved past itself. Text selected meanwhile is kept
  let range = saved;
  if (waited) {
    range = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    range?.collapse(false);
  }
  if (range && editor?.contains(range.commonAncestorContainer)) {
    range.deleteContents();
    range.insertNode(node);
  } else {
    let last = editor?.lastElementChild;
    if (last?.tagName.toLowerCase() !== 'p') {
      last = document.createElement('p');
      editor?.appendChild(last);
    }
    last.appendChild(node);
  }
  // the caret goes after what was put in: typing, or a file waiting its turn, follows it
  const after = document.createRange();
  after.setStartAfter(node);
  after.collapse(true);
  sel?.removeAllRanges();
  sel?.addRange(after);
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onBlur?: (value: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  onUploadImage?: (file: File) => Promise<{ markdown: string }>;
  onUploadFile?: (file: File) => Promise<{ markdown: string; url?: string; name?: string }>;
  onUploadComplete?: (value: string) => void;
  readOnly?: boolean;
  /** Task boxes of the rendered view can be ticked: the change is reported like typing. */
  tickTasks?: boolean;
  /** Saves a tick by itself, in place of `onChange` and `onBlur`: the box, and the text before and after. */
  onTickTask?: (next: string, before: string, box: number) => void;
  startInEditMode?: boolean;
  /** With startInEditMode: false leaves the focus where it is when the editor first shows (a form's first field). */
  focusOnMount?: boolean;
  disableClickOutside?: boolean;
  placeholderText?: string;
  editAriaLabel?: string;
  viewClassName?: string;
  compact?: boolean;
  actions?: React.ReactNode;
  /** When set, typing `[[` offers pages and sections of this project's docs. */
  docsProjectId?: string;
  /** People and AI members offered after `@` (a ticket description, a test case note). */
  mentionMembers?: SuggestMember[];
  /** When set, the toolbar offers a Diagram action (draw.io) for this project. */
  diagramProjectId?: string;
  /** Where diagrams drawn here are saved to, shown in the editor header. */
  diagramSaveTo?: string;
  /** The ticket, comment or idea the diagrams belong to. */
  diagramItem?: { kind: 'ticket' | 'comment' | 'idea'; id?: string };
  /**
   * AI in this field (/ai, Ctrl+J, the selection bar). `surface` says what kind of text it is; the server decides what
   * each kind offers. Left out, the field has no AI.
   */
  ai?: { surface: EditorSurface; projectId?: string; ticketId?: string | null; ideaId?: string };
  /**
   * The editor of a log composer: the text first and a short toolbar under it (bold, italic, code, link, Diagram,
   * Sketch, Canvas, then these controls, then AI). The box around it draws the border.
   */
  composerFooter?: React.ReactNode;
  /** Composer only: what ends the toolbar, at the right (Cancel, "Add to log"). */
  composerEnd?: React.ReactNode;
  /** Accessible name of the text box, for a page that holds more than one. */
  ariaLabel?: string;
}

/**
 * WYSIWYG Markdown editor for ticket fields, with `[[` references.
 * @param props.value - Current Markdown.
 * @param props.onChange - Called with the Markdown on every edit.
 * @param props.onBlur - Called with the Markdown when the editor loses focus.
 * @param props.onSubmit - Called when the submit shortcut is used.
 * @param props.onCancel - Called when editing is cancelled (Escape).
 * @param props.onUploadImage - Uploads a pasted or dropped image and resolves to the Markdown to insert.
 * @param props.onUploadFile - Uploads a non-image file and resolves to the Markdown to insert, plus optional url and name.
 * @param props.onUploadComplete - Called with the Markdown after an upload has been inserted.
 * @param props.readOnly - Show rendered Markdown only, no editing.
 * @param props.startInEditMode - Open directly in edit mode.
 * @param props.disableClickOutside - Do not leave edit mode on an outside click.
 * @param props.compact - Use the compact layout.
 * @param props.actions - Extra controls rendered next to the editor.
 * @param props.docsProjectId - When set, typing `[[` offers pages and sections of this project's docs.
 */
export function MarkdownEditor({
  value,
  onChange,
  onBlur,
  onSubmit,
  onCancel,
  onUploadImage,
  onUploadFile,
  onUploadComplete,
  readOnly = false,
  tickTasks = false,
  onTickTask,
  startInEditMode = false,
  focusOnMount = true,
  disableClickOutside = false,
  placeholderText = 'Add a description…',
  editAriaLabel = 'Edit description',
  viewClassName,
  compact = false,
  actions,
  docsProjectId: docsProjectIdProp,
  mentionMembers,
  diagramProjectId,
  diagramSaveTo,
  diagramItem,
  ai: aiProp,
  composerFooter,
  composerEnd,
  ariaLabel,
}: Props) {
  const composer = composerFooter !== undefined;
  const docsRefs = useDocsRefs();
  const diagrams = useDiagrams();
  const [diagramMenuOpen, setDiagramMenuOpen] = useState(false);
  const docsProjectId = docsProjectIdProp ?? docsRefs?.projectId;
  setKeyPrefix(docsRefs?.ticketId?.split('-')[0] ?? null);
  const [isEditing, setIsEditing] = useState(startInEditMode);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);

  // Link Popover state
  const [isLinkPopoverOpen, setIsLinkPopoverOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const savedSelectionRangeRef = useRef<Range | null>(null);

  // Active toolbar formatting states
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isList, setIsList] = useState(false);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('left');

  const wysiwygRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const aiAdapter = useMemo(() => contentEditableAdapter(() => wysiwygRef.current), []);
  const editorAi = useEditorAi({
    surface: aiProp?.surface ?? 'ticket_description',
    projectId: aiProp?.projectId ?? docsProjectIdProp ?? docsRefs?.projectId,
    ticketId: aiProp?.ticketId,
    ideaId: aiProp?.ideaId,
    adapter: aiAdapter,
    enabled: !!aiProp && isEditing && !readOnly,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const allFileInputRef = useRef<HTMLInputElement>(null);
  const linkBtnRef = useRef<HTMLButtonElement>(null);
  const isFilePickerOpenRef = useRef(false);
  const latestValueRef = useRef(value);
  // Only write back to the caller when the user actually changed something:
  // the HTML round-trip can normalise Markdown, so opening/closing must be a no-op.
  const dirtyRef = useRef(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  /** When a click last turned the text into the editor. */
  const clickedOpenAt = useRef(0);
  /** The height of the text that was clicked, kept by the editor while its drawings load again. */
  const [openedHeight, setOpenedHeight] = useState(0);

  // A double click opens the editor with its first press, so the second lands on whatever text now sits under the
  // pointer: that press selects nothing, or typing would replace words the person never chose, and it opens nothing,
  // or a drawing that moved under the pointer would fill the screen. Wherever it lands: the toolbar shifts the text,
  // so the same spot may now be outside the editor
  useEffect(() => {
    if (!isEditing) return;
    const swallow = (e: MouseEvent) => {
      if (e.detail < 2 || Date.now() - clickedOpenAt.current > DOUBLE_CLICK_MS) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const kinds = ['mousedown', 'click', 'dblclick'] as const;
    for (const kind of kinds) document.addEventListener(kind, swallow, true);
    return () => {
      for (const kind of kinds) document.removeEventListener(kind, swallow, true);
    };
  }, [isEditing]);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  // Populate or update contentEditable when entering edit mode or when value changes externally
  useEffect(() => {
    if (isEditing && wysiwygRef.current) {
      // while the person types, a value coming back from an earlier save is older than what is on screen
      if (document.activeElement === wysiwygRef.current) return;
      const currentMd = htmlToMarkdown(wysiwygRef.current);
      // a quote with nothing in it is no text: typed words would be saved as a quote nobody asked for
      const shown = words(value);
      if (shown !== currentMd) {
        wysiwygRef.current.innerHTML = markdownToHtml(shown);
      }
    }
  }, [value, isEditing]);

  // a [[token]] the caret has left snaps back to a pill
  useEffect(() => {
    if (!isEditing) return;
    const onSel = () => {
      const root = wysiwygRef.current;
      if (root && root.contains(window.getSelection()?.anchorNode ?? null)) snapRefTokens(root);
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [isEditing]);

  const skipFirstFocus = useRef(startInEditMode && !focusOnMount);
  useEffect(() => {
    // The skip holds until the editor first leaves edit mode: cleared on the first run, a StrictMode re-run of this
    // effect would focus the box after all (and the compact box would never show its at-rest border)
    if (!isEditing) skipFirstFocus.current = false;
    if (isEditing && wysiwygRef.current) {
      dirtyRef.current = false;
      if (skipFirstFocus.current) return;
      requestAnimationFrame(() => {
        // opened by a click: the word that was clicked stays on screen, not the top of the text
        wysiwygRef.current?.focus({ preventScroll: Date.now() - clickedOpenAt.current < DOUBLE_CLICK_MS });
      });
    }
  }, [isEditing]);

  // Image Resize state
  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);
  const [imgRect, setImgRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [, setIsResizingImg] = useState(false);

  const updateSelectedImgRect = () => {
    if (!selectedImg || !containerRef.current) {
      setImgRect(null);
      return;
    }
    const containerBox = containerRef.current.getBoundingClientRect();
    const imgBox = selectedImg.getBoundingClientRect();
    setImgRect({
      top: imgBox.top - containerBox.top,
      left: imgBox.left - containerBox.left,
      width: imgBox.width,
      height: imgBox.height,
    });
  };

  useEffect(() => {
    if (!selectedImg) {
      setImgRect(null);
      return;
    }
    updateSelectedImgRect();

    const wysiwyg = wysiwygRef.current;
    function handleScrollOrResize() {
      updateSelectedImgRect();
    }

    wysiwyg?.addEventListener('scroll', handleScrollOrResize);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      wysiwyg?.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [selectedImg]);

  // Click outside listener to exit edit mode and save
  useEffect(() => {
    if (!isEditing || disableClickOutside) return;

    function handleClickOutside(e: MouseEvent) {
      if (isFilePickerOpenRef.current) return;
      // the draw.io, sketch and AI editor layers and viewers sit outside this field but belong to it
      if (
        (e.target as HTMLElement).closest?.(
          '[data-diagram-layer], [data-sketch-layer], [data-canvas-layer], [data-ai-layer]',
        )
      )
        return;
      if (isLinkPopoverOpen) {
        // If clicking inside link popover, don't close
        const popover = document.querySelector(`.${styles.linkPopover}`);
        if (popover && popover.contains(e.target as Node)) return;
      }
      const resizer = document.querySelector(`.${styles.imageResizerOverlay}`);
      if (resizer && resizer.contains(e.target as Node)) return;

      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setSelectedImg(null);
        finishEditing();
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isEditing, isLinkPopoverOpen, disableClickOutside]);

  function handleResizeStart(e: React.MouseEvent, handle: 'se' | 'sw' | 'ne' | 'nw' | 'e' | 'w') {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedImg || !wysiwygRef.current) return;

    const startX = e.clientX;
    const startWidth = selectedImg.getBoundingClientRect().width;
    const maxContainerWidth = wysiwygRef.current.clientWidth - 44;

    setIsResizingImg(true);

    function onMouseMove(moveEvent: MouseEvent) {
      moveEvent.preventDefault();
      const deltaX = moveEvent.clientX - startX;
      let nextWidth = startWidth;

      if (handle === 'se' || handle === 'ne' || handle === 'e') {
        nextWidth = startWidth + deltaX;
      } else if (handle === 'sw' || handle === 'nw' || handle === 'w') {
        nextWidth = startWidth - deltaX;
      }

      nextWidth = Math.max(80, Math.min(maxContainerWidth, Math.round(nextWidth)));

      if (selectedImg) {
        selectedImg.style.width = `${nextWidth}px`;
        selectedImg.style.maxWidth = '100%';
        selectedImg.style.height = 'auto';
        selectedImg.setAttribute('width', String(nextWidth));
      }

      updateSelectedImgRect();
    }

    function onMouseUp() {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setIsResizingImg(false);
      syncContent();
    }

    document.body.style.cursor =
      handle === 'e' || handle === 'w'
        ? 'ew-resize'
        : handle === 'se' || handle === 'nw'
          ? 'nwse-resize'
          : 'nesw-resize';
    document.body.style.userSelect = 'none';

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  function handleSetSizePercent(percent: number) {
    if (!selectedImg || !wysiwygRef.current) return;
    const maxContainerWidth = wysiwygRef.current.clientWidth - 44;
    const nextWidth = Math.round(maxContainerWidth * (percent / 100));
    selectedImg.style.width = `${nextWidth}px`;
    selectedImg.style.maxWidth = '100%';
    selectedImg.style.height = 'auto';
    selectedImg.setAttribute('width', String(nextWidth));
    updateSelectedImgRect();
    syncContent();
  }

  function handleResetImageSize() {
    if (!selectedImg) return;
    selectedImg.style.width = '';
    selectedImg.style.maxWidth = '100%';
    selectedImg.style.height = 'auto';
    selectedImg.removeAttribute('width');
    updateSelectedImgRect();
    syncContent();
  }

  function handleDeleteSelectedImage() {
    if (!selectedImg) return;
    selectedImg.remove();
    setSelectedImg(null);
    setImgRect(null);
    syncContent();
  }

  /** Put a saved diagram's block after the block the caret was in (or at the end) and save the text. */
  function insertDiagramBlock(md: string) {
    const root = wysiwygRef.current;
    const parts = DIAGRAM_LINE.exec(md);
    if (!root || !parts) return;
    const block = diagramBlockElement(parts[2], parts[1]);
    const saved = savedSelectionRangeRef.current;
    let anchor: Node | null = null;
    if (saved && root.contains(saved.commonAncestorContainer)) {
      anchor = saved.commonAncestorContainer;
      while (anchor.parentNode && anchor.parentNode !== root) anchor = anchor.parentNode;
      if (anchor === root) anchor = null;
    }
    root.insertBefore(block, anchor ? anchor.nextSibling : null);
    if (!block.nextElementSibling) {
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      root.appendChild(p);
    }
    savedSelectionRangeRef.current = null;
    syncContent();
  }

  const diagramStarter = useDiagramStarter({
    projectId: diagramProjectId,
    saveTo: diagramSaveTo,
    itemKind: diagramItem?.kind,
    itemId: diagramItem?.id,
    onInsert: (md) => insertDiagramBlock(md),
  });

  // Sketch (paint-style drawing): placed beside Diagram, for the same fields
  const sketch = useSketchBlocks({
    root: wysiwygRef,
    savedRange: savedSelectionRangeRef,
    sync: syncContent,
    readOnly,
    ownerKind: diagramItem?.kind ?? 'ticket',
    ownerId: diagramItem?.id,
    projectId: diagramProjectId,
    ownerLabel: diagramSaveTo,
  });

  // Canvas (boards on one large plane): the third drawing object, beside Sketch and Diagram
  const canvas = useCanvasBlocks({
    root: wysiwygRef,
    savedRange: savedSelectionRangeRef,
    sync: syncContent,
    readOnly,
    ownerKind: diagramItem?.kind ?? 'ticket',
    ownerId: diagramItem?.id,
    projectId: diagramProjectId,
    ownerLabel: diagramSaveTo,
  });

  function rememberSelection() {
    const sel = window.getSelection();
    savedSelectionRangeRef.current =
      sel && sel.rangeCount > 0 && wysiwygRef.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  }

  function handleDiagramClick(target: HTMLElement): boolean {
    const block = target.closest('[data-diagram]') as HTMLElement | null;
    if (!block || !wysiwygRef.current?.contains(block)) return false;
    const id = block.getAttribute('data-diagram') ?? '';
    if (!/^dg_[0-9a-f]{8}$/.test(id)) return true;
    const label = block.getAttribute('data-label') ?? 'Diagram';
    if (target.closest('[data-diagram-edit]')) {
      if (!readOnly && diagrams && diagramProjectId) {
        diagrams.openEditor({
          projectId: diagramProjectId,
          diagramId: id,
          label,
          saveTo: diagramSaveTo,
          onSaved: (d) => {
            block.setAttribute('data-label', d.label);
            block.querySelector('[data-diagram-name]')!.textContent = d.label;
            const img = block.querySelector('img');
            if (img) img.setAttribute('src', `${resolveOrigin()}/diagrams/${id}/svg?version=${d.version}`);
            syncContent();
          },
        });
      }
    } else if (diagrams) {
      diagrams.openViewer({ id, label, version: 0 });
    }
    return true;
  }

  function syncContent() {
    if (!wysiwygRef.current) return;
    dirtyRef.current = true;
    const md = htmlToMarkdown(wysiwygRef.current);
    latestValueRef.current = md;
    onChange(md);
  }

  function updateToolbarState() {
    try {
      setIsBold(document.queryCommandState('bold'));
      setIsItalic(document.queryCommandState('italic'));
      setIsList(document.queryCommandState('insertUnorderedList'));
      if (document.queryCommandState('justifyCenter')) {
        setAlign('center');
      } else if (document.queryCommandState('justifyRight')) {
        setAlign('right');
      } else {
        setAlign('left');
      }
    } catch {
      // ignore
    }
  }

  function startEditing() {
    if (readOnly) return;
    setIsEditing(true);
  }

  function finishEditing() {
    if (!wysiwygRef.current) {
      setIsEditing(false);
      setIsLinkPopoverOpen(false);
      return;
    }
    let md = latestValueRef.current;
    if (dirtyRef.current) {
      md = htmlToMarkdown(wysiwygRef.current);
      latestValueRef.current = md;
      onChange(md);
    }
    dirtyRef.current = false;
    setIsEditing(false);
    setIsLinkPopoverOpen(false);
    onBlur?.(md);
  }

  function handleUndo() {
    wysiwygRef.current?.focus();
    document.execCommand('undo');
    syncContent();
    updateToolbarState();
  }

  function handleRedo() {
    wysiwygRef.current?.focus();
    document.execCommand('redo');
    syncContent();
    updateToolbarState();
  }

  /** Toggle bold/italic at the caret or over the selection without disturbing the caret. */
  function toggleInlineFormat(cmd: 'bold' | 'italic', selector: string) {
    wysiwygRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      document.execCommand(cmd, false);
      syncContent();
      updateToolbarState();
      return;
    }

    const range = sel.getRangeAt(0);

    if (range.collapsed) {
      let node: Node | null = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) node = node.parentNode;
      const fmtEl = (node as HTMLElement)?.closest(selector);
      if (fmtEl && wysiwygRef.current?.contains(fmtEl)) {
        const toEnd = document.createRange();
        toEnd.selectNodeContents(fmtEl);
        toEnd.setStart(range.startContainer, range.startOffset);
        if (toEnd.toString() === '') {
          // Caret is at the end of the formatted run: just switch the format off for what comes next
          document.execCommand(cmd, false);
          updateToolbarState();
          return;
        }
        // Caret is inside the run: unwrap it and put the caret back at the same character position
        const toCaret = document.createRange();
        toCaret.selectNodeContents(fmtEl);
        toCaret.setEnd(range.startContainer, range.startOffset);
        const caretOffset = toCaret.toString().length;
        const text = fmtEl.textContent || '';
        const textNode = document.createTextNode(text);
        fmtEl.parentNode?.replaceChild(textNode, fmtEl);
        const newRange = document.createRange();
        newRange.setStart(textNode, Math.min(caretOffset, text.length));
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);
        syncContent();
        updateToolbarState();
        return;
      }

      // Not inside a formatted run: format the word under the caret, or arm the format if on whitespace
      const textNode = range.startContainer;
      if (textNode.nodeType === Node.TEXT_NODE) {
        const text = textNode.nodeValue || '';
        const offset = range.startOffset;
        let start = offset;
        let end = offset;
        while (start > 0 && /\S/.test(text[start - 1])) start--;
        while (end < text.length && /\S/.test(text[end])) end++;
        if (end > start) {
          const wordRange = document.createRange();
          wordRange.setStart(textNode, start);
          wordRange.setEnd(textNode, end);
          sel.removeAllRanges();
          sel.addRange(wordRange);
        }
      }
    }

    const was = document.queryCommandState(cmd);
    document.execCommand(cmd, false);

    // If it was already formatted, make sure every wrapper covering the selection is removed
    if (was) {
      wysiwygRef.current?.querySelectorAll(selector).forEach((el) => {
        if (sel.containsNode(el, true)) {
          el.replaceWith(document.createTextNode(el.textContent || ''));
        }
      });
    }

    syncContent();
    updateToolbarState();
  }

  function toggleBold() {
    toggleInlineFormat('bold', 'strong, b');
  }

  function toggleItalic() {
    toggleInlineFormat('italic', 'em, i');
  }

  function executeFormat(cmd: string, val: string = '') {
    wysiwygRef.current?.focus();
    document.execCommand(cmd, false, val);
    syncContent();
    updateToolbarState();
  }

  function handleHighlight() {
    wysiwygRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;

    const range = sel.getRangeAt(0);
    // Check if already in <mark>
    let parentNode: Node | null = range.commonAncestorContainer;
    if (parentNode.nodeType === Node.TEXT_NODE) {
      parentNode = parentNode.parentNode;
    }
    if (parentNode && (parentNode as HTMLElement).tagName === 'MARK') {
      // Unwrap mark
      const mark = parentNode as HTMLElement;
      const text = mark.textContent || '';
      const textNode = document.createTextNode(text);
      mark.parentNode?.replaceChild(textNode, mark);
    } else {
      const mark = document.createElement('mark');
      mark.textContent = range.toString();
      range.deleteContents();
      range.insertNode(mark);
      sel.removeAllRanges();
      const newRange = document.createRange();
      newRange.selectNodeContents(mark);
      sel.addRange(newRange);
    }
    syncContent();
    updateToolbarState();
  }

  function handleCode() {
    wysiwygRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;

    const range = sel.getRangeAt(0);
    let parentNode: Node | null = range.commonAncestorContainer;
    if (parentNode.nodeType === Node.TEXT_NODE) {
      parentNode = parentNode.parentNode;
    }
    if (parentNode && (parentNode as HTMLElement).tagName === 'CODE') {
      const code = parentNode as HTMLElement;
      const text = code.textContent || '';
      const textNode = document.createTextNode(text);
      code.parentNode?.replaceChild(textNode, code);
    } else {
      const code = document.createElement('code');
      code.textContent = range.toString();
      range.deleteContents();
      range.insertNode(code);
      sel.removeAllRanges();
      const newRange = document.createRange();
      newRange.selectNodeContents(code);
      sel.addRange(newRange);
    }
    syncContent();
    updateToolbarState();
  }

  function openLinkPopover() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedSelectionRangeRef.current = sel.getRangeAt(0).cloneRange();
      const selected = sel.toString();
      setLinkText(selected || '');
    } else {
      savedSelectionRangeRef.current = null;
      setLinkText('');
    }
    setLinkUrl('');
    setIsLinkPopoverOpen(true);
  }

  function applyLink() {
    const raw = linkUrl.trim();
    const url = raw && !/^[a-z][a-z0-9+.-]*:/i.test(raw) ? `https://${raw}` : raw;
    const safeUrl =
      url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:') ? normalizeUrl(url) : null;
    if (!safeUrl) {
      setIsLinkPopoverOpen(false);
      return;
    }

    wysiwygRef.current?.focus();
    if (savedSelectionRangeRef.current) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(savedSelectionRangeRef.current);

      if (savedSelectionRangeRef.current.collapsed || !savedSelectionRangeRef.current.toString()) {
        const textToUse = linkText.trim() || safeUrl;
        const a = document.createElement('a');
        a.href = safeUrl;
        a.textContent = textToUse;
        savedSelectionRangeRef.current.insertNode(a);
      } else {
        document.execCommand('createLink', false, safeUrl);
      }
    } else {
      const textToUse = linkText.trim() || safeUrl;
      const a = document.createElement('a');
      a.href = safeUrl;
      a.textContent = textToUse;
      wysiwygRef.current?.appendChild(a);
    }

    syncContent();
    setIsLinkPopoverOpen(false);
  }

  function cancelLink() {
    setIsLinkPopoverOpen(false);
  }

  // Uploads go one after another: a file pasted or dropped while another is on its way waits for it. Left to the
  // browser, a second picture was written into the text as a `data:` address, which no reader shows
  const uploadsRef = useRef({ tail: Promise.resolve(), waiting: 0 });
  function queueUpload(file: File) {
    const queue = uploadsRef.current;
    const waited = queue.waiting > 0;
    queue.waiting += 1;
    const run = () =>
      handleUploadAnyFile(file, waited).finally(() => {
        queue.waiting -= 1;
      });
    queue.tail = waited ? queue.tail.then(run) : run();
  }

  /** Where a file pasted or dropped now is to go; one that has to wait goes in at the caret when its turn comes. */
  function rememberUploadPlace() {
    const sel = window.getSelection();
    if (uploadsRef.current.waiting === 0 && sel?.rangeCount && wysiwygRef.current?.contains(sel.anchorNode)) {
      savedSelectionRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  }

  async function handleUploadAnyFile(file: File, waited: boolean) {
    const uploadFn = onUploadFile || onUploadImage;
    if (!uploadFn) return;
    // the reason a file before it in the line failed stays on screen
    if (!waited) setUploadError(null);
    setUploadingFileName(file.name);
    setIsUploading(true);

    try {
      const res = await uploadFn(file);
      wysiwygRef.current?.focus();

      const picture = PICTURE_MARKDOWN.exec(res.markdown?.trim() ?? '');
      const insertNode = picture ? pictureNode(picture[1], picture[2]) : linkNode(res, file.name);
      // a picture at an address that is not safe to load is left out altogether
      if (picture && !insertNode) return;
      if (insertNode) {
        putUpload(insertNode, wysiwygRef.current, savedSelectionRangeRef.current, waited);
        syncContent();
      }
      onUploadComplete?.(latestValueRef.current);
    } catch (err) {
      console.error('Failed to upload file:', err);
      setUploadError(uploadErrorMessage(err));
    } finally {
      setIsUploading(false);
      setUploadingFileName(null);
      savedSelectionRangeRef.current = null;
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (allFileInputRef.current) {
        allFileInputRef.current.value = '';
      }
    }
  }

  function handleFilePickerChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    queueUpload(file);
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    if (!onUploadImage && !onUploadFile) return;
    const files = Array.from(e.clipboardData.items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((file): file is File => !!file);

    if (files.length) {
      e.preventDefault();
      rememberUploadPlace();
      files.forEach(queueUpload);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    const diagramFile = diagramStarter.available ? firstDiagramFile(e.dataTransfer.files) : null;
    if (diagramFile) {
      e.preventDefault();
      rememberSelection();
      void diagramStarter.startImport(diagramFile);
      return;
    }
    if (!onUploadImage && !onUploadFile) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length) {
      e.preventDefault();
      rememberUploadPlace();
      files.forEach(queueUpload);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (selectedImg) {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        handleDeleteSelectedImage();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedImg(null);
        setImgRect(null);
        return;
      }
    }

    const isMod = e.metaKey || e.ctrlKey;
    // Tab in a list moves the item in or out instead of leaving the editor
    if (e.key === 'Tab' && !isMod && !e.altKey) {
      const at = window.getSelection()?.anchorNode;
      const li = (at instanceof Element ? at : at?.parentElement)?.closest('li');
      if (li && wysiwygRef.current?.contains(li) && indentListItem(li, e.shiftKey)) {
        e.preventDefault();
        syncContent();
        return;
      }
    }
    if (isMod && e.key === 'Enter') {
      e.preventDefault();
      syncContent();
      if (onSubmit) {
        onSubmit();
      } else {
        finishEditing();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (onCancel) {
        e.preventDefault();
        onCancel();
        return;
      }
    }
    if (isMod && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }
    if ((isMod && e.shiftKey && e.key.toLowerCase() === 'z') || (isMod && e.key.toLowerCase() === 'y')) {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (isMod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      toggleBold();
      return;
    }
    if (isMod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      toggleItalic();
      return;
    }
  }

  /** A click on a task's box ticks it. True when the click was that, so that it does not open the field. */
  function tickClickedBox(e: React.MouseEvent<HTMLDivElement>): boolean {
    if (!tickTasks || readOnly || !e.currentTarget.contains(e.target as Node)) return false;
    const boxes = [...e.currentTarget.querySelectorAll('li.task-list-item input[type="checkbox"]')];
    const at = boxes.indexOf(e.target as Element);
    if (at < 0) return false;
    // the field in use kept the focus through the press: it is left now, so it saves what was typed
    const field = document.activeElement as HTMLElement | null;
    if (field?.matches('input:not([type="checkbox"]), textarea, select, [contenteditable="true"]')) field.blur();
    const next = toggleTask(value, at, boxes.length);
    if (next === value) return true;
    latestValueRef.current = next;
    if (onTickTask) onTickTask(next, value, at);
    else {
      onChange(next);
      onBlur?.(next);
    }
    return true;
  }

  // ══════════════════════════════════════════════════════════════
  // RENDER: READ-ONLY VIEW
  // ══════════════════════════════════════════════════════════════
  if (!isEditing) {
    return (
      <div
        className={`${styles.viewArea} ${compact ? styles.viewAreaCompact : ''} ${readOnly ? styles.viewAreaReadOnly : ''} ${viewClassName || ''}`}
        onMouseDown={(e) => {
          // pressing a box must not blur the field in use: its re-render would replace the box before the click
          if (tickTasks && (e.target as Element).matches('li.task-list-item input')) e.preventDefault();
        }}
        onClick={(e) => {
          if (tickClickedBox(e)) return;
          if (isForItsOwnTarget(e.target as Element, e.currentTarget)) return;
          // the end of a drag over the text: the highlight stays, to copy it or make an idea of it
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed && e.currentTarget.contains(sel.anchorNode)) return;
          clickedOpenAt.current = Date.now();
          setOpenedHeight(e.currentTarget.offsetHeight);
          startEditing();
        }}
        role="button"
        tabIndex={readOnly ? -1 : 0}
        aria-label={editAriaLabel}
        onKeyDown={(e) => {
          // Enter on a link or file inside the text belongs to that link or file
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            startEditing();
          }
        }}
      >
        {/* a quote with nothing in it draws nothing: it is as empty as no text */}
        {words(value) ? (
          <MarkdownRenderer tickable={tickTasks && !readOnly}>{value}</MarkdownRenderer>
        ) : (
          <span className={styles.placeholder}>{placeholderText}</span>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════
  // RENDER: EDITING (Approach B WYSIWYG)
  // ══════════════════════════════════════════════════════════════
  const popoverLeft = linkBtnRef.current?.offsetLeft ?? 200;

  const toolbar = (
    <div className={`${styles.toolbarHeader} ${compact ? styles.toolbarHeaderCompact : ''}`}>
      <div className={styles.toolsGroup}>
        {!composer && (
          <>
            {/* Undo (Hoàn tác) */}
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Undo"
              title="Undo (⌘Z / Ctrl+Z)"
              onMouseDown={(e) => {
                e.preventDefault();
                handleUndo();
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 7v6h6" />
                <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
              </svg>
            </button>

            {/* Redo (Làm lại) */}
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Redo"
              title="Redo (⌘⇧Z / Ctrl+Y)"
              onMouseDown={(e) => {
                e.preventDefault();
                handleRedo();
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 7v6h-6" />
                <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
              </svg>
            </button>

            <span className={styles.divider} />
          </>
        )}

        {/* Bold */}
        <button
          type="button"
          className={`${styles.toolbarBtn} ${isBold ? styles.toolbarBtnActive : ''}`}
          aria-label="Bold"
          title="Bold (⌘B / Ctrl+B)"
          onMouseDown={(e) => {
            e.preventDefault();
            toggleBold();
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 800 }}>B</span>
        </button>

        {/* Italic */}
        <button
          type="button"
          className={`${styles.toolbarBtn} ${isItalic ? styles.toolbarBtnActive : ''}`}
          aria-label="Italic"
          title="Italic (⌘I / Ctrl+I)"
          onMouseDown={(e) => {
            e.preventDefault();
            toggleItalic();
          }}
        >
          <span style={{ fontSize: 14, fontStyle: 'italic', fontWeight: 600 }}>i</span>
        </button>

        {!composer && (
          <>
            {/* Highlight */}
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Highlight"
              title="Highlight"
              onMouseDown={(e) => {
                e.preventDefault();
                handleHighlight();
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 11L15 5L19 9L13 15" />
                <path d="M9 11L13 15L7 19H3V15L9 11Z" />
              </svg>
            </button>

            <span className={styles.divider} />

            {/* Heading H2 */}
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Heading"
              title="Heading 2"
              onMouseDown={(e) => {
                e.preventDefault();
                executeFormat('formatBlock', '<h2>');
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700 }}>H2</span>
            </button>

            {/* Bulleted list */}
            <button
              type="button"
              className={`${styles.toolbarBtn} ${isList ? styles.toolbarBtnActive : ''}`}
              aria-label="Bulleted list"
              title="Bulleted list"
              onMouseDown={(e) => {
                e.preventDefault();
                executeFormat('insertUnorderedList');
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <circle cx="4.5" cy="6" r="1" />
                <circle cx="4.5" cy="12" r="1" />
                <circle cx="4.5" cy="18" r="1" />
                <path d="M9 6H20" />
                <path d="M9 12H20" />
                <path d="M9 18H20" />
              </svg>
            </button>

            {/* Quote */}
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Quote"
              title="Quote"
              onMouseDown={(e) => {
                e.preventDefault();
                executeFormat('formatBlock', '<blockquote>');
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 15C9 15 10 13.5 10 11.5C10 9.5 8.5 8 6.5 8C4.5 8 3 9.5 3 11.5C3 14.5 5 17 8 18" />
                <path d="M17 15C19 15 20 13.5 20 11.5C20 9.5 18.5 8 16.5 8C14.5 8 13 9.5 13 11.5C13 14.5 15 17 18 18" />
              </svg>
            </button>
          </>
        )}

        {/* Code */}
        <button
          type="button"
          className={styles.toolbarBtn}
          aria-label="Code"
          title="Code"
          onMouseDown={(e) => {
            e.preventDefault();
            handleCode();
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M8 6L2 12L8 18" />
            <path d="M16 6L22 12L16 18" />
          </svg>
        </button>

        {/* [[ ]]: link a doc, section or ticket */}
        {docsProjectId && !composer && (
          <button
            type="button"
            className={styles.toolbarBtn}
            aria-label="Insert doc reference"
            title="Link a doc or ticket ([[)"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              fontWeight: 700,
              width: 'auto',
              padding: '0 6px',
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              wysiwygRef.current?.focus();
              document.execCommand('insertText', false, '[[');
            }}
          >
            [[ ]]
          </button>
        )}

        {/* Link (with popover) */}
        <button
          ref={linkBtnRef}
          type="button"
          className={`${styles.toolbarBtn} ${isLinkPopoverOpen ? styles.toolbarBtnActive : ''}`}
          aria-label="Link"
          title="Link"
          onMouseDown={(e) => {
            e.preventDefault();
            if (isLinkPopoverOpen) {
              setIsLinkPopoverOpen(false);
            } else {
              openLinkPopover();
            }
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 13.5C10.8 14.6 12.4 14.7 13.5 13.8L17 11C18.3 9.9 18.5 8 17.4 6.7C16.3 5.4 14.4 5.2 13.1 6.3L11.3 7.9" />
            <path d="M14 10.5C13.2 9.4 11.6 9.3 10.5 10.2L7 13C5.7 14.1 5.5 16 6.6 17.3C7.7 18.6 9.6 18.8 10.9 17.7L12.7 16.1" />
          </svg>
        </button>

        {/* Attach Any File */}
        {(onUploadFile || onUploadImage) && !composer && (
          <>
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Attach File"
              title="Attach file (Excel, Word, PowerPoint, PDF, JSON, TXT, Zip...)"
              disabled={isUploading}
              onMouseDown={(e) => {
                e.preventDefault();
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0 && wysiwygRef.current?.contains(sel.anchorNode)) {
                  savedSelectionRangeRef.current = sel.getRangeAt(0).cloneRange();
                } else {
                  savedSelectionRangeRef.current = null;
                }
                if (isFilePickerOpenRef.current) return;
                isFilePickerOpenRef.current = true;
                window.addEventListener(
                  'focus',
                  () => {
                    isFilePickerOpenRef.current = false;
                  },
                  { once: true },
                );
                allFileInputRef.current?.click();
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
            <input
              ref={allFileInputRef}
              type="file"
              accept="*/*"
              className={styles.fileInput}
              onChange={handleFilePickerChange}
            />
          </>
        )}

        {/* Diagram (draw.io) */}
        {diagramStarter.available && !readOnly && (
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Diagram"
              aria-haspopup="menu"
              aria-expanded={diagramMenuOpen}
              title="Diagram (draw.io)"
              onMouseDown={(e) => {
                e.preventDefault();
                rememberSelection();
                setDiagramMenuOpen((o) => !o);
              }}
            >
              <DiagramIcon name="drawio" size={14} />
            </button>
            {diagramMenuOpen && (
              <div
                className={diagramStyles.menu}
                style={{ top: 34, left: 0, right: 'auto', width: 240, zIndex: 20 }}
                role="menu"
                onMouseDown={(e) => e.preventDefault()}
              >
                <button
                  type="button"
                  role="menuitem"
                  className={diagramStyles.menuItem}
                  onClick={() => {
                    setDiagramMenuOpen(false);
                    diagramStarter.startNew();
                  }}
                >
                  <DiagramIcon name="plus" /> New draw.io drawing
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={diagramStyles.menuItem}
                  onClick={() => {
                    setDiagramMenuOpen(false);
                    diagramStarter.pickFile();
                  }}
                >
                  <DiagramIcon name="upload" /> Import .drawio file
                </button>
                <div className={diagramStyles.stateText} style={{ padding: '4px 8px 2px' }}>
                  Also drop a file onto the field
                </div>
              </div>
            )}
            {diagramStarter.fileInput}
          </span>
        )}

        {/* Sketch */}
        {sketch.starter.available && !!diagramProjectId && !readOnly && (
          <button
            type="button"
            className={styles.toolbarBtn}
            aria-label="Sketch"
            title="Sketch (draw freehand)"
            data-testid="editor-sketch"
            onMouseDown={(e) => {
              e.preventDefault();
              rememberSelection();
              void sketch.starter.start();
            }}
          >
            <SketchIcon name="sketch" size={14} />
          </button>
        )}

        {/* Canvas */}
        {canvas.starter.available && !!diagramProjectId && !readOnly && (
          <button
            type="button"
            className={styles.toolbarBtn}
            aria-label="Canvas"
            title="Canvas (boards on one large plane)"
            data-testid="editor-canvas"
            onMouseDown={(e) => {
              e.preventDefault();
              rememberSelection();
              void canvas.starter.start();
            }}
          >
            <CanvasIcon name="canvas" size={14} />
          </button>
        )}
        {canvas.settingsPanel}

        {/* Image upload */}
        {(onUploadImage || onUploadFile) && !composer && (
          <>
            <button
              type="button"
              className={styles.toolbarBtn}
              aria-label="Image"
              title="Insert image"
              disabled={isUploading}
              onMouseDown={(e) => {
                e.preventDefault();
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0 && wysiwygRef.current?.contains(sel.anchorNode)) {
                  savedSelectionRangeRef.current = sel.getRangeAt(0).cloneRange();
                } else {
                  savedSelectionRangeRef.current = null;
                }
                if (isFilePickerOpenRef.current) return;
                isFilePickerOpenRef.current = true;
                window.addEventListener(
                  'focus',
                  () => {
                    isFilePickerOpenRef.current = false;
                  },
                  { once: true },
                );
                fileInputRef.current?.click();
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <circle cx="8.5" cy="9.5" r="1.5" />
                <path d="M21 15L16 10L5 21" />
              </svg>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={FILE_INPUT_ACCEPT}
              className={styles.fileInput}
              onChange={handleFilePickerChange}
            />
          </>
        )}

        {composer ? (
          <>
            {composerFooter}
            {editorAi.available && !readOnly && (
              <button
                type="button"
                className={styles.composerAi}
                title="Ask AI to write or change the text (/ai)"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  wysiwygRef.current?.focus();
                  editorAi.openMenu();
                }}
              >
                ✦ AI
              </button>
            )}
            {composerEnd && <span className={styles.composerEnd}>{composerEnd}</span>}
          </>
        ) : (
          <>
            <span className={styles.divider} />

            {/* Align left */}
            <button
              type="button"
              className={`${styles.toolbarBtn} ${align === 'left' ? styles.toolbarBtnActive : ''}`}
              aria-label="Align left"
              title="Align left"
              onMouseDown={(e) => {
                e.preventDefault();
                executeFormat('justifyLeft');
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M3 6H21" />
                <path d="M3 12H15" />
                <path d="M3 18H18" />
              </svg>
            </button>

            {/* Align center */}
            <button
              type="button"
              className={`${styles.toolbarBtn} ${align === 'center' ? styles.toolbarBtnActive : ''}`}
              aria-label="Align center"
              title="Align center"
              onMouseDown={(e) => {
                e.preventDefault();
                executeFormat('justifyCenter');
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M3 6H21" />
                <path d="M6 12H18" />
                <path d="M4.5 18H19.5" />
              </svg>
            </button>

            {/* Align right */}
            <button
              type="button"
              className={`${styles.toolbarBtn} ${align === 'right' ? styles.toolbarBtnActive : ''}`}
              aria-label="Align right"
              title="Align right"
              onMouseDown={(e) => {
                e.preventDefault();
                executeFormat('justifyRight');
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M3 6H21" />
                <path d="M9 12H21" />
                <path d="M6 18H21" />
              </svg>
            </button>
          </>
        )}
      </div>
      {/* The compact box names its format on the right of the toolbar (NewTicket description) */}
      {compact && !composer && (
        <span className={styles.formatLabel} aria-hidden="true">
          Markdown
        </span>
      )}

      {/* Link Popover matching description-markdown-5-link-popover.png */}
      {isLinkPopoverOpen && (
        <div
          className={styles.linkPopover}
          style={{ left: Math.min(popoverLeft, 400) }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className={styles.popoverUrlRow}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#9AA8A0"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0 }}
            >
              <path d="M10 13.5C10.8 14.6 12.4 14.7 13.5 13.8L17 11C18.3 9.9 18.5 8 17.4 6.7C16.3 5.4 14.4 5.2 13.1 6.3L11.3 7.9" />
              <path d="M14 10.5C13.2 9.4 11.6 9.3 10.5 10.2L7 13C5.7 14.1 5.5 16 6.6 17.3C7.7 18.6 9.6 18.8 10.9 17.7L12.7 16.1" />
            </svg>
            <input
              className={styles.popoverUrlInput}
              placeholder="https://…"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyLink();
                if (e.key === 'Escape') cancelLink();
              }}
              autoFocus
            />
          </div>

          <div className={styles.popoverDivider} />

          <div className={styles.popoverLabel}>Text</div>
          <input
            className={styles.popoverTextDisplay}
            value={linkText}
            placeholder="Link text…"
            onChange={(e) => setLinkText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyLink();
              if (e.key === 'Escape') cancelLink();
            }}
          />

          <div className={styles.popoverActions}>
            <button type="button" className={styles.popoverCancelBtn} onClick={cancelLink}>
              Cancel
            </button>
            <button type="button" className={styles.popoverApplyBtn} onClick={applyLink}>
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div ref={containerRef} style={{ width: '100%' }}>
      {editorAi.layer}
      {aiProp && <EditorAiSelectionBar ai={editorAi} adapter={aiAdapter} />}
      <div
        className={`${styles.editContainer} ${compact ? styles.editContainerCompact : ''} ${composer ? styles.composer : ''}`}
      >
        {/* in a composer the toolbar is under the text, and after it for the Tab key too */}
        {!composer && toolbar}

        {isUploading && (
          <div className={styles.uploadStatus}>
            <span className={styles.uploadSpinner} />
            Uploading {uploadingFileName ? `"${uploadingFileName}"` : 'file'}...
          </div>
        )}
        {uploadError && (
          <div className={styles.uploadError} role="alert">
            {uploadError}
          </div>
        )}

        {/* Approach B: WYSIWYG Content Area */}
        <div
          ref={wysiwygRef}
          contentEditable={!readOnly}
          role={ariaLabel ? 'textbox' : undefined}
          aria-multiline={ariaLabel ? true : undefined}
          aria-label={ariaLabel}
          suppressContentEditableWarning
          className={`${styles.wysiwygArea} ${compact ? styles.wysiwygAreaCompact : ''}`}
          data-placeholder={placeholderText}
          data-ai-editor={aiProp ? true : undefined}
          style={openedHeight ? { minHeight: openedHeight } : undefined}
          onInput={() => {
            if (wysiwygRef.current && snapRefTokens(wysiwygRef.current)) updateToolbarState();
            syncContent();
            updateToolbarState();
            editorAi.onInput();
          }}
          onKeyUp={updateToolbarState}
          onMouseUp={updateToolbarState}
          onKeyDown={(e) => {
            if (editorAi.onKeyDown(e)) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            const root = wysiwygRef.current;
            if (root && (e.key === 'Escape' || e.key === 'ArrowRight') && tokenAtCaret(root)) {
              // leaving a raw [[token]] with Esc or → snaps it back to a pill
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
              }
              const t = tokenAtCaret(root);
              if (t && e.key === 'ArrowRight' && window.getSelection()?.anchorOffset !== t.end) return;
              snapRefTokens(root, false);
              syncContent();
              return;
            }
            handleKeyDown(e);
          }}
          onPaste={handlePaste}
          onDrop={handleDrop}
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (handleDiagramClick(target) || sketch.handleClick(target) || canvas.handleClick(target)) {
              e.stopPropagation();
              setSelectedImg(null);
              return;
            }
            const chip = target.closest('.docRef') as HTMLElement | null;
            if (chip && wysiwygRef.current?.contains(chip)) {
              e.preventDefault();
              expandRefChip(chip);
              return;
            }
            if (target.tagName === 'INPUT') syncContent();
            if (target.tagName === 'IMG') {
              e.stopPropagation();
              setSelectedImg(target as HTMLImageElement);
            } else {
              setSelectedImg(null);
            }
          }}
          onBlur={() => {
            if (wysiwygRef.current) snapRefTokens(wysiwygRef.current, false);
            if (dirtyRef.current) syncContent();
          }}
        />
        {docsProjectId && !readOnly && (
          <RefSuggester
            targetRef={wysiwygRef}
            projectId={docsProjectId}
            keyPrefix={docsRefs?.ticketId?.split('-')[0]}
            members={mentionMembers}
            onChanged={() => {
              if (wysiwygRef.current) snapRefTokens(wysiwygRef.current, false);
              syncContent();
            }}
          />
        )}

        {selectedImg && imgRect && (
          <div
            className={styles.imageResizerOverlay}
            style={{
              top: `${imgRect.top}px`,
              left: `${imgRect.left}px`,
              width: `${imgRect.width}px`,
              height: `${imgRect.height}px`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Border */}
            <div className={styles.resizerBorder} />

            {/* Presets and actions floating bar */}
            <div className={styles.resizerToolbar}>
              <span className={styles.resizerDimBadge}>{Math.round(imgRect.width)}px</span>
              <div className={styles.resizerDivider} />
              <button
                type="button"
                className={styles.resizerBtn}
                onClick={() => handleSetSizePercent(25)}
                title="Set to 25% width"
              >
                25%
              </button>
              <button
                type="button"
                className={styles.resizerBtn}
                onClick={() => handleSetSizePercent(50)}
                title="Set to 50% width"
              >
                50%
              </button>
              <button
                type="button"
                className={styles.resizerBtn}
                onClick={() => handleSetSizePercent(75)}
                title="Set to 75% width"
              >
                75%
              </button>
              <button
                type="button"
                className={styles.resizerBtn}
                onClick={() => handleSetSizePercent(100)}
                title="Set to 100% width"
              >
                100%
              </button>
              <div className={styles.resizerDivider} />
              <button
                type="button"
                className={styles.resizerBtn}
                onClick={handleResetImageSize}
                title="Reset to natural size"
              >
                Reset
              </button>
              <button
                type="button"
                className={`${styles.resizerBtn} ${styles.resizerDeleteBtn}`}
                onClick={handleDeleteSelectedImage}
                title="Remove image"
                aria-label="Remove image"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
            </div>

            {/* Resize Handles */}
            <div
              className={`${styles.resizeHandle} ${styles.handleNW}`}
              onMouseDown={(e) => handleResizeStart(e, 'nw')}
              title="Drag to resize"
            />
            <div
              className={`${styles.resizeHandle} ${styles.handleNE}`}
              onMouseDown={(e) => handleResizeStart(e, 'ne')}
              title="Drag to resize"
            />
            <div
              className={`${styles.resizeHandle} ${styles.handleSE}`}
              onMouseDown={(e) => handleResizeStart(e, 'se')}
              title="Drag to resize"
            />
            <div
              className={`${styles.resizeHandle} ${styles.handleSW}`}
              onMouseDown={(e) => handleResizeStart(e, 'sw')}
              title="Drag to resize"
            />
            <div
              className={`${styles.resizeHandle} ${styles.handleW}`}
              onMouseDown={(e) => handleResizeStart(e, 'w')}
              title="Drag to resize"
            />
            <div
              className={`${styles.resizeHandle} ${styles.handleE}`}
              onMouseDown={(e) => handleResizeStart(e, 'e')}
              title="Drag to resize"
            />
          </div>
        )}

        {composer && toolbar}
        {actions && <div className={styles.editorActions}>{actions}</div>}
      </div>
    </div>
  );
}
