// The icons of the shell, as drawn on the design canvas (24 x 24, one stroke width).
const PATHS = {
  page: 'M6 3h9l4 4v14H6zM15 3v4h4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  frame: 'M7 3v18M17 3v18M3 7h18M3 17h18',
  text: 'M5 7V4h14v3M12 4v16M9 20h6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6',
  up: 'M6 15l6-6 6 6',
  pin: 'M12 21s6-5.5 6-11a6 6 0 10-12 0c0 5.5 6 11 6 11zM12 8v4M10 10h4',
  comment: 'M4 5h16v11H10l-5 4v-4H4z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  history: 'M4 12a8 8 0 108-8 8 8 0 00-6.5 3.3M4 4v4h4M12 8v4l3 2',
  play: 'M7 5l12 7-12 7z',
  search: 'M17 11a6 6 0 11-12 0 6 6 0 0112 0zM16 16l4 4',
  check: 'M5 12l5 5 9-10',
  close: 'M6 6l12 12M18 6L6 18',
  picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  select: 'M5 3l14 7-6 2-2 6z',
  hand: 'M8 13V6a1.5 1.5 0 013 0v5-6a1.5 1.5 0 013 0v6-4a1.5 1.5 0 013 0v8c0 4-2.5 6-6 6s-5-2-7-6c1-1.5 2.5-1 4 .5',
  note: 'M5 4h14v10l-6 6H5zM13 20v-6h6',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6',
  redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6',
  arrow: 'M5 19L19 5M10 5h9v9',
  upload: 'M12 16V5M7 10l5-5 5 5M5 20h14',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  sun: 'M16 12a4 4 0 11-8 0 4 4 0 018 0zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  line: 'M5 19L19 5',
  warning: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  info: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0zM12 11v5M12 8h.01',
  keyboard: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
  panel: 'M4 5h16v14H4zM10 5v14',
  diagram: 'M3 4h7v5H3zM14 15h7v5h-7zM6.5 9v8.5H14',
  eye: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
  spark: 'M12 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  // what the insert list offers
  container: 'M4 4h16v16H4zM4 10h16',
  rectangle: 'M5 5h14v14H5z',
  ellipse: 'M20 12a8 8 0 11-16 0 8 8 0 0116 0z',
  slant: 'M4 20L20 4',
  words: 'M5 7V4h14v3M12 4v16M9 20h6',
  star: 'M12 4l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z',
  bullets: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  cells: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  pushbutton: 'M4 8h16v8H4zM9 12h6',
  field: 'M3 8h18v8H3zM7 10v4',
  longfield: 'M3 5h18v14H3zM7 9h7M7 12h10M18 16l1-1',
  tick: 'M5 5h14v14H5zM8 12l3 3 5-6',
  dropdown: 'M4 8h16v8H4zM14 11l2 2 2-2',
  // arranging, and the list of layers
  group: 'M4 4h6v6H4zM14 14h6v6h-6zM14 4h6M20 4v6M4 14v6h6',
  component:
    'M12 3l3.5 3.5L12 10 8.5 6.5zM6.5 8.5L10 12l-3.5 3.5L3 12zM17.5 8.5L21 12l-3.5 3.5L14 12zM12 14l3.5 3.5L12 21l-3.5-3.5z',
  alignLeft: 'M4 4v16M8 8h10M8 14h6',
  alignCentre: 'M12 4v16M6 8h12M8 14h8',
  alignRight: 'M20 4v16M6 8h10M10 14h6',
  gaps: 'M4 4v16M20 4v16M9 8h6v8H9z',
  layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 017-2.6',
  hide: 'M3 3l18 18M10 5.2A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3 3.6M6 6.6A17 17 0 002 12s4 7 10 7a10 10 0 004-.8',
  // what Present's tool bar offers
  desktop: 'M3 5h18v11H3zM8 20h8M12 16v4',
  tablet: 'M6 3h12v18H6zM11 18h2',
  phone: 'M8 3h8v18H8zM11 18h2',
  rotate: 'M20 12a8 8 0 11-2.3-5.6M20 4v4h-4',
  outline: 'M4 4h16v16H4zM8 8h8v8H8z',
  fitScreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  fitWidth: 'M4 4v16M20 4v16M8 12h8M10 9l-3 3 3 3M14 9l3 3-3 3',
  frames: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  strip: 'M4 5h16v8H4zM4 16h4v3H4zM10 16h4v3h-4zM16 16h4v3h-4z',
  focus: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  more: '',
} as const;

export type ShellIconName = keyof typeof PATHS;

/** One icon of the shell; the control around it carries the name. */
export function ShellIcon({ name, size = 16 }: { name: ShellIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={size <= 14 ? 2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: 'none' }}
    >
      {name === 'more' ? (
        <g fill="currentColor" stroke="none">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </g>
      ) : (
        <path d={PATHS[name]} />
      )}
    </svg>
  );
}
