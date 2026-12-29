/** What the goal page says for how a release stands (design/detail/goal.html). */
import type { Release, ReleaseGoal } from '../../types/aiReleases';

export type FieldKey = keyof ReleaseGoal;
export type FieldValue = string | string[];

/** The name the server has for each field, and the words above it. */
export const FIELDS: Record<FieldKey, { name: string; label: string }> = {
  goal: { name: 'goal', label: 'The goal' },
  forWhom: { name: 'for_whom', label: 'For whom' },
  example: { name: 'example', label: 'For example' },
  doneWhen: { name: 'done_when', label: 'Done when' },
  notThisTime: { name: 'not_this_time', label: 'Not this time' },
  rejectIf: { name: 'reject_if', label: 'What would make you say no' },
  mustNotBreak: { name: 'must_not_break', label: 'What must not break' },
};

export const NOT_WRITTEN = 'Not written yet';
export const NO_LINE_YET = 'No line yet. Add how you will know it is done.';
export const WRITE_FIRST = 'Write the goal first';
export const WAIT_FOR_PM = 'Wait for the PM, or stop it';
export const COULD_NOT_PLAN = 'Couldn’t start the planning. Nothing was changed.';
export const NO_PM_TEAM = 'This project has no team with a PM. Write the goal by hand, or make a team.';
export const COULD_NOT_STOP = "Couldn't stop it. The team is still planning.";
export const COULD_NOT_SAVE = "Couldn't save. Nothing was changed.";
export const COULD_NOT_DELETE = "Couldn't delete the line.";
export const COULD_NOT_PUT_BACK = "Couldn't put the line back. It is still deleted.";
export const COULD_NOT_ANSWER = "Couldn't save the answer. Nothing was changed.";

/** Why the goal does not change in this state; null while it does. */
export function closedWhy(state: Release['state']): string | null {
  if (state === 'ready' || state === 'handed_over') {
    return 'The goal does not change while the release is ready or handed over.';
  }
  if (state === 'released') return 'The goal of a released release does not change.';
  if (state === 'closed') return 'The goal of a closed release does not change.';
  return null;
}

/** Whether the run that was asked is still on its way, at work or waiting. */
export const isBusy = (release: Release) => release.asking === 'asking' || release.asking === 'waiting';

/** How many points nobody has answered. */
export const openPoints = (release: Release) => release.points.filter((p) => !p.answer).length;

/** Whether anything but the goal sentence is written. */
export const writtenByHand = ({ goal }: Release) =>
  [goal.forWhom, goal.example, goal.doneWhen, goal.notThisTime, goal.rejectIf, goal.mustNotBreak].some(
    (value) => value.length > 0,
  );

export interface Pill {
  text: string;
  tone: 'grey' | 'ok' | 'warn' | 'work';
  busy?: boolean;
}

/** The chip beside the title of a draft. */
export function draftPill(release: Release, planning: boolean): Pill {
  if (planning) return { text: 'Planning', tone: 'work', busy: true };
  if (release.asking === 'asking') return { text: 'PM at work', tone: 'work', busy: true };
  if (release.asking === 'waiting') return { text: 'PM is waiting', tone: 'warn' };
  if (!release.goal.goal) return { text: 'No goal yet', tone: 'grey' };
  const open = openPoints(release);
  if (open === 1) return { text: '1 point is not clear yet', tone: 'warn' };
  if (open > 1) return { text: `${open} points are not clear yet`, tone: 'warn' };
  if (release.said || release.points.length > 0) return { text: 'Clear', tone: 'ok' };
  return { text: 'Not asked yet', tone: 'grey' };
}

function waitsFor(open: number): string {
  if (open === 1) return 'Works when the point is answered.';
  if (open === 2) return 'Works when both points are answered.';
  return `Works when all ${open} points are answered.`;
}

/** Why "Plan it" is off; null when it can be used. */
export function planWhy(release: Release): string | null {
  if (isBusy(release)) return WAIT_FOR_PM;
  if (!release.goal.goal) return WRITE_FIRST;
  const open = openPoints(release);
  return open ? waitsFor(open) : null;
}

/** The heading above the points. */
export function pointsHead(open: number): string {
  if (open === 1) return 'One point I cannot decide for you';
  const count = open === 2 ? 'Two' : String(open);
  return `${count} points I cannot decide for you`;
}

/** The words of the link that takes every suggestion. */
export function takeWords(open: number): string {
  if (open === 1) return 'Take the suggestion';
  return open === 2 ? 'Take both suggestions' : `Take all ${open} suggestions`;
}

/** A field as one text, one line per entry. */
export const asText = (value: FieldValue) => (Array.isArray(value) ? value.join('\n') : value);

/** What an editor holds, as the field takes it. */
export const fromText = (field: FieldKey, text: string, was: FieldValue): FieldValue =>
  Array.isArray(was) && field !== 'goal'
    ? text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : text.trim();
