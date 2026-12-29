/**
 * Who the characters are and how long their loops take (`design/detail/cast.md`, `design/home/characters`). Pure data,
 * without React, so every place on Home draws a role the same way.
 */

/** The file name of a character's sheets. */
export type Sheet =
  'pm' | 'ba' | 'ux' | 'dev' | 'qa' | 'rev' | 'uat' | 'doc' | 'ops' | 'sec' | 'data' | 'tri' | 'lead' | 'mcp' | 'plain';

export type CastState = 'work' | 'ask' | 'done' | 'rest' | 'stuck';

/**
 * The server's role keys (`kb-ai-know`'s packs, and `guest` for an outside AI) and the sheet names, as sheets and the
 * words of `design/detail/states.json`.
 */
const NAMES: Record<Sheet, string> = {
  pm: 'Project manager',
  ba: 'Business analyst',
  ux: 'Designer',
  dev: 'Developer',
  qa: 'Tester',
  rev: 'Reviewer',
  uat: 'User tester',
  doc: 'Technical writer',
  ops: 'DevOps',
  sec: 'Security reviewer',
  data: 'Data analyst',
  tri: 'Triage',
  lead: 'Lead',
  mcp: 'Your Claude Code',
  plain: 'AI',
};

const KEYS = new Map<string, Sheet>(
  Object.entries({
    designer: 'ux',
    developer: 'dev',
    reviewer: 'rev',
    user_tester: 'uat',
    tech_writer: 'doc',
    devops: 'ops',
    security: 'sec',
    data_analyst: 'data',
    triage: 'tri',
    guest: 'mcp',
  } satisfies Record<string, Sheet>),
);

const SHEETS = new Set(Object.keys(NAMES).filter((key) => key !== 'plain'));

const isSheet = (key: string): key is Sheet => SHEETS.has(key);

/** A role's key as words: "release_notes_writer" is "Release notes writer". */
function words(key: string): string {
  const said = key.replace(/[_-]+/g, ' ').trim();
  return said ? said.charAt(0).toUpperCase() + said.slice(1) : 'AI';
}

/** The sheets and the full name of a role; a role the user made has the plain body and its own name. */
export function roleOf(key: string): { sheet: Sheet; name: string } {
  const sheet = KEYS.get(key) ?? (isSheet(key) ? key : null);
  return sheet ? { sheet, name: NAMES[sheet] } : { sheet: 'plain', name: words(key) };
}

const STATE_WORDS: Record<CastState, string> = {
  work: 'at work',
  ask: 'needs you',
  stuck: 'set aside',
  done: 'just finished',
  rest: 'resting',
};

/**
 * What the pointer shows and a screen reader says: "Security reviewer, Backend team, needs you".
 * For an outside AI `team` is its client's own name, said in place of the role.
 */
export function nameOf(role: string, team: string, state: CastState): string {
  const { sheet, name } = roleOf(role);
  const outside = sheet === 'mcp';
  // an outside AI is called what its client is called
  return [outside ? team || name : name, outside ? '' : team, STATE_WORDS[state]].filter(Boolean).join(', ');
}

export const FRAMES: Record<CastState, number> = { work: 16, ask: 16, done: 16, rest: 8, stuck: 8 };

/**
 * One frame of each state in milliseconds. The approved ones are 90, 65, 70, 230 and 170; each here is within 5% of its
 * own, chosen so that the picture changes of several figures fall on the same moments.
 */
export const FRAME_MS: Record<CastState, number> = { work: 90, ask: 67.5, done: 67.5, rest: 225, stuck: 168.75 };

/** One loop of a state's sheet, in milliseconds. */
export const loopMs = (state: CastState): number => FRAMES[state] * FRAME_MS[state];

/** How long a character moves after something happened to it, with "Calm". */
export const CALM_MS = 4000;

/** The whole loops that come closest to `CALM_MS`. */
export const calmLoops = (state: CastState): number => Math.max(1, Math.round(CALM_MS / loopMs(state)));

/** How long a run that ended cheers before the card is as the others. */
export const CHEER_MS = 5000;

/** The number `text` ends in, for ties: what ends in none goes after every number. */
export function trailingNumber(text: string): number {
  let start = text.length;
  while (start > 0 && text[start - 1] >= '0' && text[start - 1] <= '9') start -= 1;
  return start === text.length ? Number.MAX_SAFE_INTEGER : Number(text.slice(start));
}

/** At most this many characters move at the same time. */
export const MOVERS = 6;

/** Under this size a character is its face alone, still, in a circle. */
export const FACE_UNDER = 60;

/** The colour of a team without one, and of an outside AI (`tokens.css`, `--team-none`). */
export const NO_TEAM = '#4a5878';

const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** The contrast of white letters on `[r, g, b]`, each from 0 to 255. */
export function contrastWithWhite([r, g, b]: readonly number[]): number {
  const light = 0.2126 * channel(r / 255) + 0.7152 * channel(g / 255) + 0.0722 * channel(b / 255);
  return 1.05 / (light + 0.05);
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * The colour of a team's board: the team's own, scaled toward black until white letters have 4.5:1.
 * A team without one, or with one that is no hex colour, is grey.
 */
export function boardColor(color: string | null | undefined): string {
  const found = color ? HEX.exec(color.trim()) : null;
  if (!found) return NO_TEAM;
  const hex = found[1].length === 3 ? [...found[1]].map((c) => c + c).join('') : found[1];
  let rgb = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  while (contrastWithWhite(rgb) < 4.5) rgb = rgb.map((c) => Math.floor(c * 0.95));
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
