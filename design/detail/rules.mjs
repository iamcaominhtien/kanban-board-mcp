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
