/** The icons an Icon can be changed to (board PanelPropsContent2). Each is drawn in a 24 by 24 box with lines. */
export interface IconChoice {
  name: string;
  /** Other words it is found by. */
  words: string;
  path: string;
}

const RING = 'M21 12a9 9 0 11-18 0 9 9 0 0118 0z';
const SMALL_RING = 'M15 12a3 3 0 11-6 0 3 3 0 016 0z';

export const ICONS: IconChoice[] = [
  {
    name: 'Star',
    words: 'favourite rating',
    path: 'M12 4l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z',
  },
  { name: 'Check', words: 'tick done ok', path: 'M5 12l5 5 9-10' },
  { name: 'Plus', words: 'add new', path: 'M12 5v14M5 12h14' },
  { name: 'Search', words: 'find magnifier', path: 'M17 11a6 6 0 11-12 0 6 6 0 0112 0zM16 16l4 4' },
  { name: 'Eye', words: 'show see view', path: `M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z${SMALL_RING}` },
  {
    name: 'Link',
    words: 'chain address',
    path: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1',
  },
  { name: 'Picture', words: 'image photo', path: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01' },
  { name: 'Comment', words: 'message chat talk', path: 'M4 5h16v11H10l-5 4v-4H4z' },
  {
    name: 'Bin',
    words: 'trash delete remove',
    path: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  },
  { name: 'Lock', words: 'password safe', path: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3' },
  { name: 'Info', words: 'about help', path: `${RING}M12 11v5M12 8h.01` },
  { name: 'Warning', words: 'alert danger', path: 'M12 4l9 16H3zM12 10v4M12 17h.01' },
  { name: 'Play', words: 'start video', path: 'M7 5l12 7-12 7z' },
  { name: 'Download', words: 'save arrow down', path: 'M12 4v11M7 10l5 5 5-5M5 20h14' },
  { name: 'Upload', words: 'send arrow up', path: 'M12 16V5M7 10l5-5 5 5M5 20h14' },
  { name: 'Spark', words: 'ai magic new', path: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z' },
  { name: 'Page', words: 'document file', path: 'M6 3h9l4 4v14H6zM15 3v4h4' },
  { name: 'Frame', words: 'screen crop', path: 'M7 3v18M17 3v18M3 7h18M3 17h18' },
];

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** The icons that go with some words; all of them for none. */
export const findIcons = (words: string): IconChoice[] => {
  const parts = plain(words).split(/\s+/).filter(Boolean);
  return ICONS.filter((i) => parts.every((p) => plain(`${i.name} ${i.words}`).includes(p)));
};
