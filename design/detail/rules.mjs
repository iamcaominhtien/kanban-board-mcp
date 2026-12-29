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

/**
 * What a state runs once and that blinks: it fades in what the move that led here has just brought, or it fades out what
 * the move it goes on with shows whole again. A move to the page of another screen is not looked at: that page draws anew.
 */
export function again(row) {
  const fades = (row.runs ?? []).filter((c) => !c.repeat && c.property === 'opacity');
  const whole = (run) => (row.moves ?? []).filter((m) => m.to === run.then && m.to.startsWith(`${row.screen}.`)).flatMap((m) => m.changes ?? []).some((c) => c.on === 'from' && c.part === run.part && c.property === 'opacity' && Number(c.from) > Number(run.to));
  return [
    ...fades.filter((c) => Number(c.from) < Number(c.to)).map((c) => `“${c.part}” fades in once more after it has come`),
    ...fades.filter(whole).map((c) => `“${c.part}” has faded out and is there again when ${c.then} comes`),
  ];
}

/** What comes waits for what goes already: the moves whose new part waits as long once more, so that nothing is seen meanwhile. */
export function late(row) {
  return (row.moves ?? []).flatMap((m) => {
    const goes = (m.changes ?? []).filter((c) => c.on === 'from').map((c) => c.ms + c.delay);
    const comes = (m.changes ?? []).filter((c) => c.on === 'to').map((c) => c.delay);
    return goes.length && comes.length && Math.min(...comes) >= Math.max(...goes) ? [`${m.start} → ${m.to}: nothing moves for ${Math.min(...comes)} ms after the old part has gone`] : [];
  });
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

/**
 * Why something a state keeps running flashes more than three times a second, one sentence for each. It reads the `runs`
 * of the list only: a CSS animation of a page, such as the sheets of the characters, is not seen here.
 */
export function flashes(row) {
  return (row.runs ?? [])
    .filter((c) => c.repeat && SEEN.has(c.property) && c.ms < SLOWEST_FLASH)
    .map((c) => `“${c.part}” repeats its ${c.property} every ${c.ms} ms: more than three times a second`);
}

/** The parts that come onto the screen when a call arrives: the character on Home, the window over other apps. */
const ARRIVES = new Set(['caller', 'win']);
/** The states with no call on the screen: only a move from one of them starts a call. */
const NOBODY = /\.(?:quiet|all_done|gone|away|silent|held_typing|held_drag)$/;
/** The screens on which calls arrive. */
const CALLING = ['call', 'corner'];

/** The faults of sound of one move of `row`, as sentences. */
function moveSound(row, move) {
  const comes = (move.changes ?? []).some((c) => ARRIVES.has(c.part) && c.on === 'to' && c.property === 'translateX');
  const starts = NOBODY.test(row.id);
  if (!move.sound) return comes && starts && !/no sound/i.test(move.meanwhile ?? '') ? ['a call arrives and has no sound'] : [];
  const found = comes ? [] : ['has a sound, but no call comes in on this move'];
  return starts ? found : [...found, 'sounds again: a call is already on the screen'];
}

/**
 * The faults of sound, as [row id or screen, sentence]: a call sounds once, on the move that brings it onto a screen with
 * no call, unless the move says “No sound”. No other move and nothing that keeps running has a sound.
 */
export function soundFaults(rows) {
  const moves = rows.flatMap((r) => (r.moves ?? []).flatMap((m) => moveSound(r, m).map((f) => [r.id, `${m.start} → ${m.to}: ${f}`])));
  const runs = rows.flatMap((r) => (r.runs ?? []).filter((c) => c.sound).map(() => [r.id, 'something that keeps running has a sound']));
  const mute = CALLING.filter((screen) => {
    const mine = rows.filter((r) => r.screen === screen);
    return mine.length > 0 && !mine.some((r) => (r.moves ?? []).some((m) => m.sound));
  });
  return [...moves, ...runs, ...mute.map((screen) => [screen, 'no move of this screen has a sound'])];
}

/** How far the ground point of a character may move when it changes state, in px of a 320 px frame. */
const GROUND = 4;
/** The states every role has a sheet for. */
const SHEETS = ['work', 'ask', 'done', 'rest', 'stuck'];

/** The faults of the sheets of one role: see groundFaults. */
function roleGround(role, states, sit) {
  const missing = SHEETS.filter((state) => !states[state]).map((state) => `${role}_${state}: there is no sheet`);
  const shifted = Object.entries(states).map(([state, { first, last }]) => {
    const shift = state === 'rest' || state === 'stuck' ? sit : { x: 0, y: 0 };
    const at = (p) => ({ x: p.x + shift.x, y: p.y + shift.y });
    return { state, first: at(first), last: at(last) };
  });
  const found = (p) => Number.isFinite(p.x) && Number.isFinite(p.y);
  const empty = shifted.filter((s) => !found(s.first) || !found(s.last)).map((s) => `${role}_${s.state}: a frame is empty, so it has no ground point`);
  // a change of state goes from the last frame of one sheet to the first of another
  const far = shifted.flatMap((from) => shifted.filter((to) => to !== from).flatMap((to) => {
    const dx = to.first.x - from.last.x;
    const dy = to.first.y - from.last.y;
    return Math.max(Math.abs(dx), Math.abs(dy)) > GROUND ? [`${role}_${to.state}: the ground point is ${dx} px across and ${dy} px down from that of ${role}_${from.state}, more than ${GROUND} px`] : [];
  }));
  return [...missing, ...empty, ...far];
}

/**
 * The sheets whose ground point is more than 4 px from that of another state of the same role, and the sheets that are
 * missing or empty. `points` is {role: {state: {first: {x, y}, last: {x, y}}}}, measured on the first and the last frame;
 * `sit` is how far the page shifts the sitting sheets (rest and stuck).
 */
export function groundFaults(points, sit) {
  return Object.entries(points).flatMap(([role, states]) => roleGround(role, states, sit));
}
