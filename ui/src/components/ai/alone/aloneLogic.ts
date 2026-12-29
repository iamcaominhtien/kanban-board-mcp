/** What the section "When the team works alone" says and sends (design/detail/drive.md). No React here. */
import type { AloneAccount, AloneChange, AloneSettings } from '../../../types/aiAlone';

export const WRONG_FIRST = 'Correct the number first';
export const SAVED = 'Saved. It counts from the next start.';
export const NOT_SAVED = "Couldn't save. Nothing was changed.";
export const NO_READING_YET = 'Until there is a reading, the team goes on.';
export const NO_ACCOUNT = 'No Claude account is signed in. The two limits show once one is.';

/** The login of the computer has no name of its own. */
const OWN_LOGIN = 'local';

/** "Claude account “main”", or the login of this computer. */
export const accountTitle = (a: AloneAccount) =>
  a.key === OWN_LOGIN ? "This computer's own Claude login" : `Claude account “${a.name}”`;

/** A number a person can type. The draft and the saved value are found by `id`. */
export interface Field {
  id: string;
  min: number;
  max: number;
  saved: number;
}

const MOST_KEPT = 90;
const LONGEST_WAIT = 240;

/** What is kept of the 5 hours. */
export const fiveHourField = (a: AloneAccount): Field => ({
  id: `${a.key}:five`,
  min: 0,
  max: MOST_KEPT,
  saved: a.keepFiveHour,
});
/** What is kept of the week. */
export const weekField = (a: AloneAccount): Field => ({
  id: `${a.key}:week`,
  min: 0,
  max: MOST_KEPT,
  saved: a.keepWeek,
});
/** How long the team waits for an answer. */
export const waitField = (s: AloneSettings): Field => ({
  id: 'wait',
  min: 0,
  max: LONGEST_WAIT,
  saved: s.questionWaitMinutes,
});
/** How many tickets are worked on at once. */
export const ticketsField = (s: AloneSettings): Field => ({ id: 'tickets', min: 1, max: 2, saved: s.maxTickets });

/** The accounts whose limits show. */
export const signedIn = (s: AloneSettings) => s.accounts.filter((a) => a.signedIn);

/** What a person typed and did not save, by field. */
export type Drafts = Readonly<Record<string, string>>;

/** What a field shows. */
export const shown = (field: Field, drafts: Drafts) => drafts[field.id] ?? String(field.saved);

/** The number in a field, null when it cannot be stored. */
export function numberIn(field: Field, drafts: Drafts): number | null {
  const typed = shown(field, drafts).trim();
  if (!/^\d{1,4}$/.test(typed)) return null;
  const n = Number(typed);
  return n >= field.min && n <= field.max ? n : null;
}

/** What is wrong with a field: null when nothing is. */
export function wrongWith(field: Field, drafts: Drafts): string | null {
  if (numberIn(field, drafts) !== null) return null;
  return field.max === 2 ? 'Type 1 or 2.' : `Type a number from ${field.min} to ${field.max}.`;
}

/** Every field of the section, from the top. */
export const fieldsOf = (s: AloneSettings): Field[] => [
  ...signedIn(s).flatMap((a) => [fiveHourField(a), weekField(a)]),
  waitField(s),
  ticketsField(s),
];

/** What was typed and differs from what is stored: a value somebody else changed meanwhile is not sent back. */
export function changeOf(s: AloneSettings, drafts: Drafts): AloneChange {
  const typed = (field: Field) => {
    const n = numberIn(field, drafts);
    return n === null || n === field.saved ? undefined : n;
  };
  const accounts = signedIn(s)
    .map((a) => ({ key: a.key, keepFiveHour: typed(fiveHourField(a)), keepWeek: typed(weekField(a)) }))
    .filter((a) => a.keepFiveHour !== undefined || a.keepWeek !== undefined);
  return {
    ...(accounts.length > 0 && { accounts }),
    questionWaitMinutes: typed(waitField(s)),
    maxTickets: typed(ticketsField(s)),
  };
}

/** The four values as they are stored, to see whether somebody changed them. */
export const valuesOf = (s: AloneSettings) =>
  fieldsOf(s)
    .map((f) => `${f.id}=${f.saved}`)
    .join(' ');
