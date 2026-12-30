/** What the page "What AI may do without you" says and sends (design/detail/rules.md). No React here. */
import type { AloneSettings, MayDecide } from '../../../types/aiAlone';

export type Column = keyof MayDecide;

export const FAILED = "Couldn't save. Nothing was changed.";
/** The longest sentence the board stores. */
export const LONGEST = 300;

/** The heading and the second line of the two lists a person writes. */
export const COLUMNS: Record<Column, { title: string; sub: string }> = {
  decides: { title: 'Decides, and tells you', sub: 'Cheap to change later.' },
  defaults: { title: 'Takes a default, and marks it', sub: 'You would notice, but it can be undone.' },
};

/** What the board does itself (`stops`) and what it can only ask of the AI. */
export const alwaysWaits = (base: string) => [
  { text: `Joining the release into ${base}`, stops: true },
  { text: 'Publishing, sending or posting anything', stops: false },
  { text: 'Deleting data, or changing how it is stored', stops: false },
  { text: 'Spending money', stops: false },
  { text: 'Changing the goal or a criterion after approval', stops: true },
];

/** The words of the guard under the third list. */
export const guardWords = (base: string) =>
  `The board itself stops a push to ${base}, and a change of the goal or a criterion after approval. ` +
  'The rest it can only ask of the AI. A guard against mistakes: a command hidden in a variable is not seen.';

/** The sentence made from the waiting time. */
export const waitSentence = (minutes: number) => {
  if (minutes === 0) return 'It asks and waits for your answer.';
  return `It asks with a suggestion and waits ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
};

/** The sentences of a column that show: with no waiting time the team never goes on by itself. */
export const showing = (column: Column, settings: AloneSettings) => {
  const goesOn = settings.mayDecideDefaults.defaults[0];
  const never = column === 'defaults' && settings.questionWaitMinutes === 0;
  return settings.mayDecide[column].map((text, at) => ({ text, at })).filter((s) => !never || s.text !== goesOn);
};

/** The list with one sentence replaced (`text`), taken out (null), or added at the end (`at` past the end). */
export const changed = (list: string[], at: number, text: string | null) => {
  if (at >= list.length) return text === null ? list : [...list, text];
  return text === null ? list.filter((_, i) => i !== at) : list.map((old, i) => (i === at ? text : old));
};

/** What is stored, to see whether somebody changed it. */
export const fingerprint = (s: AloneSettings) => JSON.stringify([s.mayDecide, s.morningNote, s.questionWaitMinutes]);
