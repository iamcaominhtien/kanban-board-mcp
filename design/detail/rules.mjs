//! The checks of Home alone that need no browser: what a move may fade, and which data a part may name.

/** Parts that fill the window: a fade of one of them blinks the whole screen. */
const WHOLE = new Set(['desk', 'painting']);
/** A move that only answers the pointer or the keyboard; leaving the board lets waiting news in, so it is not one. */
const POINTING = /pointer is over|pointer comes|pointer leaves(?! the board)|Tab reaches|Tab moves on/i;

/** Why a row of Home breaks a rule of motion, one sentence for each change that does. */
export function blinks(row) {
  return (row.moves ?? []).flatMap((m) => (m.changes ?? [])
    .filter((c) => c.property === 'opacity' && (WHOLE.has(c.part) || POINTING.test(m.start)))
    .map((c) => `${m.start} → ${m.to}: “${c.part}” fades; ${WHOLE.has(c.part) ? 'the screen itself never fades' : 'the pointer and the keyboard change colours and rings only'}`));
}

/** What a page calls by another name than the data does. */
const ALIAS = { ticket: 'columns[].tickets[]', questions: 'questions[]', pulls: 'pulls[]', reviews: 'reviews[]' };
/** Names the data of Home does not hold: they come from the computer (Electron), not from the server. */
const OUTSIDE = /^(?:C5:|apps\b|screens\b)/;

/** Whether `field`, as a `data-f` of a page writes it (`columns[].total`), is a path of the sample data. */
export function knownField(field, data) {
  if (OUTSIDE.test(field)) return true;
  const [first, ...rest] = field.split('.');
  const path = [...(ALIAS[first] ?? first).split('.'), ...rest].filter((step, i, all) => !(step === 'length' && i === all.length - 1));
  let at = [data];
  for (const step of path) {
    const list = step.endsWith('[]');
    const key = list ? step.slice(0, -2) : step;
    at = at.flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v) => v !== null && typeof v === 'object' && key in v).map((v) => v[key]);
    if (!at.length) return false;
  }
  return true;
}

/** What the eye sees as a flash when it repeats. */
const SEEN = new Set(['opacity', 'background', 'border', 'color', 'outline', 'shadow']);
/** The shortest repeat that stays at three flashes a second or under, in ms. */
const SLOWEST_FLASH = 1000 / 3;

/** Why something a state keeps running flashes more than three times a second, one sentence for each. */
export function flashes(row) {
  return (row.runs ?? [])
    .filter((c) => c.repeat && SEEN.has(c.property) && c.ms < SLOWEST_FLASH)
    .map((c) => `“${c.part}” repeats its ${c.property} every ${c.ms} ms: more than three times a second`);
}

/** The parts that come onto the screen when a call arrives: the character on Home, the window over other apps. */
const ARRIVES = new Set(['caller', 'win']);

/**
 * The faults of sound, as [row id, sentence]: a call sounds once, on the move that brings it in. No other move and
 * nothing that keeps running has a sound.
 */
export function soundFaults(rows) {
  const loud = new Set(rows.flatMap((r) => (r.moves ?? []).filter((m) => m.sound).map((m) => m.to)));
  return rows.flatMap((r) => {
    const moves = (r.moves ?? []).filter((m) => m.sound).flatMap((m) => {
      const comes = (m.changes ?? []).some((c) => ARRIVES.has(c.part) && c.on === 'to' && c.property === 'translateX');
      const found = comes ? [] : [[r.id, `${m.start} → ${m.to}: has a sound, but no call comes in on this move`]];
      return loud.has(r.id) ? [...found, [r.id, `${m.start} → ${m.to}: sounds again, a sound already led here`]] : found;
    });
    return [...moves, ...(r.runs ?? []).filter((c) => c.sound).map(() => [r.id, 'something that keeps running has a sound'])];
  });
}

/** How far the ground point of a character may move when it changes state, in px of a 320 px frame. */
const GROUND = 4;

/**
 * The sheets whose ground point is more than 4 px from that of the same role at work. `points` is
 * {role: {state: {x, y}}}, measured on the first frame; `sit` is how far the page shifts the sitting sheets.
 */
export function groundFaults(points, sit) {
  return Object.entries(points).flatMap(([role, states]) => Object.entries(states).flatMap(([state, p]) => {
    const shift = state === 'rest' || state === 'stuck' ? sit : { x: 0, y: 0 };
    const dx = p.x + shift.x - states.work.x;
    const dy = p.y + shift.y - states.work.y;
    return Math.max(Math.abs(dx), Math.abs(dy)) > GROUND ? [`${role}_${state}: the ground point is ${dx} px across and ${dy} px down from that of ${role}_work, more than ${GROUND} px`] : [];
  }));
}
