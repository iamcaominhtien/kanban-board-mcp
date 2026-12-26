import { plainText } from './logText';
import type { AssumptionImpact, AssumptionState, EvidenceKind, IdeaEvidence } from '../../types/idea';
import { SKETCH_LINE } from '../sketch/sketchRefs';
import type { IdeaIconName } from './ideaIcons';
import { keepWords } from './brackets';

/** What the server takes as the text of an assumption, in characters. */
export const MAX_ASSUMPTION = 500;
/** What the server takes as a note, in characters. */
export const MAX_NOTE = 4000;

/** How a piece of evidence is called and drawn: its kind, with pictures and canvases told apart. */
export type EvidenceType = EvidenceKind | 'picture' | 'canvas';

type Piece = Pick<IdeaEvidence, 'kind' | 'ref' | 'title'>;

/** Each type's name and icon, in the order a summary lists them. */
export const EVIDENCE_TYPES: Record<EvidenceType, { name: string; many: string; icon: IdeaIconName }> = {
  comment: { name: 'Comment', many: 'comments', icon: 'comment' },
  picture: { name: 'Picture', many: 'pictures', icon: 'image' },
  file: { name: 'File', many: 'files', icon: 'attach' },
  link: { name: 'Link', many: 'links', icon: 'link' },
  ticket: { name: 'Ticket', many: 'tickets', icon: 'square' },
  sketch: { name: 'Sketch', many: 'sketches', icon: 'brush' },
  diagram: { name: 'Diagram', many: 'diagrams', icon: 'shapes' },
  canvas: { name: 'Canvas', many: 'canvases', icon: 'frame' },
  note: { name: 'Note', many: 'notes', icon: 'page' },
};

const PICTURE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

/** The type of a piece of evidence. A file that is an image is a picture; a canvas is kept as a diagram. */
export function evidenceType(e: Piece): EvidenceType {
  if (e.kind === 'file' && (PICTURE.test(e.ref.split(/[?#]/)[0]) || PICTURE.test(e.title))) return 'picture';
  if (e.kind === 'diagram' && /\bcv_[0-9a-f]{8}\b/.test(e.ref)) return 'canvas';
  return e.kind;
}

/** What makes two pieces the same one: a drawing is told by its id, however its line was titled. The server compares
 * them the same way. */
export function evidenceKey(e: Pick<IdeaEvidence, 'kind' | 'ref'>): string {
  const drawn = e.kind === 'sketch' || e.kind === 'diagram' ? /\b(?:sk|dg|cv)_[0-9a-f]{8}\b/.exec(e.ref) : null;
  return `${e.kind}:${drawn ? drawn[0] : e.ref}`;
}

/** Whether what a request threw says that a ticket is gone or not for this person; a server that is down does not. */
export function isGone(error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return status === 404 || status === 403;
}

/** The longest note that is its own summary ("2 runs compared"). */
const SHORT_NOTE = 32;

/** Counts evidence by type, as one line: "2 comments, 1 picture". A short note that is all there is speaks for itself. */
export function evidenceSummary(evidence: Piece[]): string {
  if (evidence.length === 1 && evidence[0].kind === 'note') {
    const words = evidence[0].title || evidence[0].ref;
    if (words.length <= SHORT_NOTE) return words;
  }
  const types = evidence.map(evidenceType);
  return (Object.keys(EVIDENCE_TYPES) as EvidenceType[])
    .flatMap((type) => {
      const n = types.filter((t) => t === type).length;
      if (n === 0) return [];
      const { name, many } = EVIDENCE_TYPES[type];
      return [n === 1 ? `1 ${name.toLowerCase()}` : `${n} ${many}`];
    })
    .join(', ');
}

/** What a piece of evidence is called on screen. */
export function evidenceTitle(e: Piece): string {
  // what a log entry said is kept as it was typed: a title shows its words
  if (e.ref.startsWith('log:')) return plainText(e.title) || 'Log entry';
  if (e.kind === 'comment') return e.title.replace(/” · user( in [A-Z][A-Z0-9]*-\d+)?$/, '” · You$1') || e.ref;
  return e.title || SKETCH_LINE.exec(e.ref)?.[1] || /^!?\[([^\]\n]+)\]\(/.exec(e.ref)?.[1] || e.ref;
}

/** The colours of an impact, as the design draws its pill. */
export const IMPACT_NAMES: Record<AssumptionImpact, string> = { high: 'High', medium: 'Medium', low: 'Low' };
/** The names of the assumption statuses. */
export const STATE_NAMES: Record<AssumptionState, string> = {
  untested: 'Untested',
  testing: 'Testing',
  validated: 'Validated',
  disproved: 'Disproved',
};

/** The words of a Markdown comment as one short line, without its marks. */
export function plainWords(markdown: string, max = 140): string {
  const bare = markdown.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  // a link or a mention: its words
  const text = keepWords(bare, { open: '[', lead: '@', tail: /\([^)]*\)/y })
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** A comment that can be evidence. */
export interface CommentPiece {
  id: string;
  body: string;
  /** The name shown for who wrote it; `You` is kept as `user`, since others read the evidence too. */
  author: string;
  /** The ticket it is on; none for a comment of the idea. */
  ticketId?: string;
}

/** How a comment is kept as evidence: `“I always check the bill after” · Hoa Mai in KAN-198`. */
export function commentEvidence(c: CommentPiece): { kind: 'comment'; ref: string; title: string } {
  const where = c.ticketId ? ` in ${c.ticketId}` : '';
  return {
    kind: 'comment',
    ref: c.ticketId ? `comment:${c.ticketId}:${c.id}` : `comment:${c.id}`,
    title: `“${plainWords(c.body) || 'Comment'}” · ${c.author === 'You' ? 'user' : c.author}${where}`,
  };
}

/** The quote and the place of a comment kept as evidence; a title of another shape is all quote. */
export function commentParts(title: string): { quote: string; ticketId?: string } {
  const m = /^(“.*”) · .+?(?: in ([A-Z][A-Z0-9]*-\d+))?$/s.exec(title);
  return m ? { quote: m[1], ticketId: m[2] } : { quote: title };
}

const OPENERS =
  'The A An This That These Those It They People Users Members Teams Customers Most Many Some Every Each Our No One There';
const OPENING_VERBS =
  'Adding Allowing Asking Automating Building Buying Changing Charging Choosing Creating Doing Dropping Exporting Fixing ' +
  'Giving Having Hiding Importing Including Keeping Launching Letting Linking Listing Lowering Making Marking Merging ' +
  'Moving Naming Offering Opening Paying Putting Raising Reading Reducing Removing Replacing Reusing Running Saving ' +
  'Selling Sending Setting Sharing Shipping Showing Sorting Splitting Starting Stopping Storing Supporting Switching ' +
  'Taking Teaching Telling Testing Tracking Training Turning Using Warning Writing';
const OPENING_WORDS = [...OPENERS.split(' '), ...OPENING_VERBS.split(' ')].join('|');
const OPENING_WORD = new RegExp(String.raw`^(?:${OPENING_WORDS})(?=\s)`);

/** The words of an assumption after "We believe", which every row says itself. A first word that is only capital
 * because it opened the sentence is written small; a name keeps its capital. A word in "-ing" counts as such an opener
 * only when it is one of the verbs listed, since names end so too (Beijing, Sterling). */
export function beliefText(text: string): string {
  const rest = text.trim().replace(/^we believe\b[\s:,]*/i, '');
  return rest.replace(OPENING_WORD, (w) => w.toLowerCase());
}

/** "due today", "due Friday" for a day of the coming week, else "due 3 Jan"; "was due" once it has passed. */
export function dueLabel(iso: string, now: Date = new Date()): string {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(day.getTime())) return '';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((day.getTime() - today.getTime()) / 86400000);
  if (days === 0) return 'due today';
  if (days > 0 && days < 7) return `due ${day.toLocaleDateString('en-GB', { weekday: 'long' })}`;
  const year = day.getFullYear() === now.getFullYear() ? undefined : ('numeric' as const);
  return `${days < 0 ? 'was due' : 'due'} ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year })}`;
}

/** A typed address as a web address ("example.com" gets https://), or null when it is not one. */
export function webAddress(typed: string): string | null {
  const text = typed.trim();
  const named = /^https?:\/\//i.test(text);
  const full = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[\w.-]+:\d/.test(text) ? text : `https://${text}`;
  // a bare word is no address, but a host of the local network is once "http://" is written
  if (/\s/.test(text) || (!named && !/^https?:\/\/[^/]*(\.|localhost|:\d)/i.test(full))) return null;
  // `v1.2` is a version: without "http://" a name ends in letters, unless it is four numbers
  if (!named && /^[^/:?#]*\.\d+$/.test(text.split(/[/:?#]/)[0]) && !/^(\d{1,3}\.){3}\d{1,3}([/:?#]|$)/.test(text))
    return null;
  try {
    return new URL(full).protocol.startsWith('http') ? full : null;
  } catch {
    return null;
  }
}
