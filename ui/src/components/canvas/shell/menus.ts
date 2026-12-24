import type { CanvasBoard } from '../../../api/canvases';
import type { Entries, Entry } from './PopMenu';

export const SIZES = [
  { label: 'Desktop', w: 1280, h: 800 },
  { label: 'Laptop', w: 1440, h: 900 },
  { label: 'Wide', w: 1920, h: 1080 },
  { label: 'Tablet', w: 820, h: 1180 },
  { label: 'Phone', w: 390, h: 844 },
] as const;

export type DownloadKind = 'zip' | 'png' | 'svg' | 'gif' | 'pdf' | 'page';

const SELECT_FIRST = 'Select a frame first.';
const ONLY_PAGES = 'Only a page can be saved as this.';

/** The kinds a download comes in. With a frame it is that frame; without one, ZIP and PDF hold every frame. */
export function downloadEntry(
  frame: CanvasBoard | null,
  moves: 'yes' | 'no' | 'unknown',
  run: (kind: DownloadKind) => void,
  wholePage: boolean,
): Entry {
  const page = frame?.kind === 'html';
  const still = frame && page && moves === 'no';
  const kind = (id: DownloadKind, label: string, icon: Entry['icon'], off?: string): Entry => ({
    label,
    icon,
    off,
    run: () => run(id),
    testId: `canvas-download-${id}`,
  });
  return {
    label: 'Download',
    icon: 'download',
    testId: 'canvas-menu-download',
    sub: [
      kind('zip', 'Files (ZIP)', 'download'),
      kind('png', 'Picture (PNG)', 'picture', frame ? undefined : SELECT_FIRST),
      kind('svg', 'Drawing (SVG)', 'line', !frame ? SELECT_FIRST : page ? undefined : ONLY_PAGES),
      kind(
        'gif',
        'Moving picture (GIF)',
        'play',
        !frame ? SELECT_FIRST : !page ? ONLY_PAGES : still ? 'Nothing in this frame moves.' : undefined,
      ),
      kind('pdf', 'Document (PDF)', 'page', frame && !page ? ONLY_PAGES : undefined),
      ...(wholePage ? [kind('page', 'This page as one picture (PNG)', 'picture')] : []),
    ],
    subNotes: [
      'A picture or document shows one moment: movement and buttons do not work in it. Files (ZIP) keeps everything.',
      ...(still ? ['GIF is off: nothing in this frame moves.'] : []),
    ],
  };
}

export interface MoreActions {
  canEdit: boolean;
  frame: CanvasBoard | null;
  moves: 'yes' | 'no' | 'unknown';
  isPage: boolean;
  inline: boolean;
  canMove: boolean;
  /** What Docs offers for the page the canvas is on. */
  pageEntries?: Entries;
  copy: () => void;
  download: (kind: DownloadKind) => void;
  code: () => void;
  styles: () => void;
  keys: () => void;
  link: () => void;
  tab: () => void;
  window: () => void;
  move: () => void;
}

/** The ⋯ menu of the top bar. */
export function moreEntries(a: MoreActions): Entries {
  const code = a.frame?.kind === 'html' || a.frame?.kind === 'empty';
  return [
    ...(a.canEdit ? [{ label: 'Save a copy', icon: 'copy', run: a.copy, testId: 'canvas-save-copy' } as Entry] : []),
    downloadEntry(a.frame, a.moves, a.download, true),
    {
      label: 'Code view',
      icon: 'page',
      off: code ? undefined : a.frame ? 'This frame has no code.' : SELECT_FIRST,
      run: a.code,
      testId: 'canvas-code-view',
    },
    ...(a.canEdit
      ? [{ label: 'Shared styles', icon: 'eye', run: a.styles, testId: 'canvas-design-system-btn' } as Entry]
      : []),
    { label: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: a.keys, testId: 'canvas-keys-btn' },
    'sep',
    { label: 'Copy link to canvas', icon: 'link', run: a.link, testId: 'canvas-copy-link' },
    ...(a.inline
      ? []
      : ([
          { label: 'Open in a Workspace tab', icon: 'panel', run: a.tab, testId: 'canvas-open-tab-btn' },
          { label: 'Open in its own window', icon: 'frame', run: a.window, testId: 'canvas-popout-btn' },
        ] as Entry[])),
    ...(a.canMove
      ? [{ label: 'Move to Docs', icon: 'upload', run: a.move, testId: 'canvas-move-docs-btn' } as Entry]
      : []),
    ...(a.pageEntries?.length
      ? (['sep', { label: 'This Docs page', icon: 'page', sub: a.pageEntries, testId: 'canvas-docs-page' }] as Entries)
      : []),
  ];
}

export interface FrameActions {
  canEdit: boolean;
  canComment: boolean;
  /** Who is changing its content now, if somebody else is. */
  heldBy: string | null;
  moves: 'yes' | 'no' | 'unknown';
  /** Zoomed far enough in for a page to take clicks. */
  live: boolean;
  /** Edit the page where it stands; left out for a frame that has none. */
  enter?: () => void;
  /** The large view. */
  open: () => void;
  edit: () => void;
  tryIt: () => void;
  comment: () => void;
  rename: () => void;
  size: (w: number, h: number) => void;
  fitHeight: () => void;
  customSize: () => void;
  copy: () => void;
  duplicate: () => void;
  replace: () => void;
  download: (kind: DownloadKind) => void;
  picture: () => void;
  link: () => void;
  present: () => void;
  earlier: () => void;
  code: () => void;
  remove: () => void;
}

const EDIT_WORDS: Partial<Record<CanvasBoard['kind'], string>> = {
  sketch: 'Edit the sketch',
  diagram: 'Edit the diagram',
  image: 'Draw on it',
};

/** The menu of one frame. Someone who can only look gets the entries that change nothing. */
export function frameEntries(b: CanvasBoard, a: FrameActions): Entries {
  const page = b.kind === 'html' || b.kind === 'empty';
  const held = a.heldBy ? `${a.heldBy} is editing it.` : undefined;
  const editWords = EDIT_WORDS[b.kind];
  const known = SIZES.some((s) => s.w === Math.round(b.w) && s.h === Math.round(b.h));
  const say = (on: boolean, e: Entry): Entries => (on ? [e] : []);
  return [
    ...say(a.canEdit && !!a.enter, {
      label: 'Open',
      icon: 'select',
      keys: 'Enter',
      off: held,
      run: a.enter,
      testId: 'canvas-menu-enter',
    }),
    { label: 'Large view', icon: 'eye', run: a.open, testId: 'canvas-menu-open' },
    ...say(a.canEdit && !!editWords, {
      label: editWords ?? '',
      icon: 'pencil',
      keys: 'Enter',
      off: held,
      run: a.edit,
      testId: 'canvas-menu-edit',
    }),
    ...say(b.kind === 'html', {
      label: 'Try it',
      icon: 'play',
      keys: 'I',
      off: a.live ? undefined : 'Zoom in to 40% or more to try it.',
      run: a.tryIt,
      testId: 'canvas-board-try',
    }),
    ...say(a.canComment, { label: 'Comment', icon: 'pin', keys: 'C', run: a.comment, testId: 'canvas-menu-comment' }),
    ...(a.canEdit
      ? ([
          { label: 'Rename', icon: 'text', keys: 'F2', run: a.rename, testId: 'canvas-menu-rename' },
          {
            label: 'Change size',
            icon: 'panel',
            testId: 'canvas-menu-size',
            sub: [
              ...SIZES.map((s) => ({
                label: s.label,
                keys: `${s.w} × ${s.h}`,
                checked: s.w === Math.round(b.w) && s.h === Math.round(b.h),
                run: () => a.size(s.w, s.h),
              })),
              'sep',
              ...(b.kind === 'html' ? [{ label: 'Fit the height to what is inside', run: a.fitHeight }] : []),
              { label: 'Custom…', checked: !known, run: a.customSize, testId: 'canvas-menu-size-custom' },
            ],
          },
          'sep',
          { label: 'Copy', icon: 'copy', keys: 'Ctrl C', run: a.copy, testId: 'canvas-menu-copy' },
          { label: 'Duplicate', icon: 'copy', keys: 'Ctrl D', run: a.duplicate, testId: 'canvas-menu-duplicate' },
          ...(b.kind === 'sketch' || b.kind === 'diagram'
            ? []
            : [
                {
                  label: 'Replace content…',
                  icon: 'upload',
                  off: held,
                  run: a.replace,
                  testId: 'canvas-menu-replace',
                },
              ]),
        ] as Entries)
      : []),
    'sep',
    downloadEntry(b, a.moves, a.download, false),
    { label: 'Copy as picture', icon: 'picture', run: a.picture, testId: 'canvas-menu-picture' },
    { label: 'Copy link to frame', icon: 'link', run: a.link, testId: 'canvas-menu-link' },
    'sep',
    { label: 'Present from here', icon: 'play', run: a.present, testId: 'canvas-menu-present' },
    ...say(a.canEdit && page, {
      label: 'Earlier versions of this frame',
      icon: 'history',
      run: a.earlier,
      testId: 'canvas-menu-earlier',
    }),
    ...say(page, { label: 'Code view', icon: 'page', keys: 'E', run: a.code, testId: 'canvas-menu-code' }),
    ...(a.canEdit
      ? ([
          'sep',
          {
            label: 'Delete frame',
            icon: 'trash',
            keys: 'Del',
            danger: true,
            run: a.remove,
            testId: 'canvas-menu-delete',
          },
        ] as Entries)
      : []),
  ];
}

export interface PlaneActions {
  canEdit: boolean;
  canComment: boolean;
  /** Paste what was copied; `null` when nothing was. */
  paste: (() => void) | null;
  selectAll: () => void;
  map: boolean;
  zoomed: boolean;
  tool: (t: 'board' | 'note' | 'arrow' | 'label' | 'comment') => void;
  add: (what: 'file' | 'sketch' | 'diagram') => void;
  canSketch: boolean;
  canDiagram: boolean;
  fit: () => void;
  whole: () => void;
  toggleMap: () => void;
  focus: () => void;
  present: () => void;
  keys: () => void;
}

/** The menu of a right click on the empty plane. */
export function planeEntries(a: PlaneActions): Entries {
  return [
    ...(a.canEdit
      ? ([
          {
            label: 'Paste',
            keys: 'Ctrl V',
            off: a.paste ? undefined : 'Copy a frame first',
            run: a.paste ?? undefined,
            testId: 'canvas-menu-paste',
          },
          { label: 'Select all', keys: 'Ctrl A', run: a.selectAll, testId: 'canvas-menu-all' },
          'sep',
          { label: 'New frame', icon: 'frame', keys: 'B', run: () => a.tool('board') },
          { label: 'Add note', icon: 'note', keys: 'N', run: () => a.tool('note') },
          { label: 'Add arrow', icon: 'arrow', keys: 'A', run: () => a.tool('arrow') },
          { label: 'Add label', icon: 'text', keys: 'T', run: () => a.tool('label') },
          { label: 'Add from a picture or page', icon: 'upload', run: () => a.add('file') },
          ...(a.canSketch ? [{ label: 'Add a sketch', icon: 'pencil', run: () => a.add('sketch') }] : []),
          ...(a.canDiagram ? [{ label: 'Add a diagram', icon: 'diagram', run: () => a.add('diagram') }] : []),
        ] as Entries)
      : []),
    ...(a.canComment
      ? ([{ label: 'Add comment', icon: 'pin', keys: 'C', run: () => a.tool('comment') }] as Entries)
      : []),
    ...(a.canEdit || a.canComment ? (['sep'] as Entries) : []),
    { label: 'Fit everything', keys: '0', run: a.fit },
    { label: 'Zoom to 100%', keys: '1', off: a.zoomed ? undefined : 'It is at 100% already.', run: a.whole },
    { label: 'Show map', keys: 'M', checked: a.map, run: a.toggleMap },
    { label: 'Focus on the plane', keys: 'F', run: a.focus },
    'sep',
    { label: 'Present', icon: 'play', keys: 'P', run: a.present },
    { label: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: a.keys },
  ];
}
