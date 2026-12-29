#!/usr/bin/env node
// Checks the detailed design and takes a picture of every state into shots/.
//   node design/detail/check.mjs                 everything
//   node design/detail/check.mjs --write         first writes what is made from states.json and the pages: states.js, the
//                                                field `motion`, and the tables inside <screen>.md
//   node design/detail/check.mjs --screen checks only the pages of this screen (the lists are always read as a whole)
//   node design/detail/check.mjs --lists         only the lists and the source text, no browser
// It needs Playwright with Chromium: installed for the project, or found through NODE_PATH.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { measure, audit, play, twice, focused, feet, onCall } from './check-page.mjs';
import { blinks, again, late, flashes, soundFaults, groundFaults, knownField } from './rules.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const only = flag('--screen') ? args[args.indexOf('--screen') + 1] : null;
const file = (name) => path.join(HERE, name);
/** The sample data of Home, read when a page of Home is looked at: a copy of this folder alone has none. */
const sample = () => JSON.parse(fs.readFileSync(path.join(HERE, '..', 'home', 'home-snapshot.json'), 'utf8'));
const read = (name) => fs.readFileSync(file(name), 'utf8');

const SCREENS = { criteria: 'A2', question: 'A3', outside: 'A4', checks: 'A5', release: 'A6', goal: 'A7a', plan: 'A7b', drive: 'A8', rules: 'A9', go: 'A10a', releasepage: 'A10b', home: 'B6', widgets: 'B7a', gallery: 'B8a', layouts: 'B8b', desktop: 'B10', apps: 'B15', screens: 'B20', cast: 'B9', call: 'B13', corner: 'B14', lock: 'B11' };
const WIDTHS = [1280, 820, 390];
/** The pages of Home (B0a): they fill the window at the design size of its ratio and have one look, the painting's. */
export const HOME = ['home', 'widgets', 'gallery', 'layouts', 'desktop', 'apps', 'screens', 'cast', 'call', 'corner', 'lock'];
/** The windows a screen is looked at in. `main` is the one its parts, clicks and values are read in; `shot` names its picture. */
const view = (width, height, o = {}) => ({ width, height, theme: 'light', zoom: null, touch: false, shot: null, main: false, ...o });
export const viewsOf = (screen) => (HOME.includes(screen)
  ? [view(1600, 1000, { main: true, touch: true }), view(2560, 1080, { shot: 'png', touch: true }), view(1280, 800, { shot: 'small.png', touch: true }),
    view(1920, 1080, { touch: true }), view(1080, 1920, { touch: true }), view(1920, 1080, { zoom: 1.25, touch: true }), view(1920, 1080, { zoom: 1.5, touch: true }),
    // the corner window is also drawn at the 200% scale of a display
    ...(screen === 'corner' ? [view(1920, 1080, { zoom: 2, touch: true })] : [])]
  : WIDTHS.flatMap((width) => ['light', 'dark'].map((theme) => view(width, 480, {
    theme, touch: width < 1100, main: width === 1280 && theme === 'light', shot: { '1280 light': 'png', '390 light': '390.png', '1280 dark': 'dark.png' }[`${width} ${theme}`] ?? null,
  }))));
const called = (v) => `${v.width}${v.zoom ? ` px at ${v.zoom * 100}%` : ' px'}${v.height === 480 ? `, ${v.theme}` : ` × ${v.height}`}`;
/** The pages of A0b: some of their lists keep the browser's small type, which they shipped with. */
const BEFORE_A0C = ['criteria', 'question', 'outside', 'checks', 'release'];
const KINDS = ['empty', 'loading', 'normal', 'long text', 'Vietnamese text', 'many', 'too many', 'pointer over', 'pressed', 'keyboard focus', 'disabled with its reason', 'at work', 'done', 'failed', 'not connected', 'changed by somebody else meanwhile', 'no right to change'];
const FIELDS = ['id', 'tickets', 'screen', 'part', 'state', 'enters_by', 'leaves_by', 'data', 'words', 'keyboard', 'motion', 'moves'];

// The two tables of #494 (A6): from | event | to
const RELEASE = `draft | Approve | running
running | Pause, goal changed, team gone or unhealthy | paused
running | Stop | paused
running | every ticket is moved_out | paused
paused | Go on | running
paused | after a changed goal: Approve | running
running | every ticket is in or moved_out, at least one is in | ready
ready | a ticket is added | running
ready | Go, with a pull request | handed_over
ready | Go, local merge | released
handed_over | the pull request is merged | released
handed_over | the pull request is closed unmerged | ready
handed_over | a ticket is added | running
draft | Close | closed
running | Close | closed
paused | Close | closed
ready | Close | closed
handed_over | Close | closed`.split('\n');
const TICKET = `waiting | a run starts | at_work
at_work | the run asks a question or hits the usage limit | at_work
at_work | the run ends well | checking
at_work | the run ends failed or blocked | at_work
at_work | the run ends failed or blocked, the third time | set_aside
at_work | the app closes or the release is stopped | waiting
at_work | Move out: refused | at_work
waiting | Move out | moved_out
checking | Move out | moved_out
moved_out | Try once more, or added again | waiting
at_work | a person cancels this one run | set_aside
checking | join succeeds | in
checking | something is missing | at_work
checking | something is missing, the third time | set_aside
set_aside | Try once more | at_work
set_aside | Leave it or Move out | moved_out
set_aside | Accept anyway | in
checking | Accept anyway | in`.split('\n');

export const faults = [];
const fault = (where, rule) => faults.push(`${where}: ${rule}`);

// ---- names of tokens.css
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
function tokens() {
  const [light, dark] = strip(read('tokens.css')).split(/\[data-look='dark'\]\s*\{/);
  const names = (text) => new Map([...(text ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  return { light: names(light), dark: names(dark) };
}

// ---- lists
const text = (v) => typeof v === 'string' && v.trim() !== '';
const describe = (c) => `${c.part}: ${c.property} ${c.from} → ${c.to}, ${c.ms} ms${c.delay ? ` after ${c.delay} ms` : ''}, ${c.curve}`;
export const motionOf = (row) => {
  const moves = (row.moves ?? []).map((m) => `${m.start} → ${m.to}: ${(m.changes ?? []).map(describe).join('; ')}${m.sound ? `; sound: ${m.sound}` : ''}; reduced: ${m.reduced}`);
  const runs = (row.runs ?? []).map((c) => `goes on: ${describe(c)}${c.repeat ? ', again and again' : ''}`);
  return [...runs, ...moves].join(' / ') || 'nothing moves';
};
function checkChange(where, c, names) {
  for (const k of ['part', 'property', 'curve']) if (!text(c[k])) fault(where, `a change has no ${k}`);
  if (!['from', 'to'].includes(c.on)) fault(where, `a change of ${c.part} does not say if it is drawn on the state it leaves or the one it reaches (on)`);
  for (const k of ['from', 'to']) if (c[k] === undefined || c[k] === null || c[k] === '') fault(where, `the change of ${c.part} has no ${k === 'from' ? 'start' : 'end'} value (${k})`);
  if (c.from !== undefined && c.from === c.to) fault(where, `the change of ${c.part} ends where it starts (${c.from})`);
  if (!(typeof c.ms === 'number' && c.ms > 0)) fault(where, `the change of ${c.part} has no time (ms)`);
  else if (!names.has(`--ms-${c.ms}`)) fault(where, `the time ${c.ms} ms of ${c.part} is not in tokens.css (--ms-${c.ms})`);
  if (typeof c.delay !== 'number') fault(where, `the change of ${c.part} has no delay`);
  if (c.curve && !names.has(`--curve-${c.curve}`)) fault(where, `the curve ${c.curve} is not in tokens.css`);
  for (const v of [c.from, c.to]) {
    if (/^--/.test(v) && !names.has(v)) fault(where, `${v} is not in tokens.css`);
    const px = /^-?(\d+)px$/.exec(v);
    if (px && !names.has(`--space-${px[1]}`)) fault(where, `the size ${v} of ${c.part} is not in tokens.css`);
    if (/%$/.test(v) && Number.parseFloat(v) % 50) fault(where, `the share ${v} of ${c.part} is not a half or a whole`);
    if (/^#|^rgb|^hsl/.test(v)) fault(where, `the colour ${v} of ${c.part} is not a name of tokens.css`);
  }
}
function checkRows(rows, names) {
  const ids = new Set(rows.map((r) => r.id));
  const seen = new Set();
  const into = new Set(rows.flatMap((r) => [...(r.moves ?? []).filter((m) => m.to !== r.id).map((m) => m.to), ...(r.runs ?? []).map((c) => c.then)]));
  // walks from every state a page can open in
  const reached = new Set();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const next = rows.filter((r) => r.opens);
  while (next.length) {
    const r = next.pop();
    if (!r || reached.has(r.id)) continue;
    reached.add(r.id);
    next.push(...[...(r.moves ?? []).map((m) => m.to), ...(r.runs ?? []).map((c) => c.then)].map((to) => byId.get(to)));
  }
  for (const r of rows) {
    const at = r.id ?? '(a row without an id)';
    if (seen.has(r.id)) fault(at, 'this id is there twice');
    seen.add(r.id);
    for (const k of FIELDS) if (r[k] === undefined) fault(at, `the field ${k} is missing`);
    for (const k of ['enters_by', 'data', 'words', 'keyboard']) if (!text(r[k])) fault(at, `${k} is empty`);
    if (r.id !== `${r.screen}.${r.part}.${r.state}`) fault(at, `the id is not ${r.screen}.${r.part}.${r.state}`);
    if (!SCREENS[r.screen]) fault(at, `there is no screen ${r.screen}`);
    if (!Array.isArray(r.tickets) || !r.tickets.length) fault(at, 'tickets is empty: name the ticket that builds it');
    else for (const t of r.tickets) if (!/^[ABC]\d+[a-z]?$/.test(t)) fault(at, `${t} is not the name of a ticket, such as A3`);
    if (!reached.has(r.id)) fault(at, `cannot be reached: ${into.has(r.id) ? 'the moves that lead to it start in states that cannot be reached' : 'no move leads to it'}, and it is not marked with "opens" (the page can open in it)`);
    const moves = Array.isArray(r.moves) ? r.moves : [];
    const leaves = Array.isArray(r.leaves_by) ? r.leaves_by : [];
    for (const [field, text] of Object.entries({ enters_by: r.enters_by, leaves_by: leaves.join(' '), words: r.words, keyboard: r.keyboard, data: r.data, motion: r.motion, moves: moves.map((m) => [m.start, m.meanwhile, m.interrupted, m.reduced].join(' ')).join(' ') })) {
      if (/\bundefined\b|\bNaN\b|^none: null/.test(String(text))) fault(at, `${field} has no text where one was meant (undefined, NaN or null)`);
    }
    const last = moves.length === 0 && leaves.length === 1 && /^none: \S/.test(leaves[0]);
    if (!last && (!moves.length || !leaves.length || leaves.some((l) => /^none/.test(l)))) fault(at, 'cannot be left: it has no move, and leaves_by is not exactly ["none: <the rule>"]');
    if (moves.length && moves.every((m) => m.to === r.id)) fault(at, 'cannot be left: its moves lead back to itself');
    if (moves.length && (leaves.length !== moves.length || leaves.some((l, i) => l !== `${moves[i].start} → ${String(moves[i].to).split('.').pop()}`))) fault(at, 'leaves_by does not have one entry for each move, as “<what starts it> → <state>”');
    if (new Set(moves.map((m) => m.to)).size !== moves.length) fault(at, 'two moves lead to the same state: write them as one');
    for (const m of moves) {
      const where = `${at} → ${m.to ?? '?'}`;
      if (!text(m.start)) fault(where, 'the move has no start');
      if (!text(m.to)) fault(where, 'the move has no end (to)');
      else if (!ids.has(m.to)) fault(where, 'the move ends in a state that is not in the list');
      for (const [k, name] of [['reduced', 'reduced form'], ['meanwhile', 'word on what can be done meanwhile'], ['interrupted', 'word on what an interruption does']]) if (!text(m[k])) fault(where, `the move has no ${name}`);
      if (!Array.isArray(m.changes) || !m.changes.length) fault(where, 'the move changes nothing');
      for (const c of m.changes ?? []) checkChange(where, c, names);
    }
    for (const c of r.runs ?? []) checkChange(`${at}, goes on`, c, names);
    if (HOME.includes(r.screen)) for (const f of [...blinks(r), ...again(r), ...late(r), ...flashes(r)]) fault(at, f);
    if (r.motion !== motionOf(r)) fault(at, 'the field motion is not the text of its moves: run check.mjs --write');
  }
  for (const [id, f] of soundFaults(rows)) fault(id, f);
  for (const [screen, ticket] of Object.entries(SCREENS)) if (!rows.some((r) => r.screen === screen && r.tickets?.includes(ticket))) fault(screen, `no state names ${ticket}`);
}
/** The states and the moves of the release and of its tickets are the tables of A6, no more and no less. */
function checkTables(rows) {
  const lives = { head: RELEASE, ticket: TICKET };
  const lifeOf = (r) => ({ head: 'head', paused: 'head', blocked: 'head', ticket: 'ticket', row: 'ticket' })[r?.part] ?? ({ 'ask.no_checks': 'head', 'ask.close': 'head', 'ask.add_handed': 'head', 'ask.accept_ready': 'ticket', 'ask.accept_checking': 'ticket' })[`${r?.part}.${r?.state}`];
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const [part, table] of Object.entries(lives)) {
    const mine = rows.filter((r) => r.screen === 'release' && lifeOf(r) === part);
    const states = new Set(table.flatMap((l) => [l.split(' | ')[0], l.split(' | ')[2]]));
    const drawn = new Set(rows.filter((r) => r.screen === 'release' && r.part === part).map((r) => r.state));
    for (const s of states) if (!drawn.has(s)) fault(`release.${part}.${s}`, 'this state of the table in A6 is not drawn');
    for (const s of drawn) if (!states.has(s)) fault(`release.${part}.${s}`, 'this state is not in the table of A6');
    const found = new Set();
    for (const r of mine) {
      const from = r.state_of ?? r.state;
      if (!states.has(from)) fault(r.id, `state_of ${from} is not in the table of A6`);
      for (const m of r.moves ?? []) {
        const goal = byId.get(m.to);
        if (lifeOf(goal) !== part) continue;
        const line = `${from} | ${m.event} | ${goal.state_of ?? goal.state}`;
        if (m.event && !table.includes(line)) fault(`${r.id} → ${m.to}`, `“${line}” is not a row of the table in A6`);
        if (!m.event && from !== (goal.state_of ?? goal.state)) fault(`${r.id} → ${m.to}`, 'the state changes without an event of the table in A6');
        if (m.event) found.add(line);
      }
    }
    for (const l of table) if (!found.has(l)) fault(`release.${part}`, `no move for the row “${l}” of the table in A6`);
  }
}
function checkKinds(kinds, rows) {
  const ids = new Set(rows.map((r) => r.id));
  const parts = new Set(rows.map((r) => `${r.screen}.${r.part}`));
  for (const p of parts) if (!kinds[p]) fault('kinds.json', `${p} is missing`);
  for (const [p, list] of Object.entries(kinds)) {
    if (!parts.has(p)) fault('kinds.json', `${p} has no state in states.json`);
    for (const k of KINDS) {
      const v = list[k];
      if (Array.isArray(v) && v.length) { for (const id of v) if (!ids.has(id)) fault('kinds.json', `${p}, ${k}: there is no state ${id}`); }
      else if (!/^none: \S/.test(v ?? '')) fault('kinds.json', `${p}, ${k}: name the states, or write "none: <reason>"`);
    }
    for (const k of Object.keys(list)) if (!KINDS.includes(k)) fault('kinds.json', `${p}: ${k} is not one of the ${KINDS.length} kinds`);
  }
}

// ---- values without a name in the source of the pages
// every colour CSS knows by a word
const COLOUR_WORDS = 'aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgr[ae]y|darkgreen|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategr[ae]y|darkturquoise|darkviolet|deeppink|deepskyblue|dimgr[ae]y|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gr[ae]y|green|greenyellow|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgr[ae]y|lightgreen|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategr[ae]y|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategr[ae]y|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen|accentcolor|accentcolortext|activetext|buttonborder|buttonface|buttontext|canvastext|field|fieldtext|graytext|highlight|highlighttext|linktext|mark|marktext|selecteditem|selecteditemtext|visitedtext';
// words that stand for a size, and the properties they do it in
const SIZE_WORDS = [[/^font(?:-size)?$/i, /\b(?:(?:xx?-)?(?:small|large)|xxx-large|medium|larger|smaller)\b|\d*\.?\d+%/i], [/^font(?:-weight)?$/i, /\b(?:bold|bolder|lighter)\b/i], [/^(?:border|outline|column-rule)/i, /\b(?:thin|medium|thick)\b/i]];
const DECLARATION = /(?<![\w-])(-{0,2}[a-z][a-z-]*)\s*:\s*([^;{}"`]+)/gi;
function rawValue(prop, value) {
  const second = /var\(\s*--[\w-]+\s*,[^)]*\)?/.exec(value);
  if (second) return second[0];
  const times = /[*/]\s*(?!-?1\s*[)*/+-])-?\d*\.?\d+/.exec(/calc\(/.test(value) ? value : '');
  if (times) return `calc(… ${times[0]})`;
  const rest = value.replace(/var\([^()]*\)/g, ' ').replace(/\$\{[^}]*\}/g, ' ');
  const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/i.exec(rest) ?? (/^(?:grid|animation|transition|font-family|will-change|--?webkit)/i.test(prop) ? null : new RegExp(`(?<![\\w-])(?:${COLOUR_WORDS})(?![\\w-])`, 'i').exec(rest));
  if (colour) return colour[0];
  const size = /(?<![\w.-])-?\d*\.?\d+(?:px|r?em|r?lh|pt|pc|ch|ex|[sld]?v(?:[hwib]|min|max)|cq(?:[whib]|min|max)|cm|mm|q|in|ms|s)\b/i.exec(rest);
  if (size && !/^-?0(?:px|m?s)?$/.test(size[0])) return size[0];
  for (const [where, word] of SIZE_WORDS) if (where.test(prop) && word.test(rest)) return word.exec(rest)[0];
  if (/^(?:font-weight|line-height|z-index)$/i.test(prop)) return /(?<![\w.-])\d*\.?\d+\b/.exec(rest)?.[0] ?? null;
  return null;
}
function checkSource(name, names) {
  const plain = strip(read(name));
  const lineOf = (index) => plain.slice(0, index).split('\n').length;
  const report = new Map();
  const say = (index, value) => report.set(`${lineOf(index)} ${value}`, [`design/detail/${name}:${lineOf(index)}`, `${value} is a colour, size or time that is not in tokens.css: give it a name there`]);
  const css = name.endsWith('.css');
  // what stands between the braces of a rule; a font face only names its file and its weights
  const blocks = [...plain.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter((m) => !/@font-face/.test(m[1])).map((m) => [m.index + m[1].length + 1, m[2]]);
  // in a script an object such as { left: '3 s' } is data; there only text that is CSS counts: a style="" or a <style>
  const areas = css ? blocks : [...plain.matchAll(/style\s*=\s*(["'])(.*?)\1|<style[^>]*>([\s\S]*?)<\/style>|cssText\s*=\s*(['"`])(.*?)\4/g)].map((m) => [m.index, m[2] ?? m[3] ?? m[5] ?? '', m[0]]);
  for (const [start, area, whole] of areas) for (const m of area.matchAll(DECLARATION)) {
    const value = rawValue(m[1], m[2]);
    if (value) say(start + (whole ? whole.indexOf(area) : 0) + m.index, value);
  }
  if (!css) {
    for (const m of plain.matchAll(/(?<=[:=]\s*["'`]?|["'`(])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?|oklch)\(\s*\d[^)]*\)/gi)) say(m.index, m[0]);
    for (const m of plain.matchAll(/(?<![\w.-])\d*\.?\d+(?:px|ms|rem|em|vh|vw|pt)\b/g)) if (!/^0/.test(m[0])) say(m.index, m[0]);
    for (const m of plain.matchAll(/\b(?:duration|delay)\s*:\s*(\d{2,})|setTimeout\([^;]*?,\s*(\d{2,})\)/g)) say(m.index, `${m[1] ?? m[2]} ms`);
    for (const m of plain.matchAll(/<svg\b[^>]*?\s(?:width|height)="(\d+)"|(?<![\w.-])(\d+)\s*\+\s*['"`](?:px|ms|r?em)\b/g)) say(m.index, `the size ${m[1] ?? m[2]}`);
    for (const m of plain.matchAll(/\.animate\([^;]*?,\s*(\d{2,})\s*\)/g)) say(m.index, `${m[1]} ms`);
    for (const m of plain.matchAll(/\bicon\(\s*['"`][\w-]+['"`]\s*,\s*(\d+)/g)) if (!names.has(`--size-${m[1]}`)) say(m.index, `the size ${m[1]} of an icon`);
    for (const m of plain.matchAll(/\b(?:fill|stroke|color|bgcolor)="([^"$]+)"/g)) if (!/^(?:none|currentColor|var\(--[\w-]+\))$/.test(m[1])) say(m.index, m[1]);
    for (const m of plain.matchAll(new RegExp(`\\.style\\.[a-zA-Z]+\\s*=\\s*['"\`](${COLOUR_WORDS})['"\`]`, 'gi'))) say(m.index, m[1]);
  }
  for (const m of plain.matchAll(/var\((--[\w-]+)/g)) if (!names.has(m[1])) report.set(`${m.index}`, [`design/detail/${name}:${lineOf(m.index)}`, `${m[1]} is not in tokens.css`]);
  for (const [where, rule] of report.values()) fault(where, rule);
}

// ---- the browser
async function browser() {
  const require = createRequire(import.meta.url);
  for (const from of ['playwright', 'playwright-core']) {
    try { return await require(from).chromium.launch({ args: ['--allow-file-access-from-files'] }); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  }
  throw new Error('Playwright was not found. Install it for the project, or name its folder: NODE_PATH=$(npm root -g) node design/detail/check.mjs');
}
/** The ground point of every character sheet, measured on its first and last frame, against the rule of rules.mjs. */
async function ground(chromium, names) {
  const dir = file('../../ui/src/home/assets/characters');
  const page = await chromium.newPage();
  try {
    const points = {};
    for (const art of fs.readdirSync(dir).filter((f) => f.endsWith('_art.webp')).sort((a, b) => a.localeCompare(b))) {
      const [role, state] = art.split('_');
      points[role] ??= {};
      points[role][state] = await page.evaluate(feet, `data:image/webp;base64,${fs.readFileSync(path.join(dir, art)).toString('base64')}`);
    }
    // --foot-sit is a `translate` in shares of the 320 px frame
    const [x = 0, y = 0] = (names.get('--foot-sit') ?? '').split(/\s+/).map((v) => (Number.parseFloat(v) * 320) / 100 || 0);
    // the shift counts only if the pages apply it to the sitting sheets
    const applied = fs.readFileSync(file('cast.css'), 'utf8').split('}').some((rule) => ['is-rest', 'is-stuck', 'translate: var(--foot-sit)'].every((part) => rule.includes(part)));
    const unused = applied ? [] : ['cast.css does not move the sitting sheets by --foot-sit'];
    return [...unused, ...groundFaults(points, { x, y })];
  } finally { await page.close(); }
}

/** The screens on which one click leads to a moment that no list names: they are clicked through, `walks` times. */
const WALKED = { call: ['call.caller.asking', 'call.row.eight', 'call.take_all.two', 'call.take_all.sent'], corner: ['corner.window.shown', 'corner.tab.three', 'corner.tab.nine'] };
/** Numbers from 0 to 1 that look random and are the same in every run. */
function dice(seed) {
  let at = seed;
  return () => { at = (at * 48271) % 2147483647; return at / 2147483647; };
}
/** Whether a click lost a question: as many are on the page after it as before, but for news that was read and what was sent. */
export function lost(before, after, pressed) {
  if (before.listed || after.listed) return null;
  const all = (v) => (v.front ? 1 : 0) + v.row + v.lines + v.later;
  const read = before.news && /^opt-/.test(pressed.el) ? 1 : 0;
  const sent = /\.sent/.test(before.state) ? before.lines : 0; // its 10 s can end while it is looked at
  const gone = all(before) - all(after) - read;
  return gone === 0 || (sent > 0 && gone === sent) ? null : `${all(before)} were on the page and ${all(after)} are after “${pressed.words}”`;
}
/** Clicks at random through a call: nobody is lost, every control does something, and the page keeps the rules of a state. */
export async function wander(page, screen, view, steps = 45) {
  await page.setViewportSize({ width: view.width, height: view.height });
  await page.evaluate(() => { window.KB.set({ theme: 'light', width: null, zoom: null, touch: false }); Object.assign(window.KB.state, { rate: 60, reduced: true }); });
  for (const [i, start] of WALKED[screen].entries()) {
    const roll = dice(503 + i);
    await page.evaluate((id) => window.KB.show(id), start);
    let now = await page.evaluate(onCall, {});
    const way = [];
    for (let n = 0; n < steps && now.controls.length; n += 1) {
      // mostly the time of a cheer passes, sometimes a click comes before it is over; the 10 s of a line pass seldom
      const passes = roll() < ({ answered: 0.7, locked: 0.7, sent: 0.15, sent_two: 0.15, sent_many: 0.15 }[now.state.split('.').pop()] ?? 0);
      const at = Math.floor(roll() * now.controls.length);
      const pressed = passes ? { words: 'the time passes', el: 'clock' } : now.controls[at];
      way.push(pressed.words);
      const next = await page.evaluate(onCall, passes ? { clock: true } : { press: at });
      const where = `${start} (${view.width}×${view.height}), after ${way.slice(-3).map((w) => `“${w}”`).join(', ')}`;
      const found = [lost(now, next, pressed), ...next.controls.filter((c) => !c.leads).map((c) => `“${c.words}” does nothing in ${next.state}`)].filter(Boolean);
      const { faults: seen } = await page.evaluate(audit, { width: view.width, words: [], touch: false, typed: true });
      for (const f of [...found, ...seen]) fault(where, f);
      if (found.length || seen.length) break;
      now = next;
    }
  }
  await page.evaluate(() => Object.assign(window.KB.state, { rate: 1, reduced: false }));
}

/** Runs `job` when fewer than one job for each processor is at work: every page of the browser is a job. */
const waiting = [];
let free = Math.max(2, os.availableParallelism());
async function turn(job) {
  if (free > 0) free -= 1; else await new Promise((go) => { waiting.push(go); });
  try { return await job(); } finally { const next = waiting.shift(); if (next) next(); else free += 1; }
}
/** Opens one screen and looks at each of its states in every width and both looks; each view and each kind of play has a page of its own. */
async function drive(chromium, screen, rows, shots) {
  const views = viewsOf(screen);
  const main = views.find((v) => v.main);
  const size = { width: main.width, height: main.height };
  const mine = rows.filter((r) => r.screen === screen);
  const parts = {}, off = {}, seen = new Map();
  const address = `${pathToFileURL(file(`${screen}.html`))}?bar=0&still=1`;
  /** A page of this screen for one job. The job names what it looks at, for an error of the page. */
  const open = (job) => turn(async () => {
    const context = await chromium.newContext({ viewport: size });
    try {
      const page = await context.newPage();
      let current = `${screen}.html`;
      page.on('pageerror', (e) => fault(current, `the page has an error: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && fault(current, `the page has an error: ${m.text()}`));
      page.on('request', (r) => /^(?:https?|wss?):/.test(r.url()) && fault(current, `the page asks the network for ${r.url()}`));
      // the browser reads the list this run reads, also when states.js is old
      await page.route('**/states.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.STATES = ${JSON.stringify(rows)};` }));
      await page.goto(address);
      await page.evaluate(() => document.fonts.ready);
      return await job(page, (what) => { current = what; });
    } finally { await context.close(); }
  });
  const look = (v) => open(async (page, name) => {
    await page.setViewportSize({ width: v.width, height: v.height });
    await page.evaluate((o) => window.KB.set(o), { theme: v.theme, width: null, zoom: v.zoom, touch: HOME.includes(screen) && v.shot === 'small.png' });
    for (const r of mine) {
      name(r.id);
      const at = `${r.id} (${called(v)})`;
      const drawn = await page.evaluate((id) => { try { window.KB.show(id); return null; } catch (e) { return e.message; } }, r.id);
      if (drawn !== null) { if (v.main) fault(r.id, `has no picture: ${screen}.html cannot draw it (${drawn})`); continue; }
      const result = await page.evaluate(audit, { width: v.width, words: r.words.split(' | ').filter(Boolean), touch: v.touch, typed: !BEFORE_A0C.includes(screen) });
      if (v.main) {
        parts[r.id] = result.parts;
        if (HOME.includes(screen)) for (const f of result.fields) if (!knownField(f, sample())) fault(r.id, `a part names “${f}”, which is not in home-snapshot.json`);
        off[r.id] = result.goOff;
        const goals = new Set(r.moves.map((m) => m.to));
        for (const to of result.goals) if (!goals.has(to)) fault(r.id, `a click leads to ${to}, which is not in states.json`);
        if (seen.has(result.picture) && seen.get(result.picture).part === r.part) fault(r.id, `looks the same as ${seen.get(result.picture).id}`);
        else seen.set(result.picture, r);
      }
      for (const f of result.faults.slice(0, 6)) fault(at, f);
      if (v.shot) await page.screenshot({ path: path.join(shots, `${r.id}.${v.shot}`), fullPage: true, animations: 'disabled' });
    }
    if (v.main && !HOME.includes(screen)) {
      await page.goto(`${address}&before=1`);
      await page.screenshot({ path: path.join(shots, `before-${screen}.png`), fullPage: true });
      const result = await page.evaluate(audit, { width: v.width, words: [], touch: false });
      for (const f of result.faults) fault(`${screen}.html, before`, f);
    }
  });
  // every move is played fast, to its end and once with an interruption: what is left is the state it leads to, whole
  const PARTS = mine.length > 40 ? 4 : 1;
  const moves = (part) => open(async (page, name) => {
    name(`${screen}.html, moves`);
    for (const f of await page.evaluate(play, { part, of: PARTS })) fault(f, 'after the move the page is not the state it leads to');
  });
  const keyboard = () => open(async (page, name) => {
    name(`${screen}.html, focus`);
    for (const f of await page.evaluate(focused)) fault(f, 'nothing on the page has the focus: the keyboard starts again at the top');
    if (HOME.includes(screen)) for (const f of await page.evaluate(twice)) fault(f, 'fades in although it stands there already');
  });
  const walks = WALKED[screen] ? views.filter((x) => x.main || x.height > x.width) : [];
  const walk = (v) => open(async (page, name) => { name(`${screen}.html, clicked through`); await wander(page, screen, v); });
  // the values are read where the part is whole: a state that waits or failed comes last
  const whole = HOME.includes(screen) ? [...mine].sort((a, b) => Number(/loading|failed/.test(a.state)) - Number(/loading|failed/.test(b.state))) : mine;
  const read = () => open(async (page) => {
    const drawnToo = await page.evaluate(() => window.KB.ids());
    for (const id of drawnToo) if (!mine.some((r) => r.id === id)) fault(id, `${screen}.html draws it, but it is not in states.json`);
    return page.evaluate(measure, { rows: whole.filter((r) => drawnToo.includes(r.id)).map((r) => ({ id: r.id, part: r.part })) });
  });
  const [values] = await Promise.all([read(), keyboard(), ...Array.from({ length: PARTS }, (_, i) => moves(i)), ...views.map(look), ...walks.map(walk)]);
  return { parts, off, values };
}
/** Every element that a move changes is drawn in the state it is changed in. */
function checkParts(rows, parts, off) {
  for (const r of rows) {
    // the button Go that turns on does so in a move that says how
    for (const m of r.moves ?? []) if (off[r.id] && off[m.to] === false && parts[m.to]?.includes('go') && !(m.changes ?? []).some((c) => ['go', 'gobar', 'page'].includes(c.part))) fault(`${r.id} → ${m.to}`, 'Go turns on, but no change of the move names it (go)');
    for (const m of r.moves ?? []) for (const c of m.changes ?? []) {
      const id = c.on === 'from' ? r.id : m.to;
      if (parts[id] && !parts[id].includes(c.part)) fault(`${r.id} → ${m.to}`, `the move changes “${c.part}”, but ${id} does not draw it`);
    }
    for (const c of r.runs ?? []) if (parts[r.id] && !parts[r.id].includes(c.part)) fault(r.id, `“${c.part}” goes on moving, but the state does not draw it`);
    if (parts[r.id]?.includes('spin') && !(r.runs ?? []).some((c) => c.part === 'spin')) fault(r.id, 'a ring is drawn that turns, but “runs” does not say so');
  }
}

// ---- the tables of <screen>.md
const cell = (v) => String(v || '–').replace(/[\\|]/g, '\\$&').replace(/\n/g, ' ').replace(/</g, '&lt;');
const table = (head, lines) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...lines.map((l) => `| ${l.map(cell).join(' | ')} |`)].join('\n');
function made(screen, rows, kinds, values) {
  const mine = rows.filter((r) => r.screen === screen);
  return [...new Set(mine.map((r) => r.part))].map((part) => {
    const states = mine.filter((r) => r.part === part);
    return [
      `## Part: ${screen}.${part}`,
      '### States', table(['State', 'Enters by', 'Leaves by', 'Data', 'Keyboard'], states.map((r) => [`\`${r.state}\``, r.enters_by, r.leaves_by.join('; '), r.data, r.keyboard])),
      '### The seventeen kinds', table(['Kind', 'State, or why there is none'], KINDS.map((k) => { const v = kinds[`${screen}.${part}`]?.[k]; return [k, Array.isArray(v) ? v.map((id) => `\`${id}\``).join(', ') : v]; })),
      '### Values', table(['Element', 'Size', 'Padding', 'Gap', 'Radius', 'Colours', 'Type size, weight, line height', 'Layer', 'Cursor', 'Click area on touch', 'Tab', 'Screen reader says', 'Data field', 'Changes'], values.filter((v) => v.part === part).map((v) => v.cells)),
    ].join('\n\n');
  }).join('\n\n');
}
const START = '<!-- made by check.mjs --write: do not edit below -->';
const states = (rows) => `// Made from states.json by check.mjs --write, so the pages open without a server.\nwindow.STATES = ${JSON.stringify(rows)};\n`;
const list = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`;

async function main() {
  const began = Date.now();
  if (only && !SCREENS[only]) throw new Error(`There is no screen ${only}. The screens: ${Object.keys(SCREENS).join(', ')}`);
  const rows = JSON.parse(read('states.json'));
  const kinds = JSON.parse(read('kinds.json'));
  const { light, dark } = tokens();
  if (flag('--write')) {
    for (const r of rows) r.motion = motionOf(r);
    fs.writeFileSync(file('states.json'), list(rows));
    fs.writeFileSync(file('states.js'), states(rows));
  }
  checkRows(rows, light);
  checkTables(rows);
  checkKinds(kinds, rows);
  for (const name of dark.keys()) if (!light.has(name)) fault('design/detail/tokens.css', `${name} is there for the dark look only`);
  if (!fs.existsSync(file('states.js')) || read('states.js') !== states(rows)) fault('design/detail/states.js', 'is not made from this states.json: run check.mjs --write');
  // states.js is made from states.json and snapshot.js is the board's data (a test keeps it equal to the sample): neither styles anything
  const sources = fs.readdirSync(HERE).filter((f) => /\.(?:html|css|js)$/.test(f) && !['tokens.css', 'states.js', 'snapshot.js'].includes(f));
  for (const f of sources) checkSource(f, light);
  const screens = Object.keys(SCREENS).filter((s) => !only || s === only);
  const shots = file('shots');
  if (!flag('--lists')) {
    const chromium = await browser();
    try {
      fs.mkdirSync(shots, { recursive: true });
      for (const f of fs.readdirSync(shots)) if (screens.some((s) => f.startsWith(`${s}.`) || f === `before-${s}.png`)) fs.rmSync(path.join(shots, f));
      const results = await Promise.all(screens.map((s) => drive(chromium, s, rows, shots)));
      if (screens.includes('cast')) for (const f of await ground(chromium, light)) fault('design/detail/tokens.css', f);
      checkParts(rows, Object.assign({}, ...results.map((r) => r.parts)), Object.assign({}, ...results.map((r) => r.off)));
      screens.forEach((s, i) => {
        const text = made(s, rows, kinds, results[i].values);
        const doc = fs.existsSync(file(`${s}.md`)) ? read(`${s}.md`) : `# ${s}\n\n${START}\n`;
        const whole = `${doc.split(START)[0]}${START}\n\n${text}\n`;
        if (flag('--write')) fs.writeFileSync(file(`${s}.md`), whole);
        else if (doc !== whole) fault(`design/detail/${s}.md`, 'its tables are not those of the page: run check.mjs --write');
      });
      for (const r of rows.filter((x) => screens.includes(x.screen))) for (const end of viewsOf(r.screen).map((v) => v.shot).filter(Boolean)) if (!fs.existsSync(path.join(shots, `${r.id}.${end}`))) fault(r.id, `has no picture shots/${r.id}.${end}`);
    } finally { await chromium.close(); }
  }
  const pictures = flag('--lists') ? 0 : fs.readdirSync(shots).filter((f) => f.endsWith('.png')).length;
  const unique = [...new Set(faults)];
  for (const f of unique) console.error(`FAULT ${f}`);
  const moves = rows.reduce((n, r) => n + (r.moves?.length ?? 0), 0);
  console.log(`${unique.length ? `${unique.length} faults` : 'All good'}: ${rows.length} states, ${moves} moves, ${screens.length} pages (${screens.join(', ')}), ${Math.round((Date.now() - began) / 1000)} s.`);
  if (!unique.length) {
    console.log('Checked: the lists and their moves, the two tables of A6, the seventeen kinds of each part, that every colour, size and time has a name in tokens.css,');
    if (flag('--lists')) console.log('and nothing in a browser (--lists).');
    else console.log(`and in the browser at ${WIDTHS.join(', ')} px, light and dark (Home: ${viewsOf('home').map(called).join(', ')}): the words, text inside its box, contrast, click areas of 44 px, every move to its end and interrupted, the focus after each click and key, the tables in <screen>.md.\nPictures: ${pictures} in ${shots}: <state>.png (1280 px, light), <state>.390.png, <state>.dark.png, before-<screen>.png. Home: <state>.png (2560 × 1080), <state>.small.png (1280 × 800)`);
  }
  process.exitCode = unique.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exitCode = 2; });
