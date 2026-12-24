/** The words of the question before an undo (or redo) replaces what was changed since. */
import type { CanvasDoc } from '../../../api/canvases';
import type { Item, ListName } from '../edit/history';
import type { Ask } from '../useCanvasEditor';

const KIND: Record<ListName | 'frame' | 'shared' | 'library', string> = {
  pages: 'page',
  boards: 'frame',
  frame: 'frame',
  notes: 'note',
  arrows: 'arrow',
  labels: 'label',
  shared: 'shared style',
  library: 'shared styles',
};

function nameOf(ask: Ask, doc: CanvasDoc): string {
  const { list, id } = ask.changed[0];
  if (list === 'library') return 'the shared styles';
  if (list === 'shared') {
    const words = id.replace(/^--(colou?r-)?/, '').replace(/-/g, ' ');
    return `the shared style “${words[0].toUpperCase()}${words.slice(1)}”`;
  }
  const where = list === 'frame' ? 'boards' : list;
  const now = (doc[where] as unknown as Item[]).find((i) => i.id === id);
  const then = ask.step.kind === 'plane' ? ask.step.changes.find((c) => c.id === id && c.list === where) : undefined;
  const item = now ?? then?.after ?? then?.before;
  const text = String(item?.name ?? item?.text ?? item?.label ?? '').split('\n')[0];
  if (!text) return `the ${KIND[list]}`;
  return `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;
}

/**
 * @param ask - The step that waits and what it would replace.
 * @param doc - The plane now.
 * @param by - Who made the change, or `''` when that is not known.
 * @param me - This person's name.
 */
export function askWords(ask: Ask, doc: CanvasDoc, by: string, me: string) {
  const name = nameOf(ask, doc);
  const { list, takes } = ask.changed[0];
  const kind = KIND[list];
  const who = by === me ? null : by === 'agent' ? 'AI' : by;
  const back = ask.dir === 'undo' ? 'before' : 'after';
  const other = ask.dir === 'undo' ? 'Redo' : 'Undo';
  const were = list === 'library' ? 'were' : 'was';
  const title = who ? `${who} changed ${name} after your step` : `${name} ${were} changed after your step`;
  let body = `If you ${ask.dir} anyway, the ${kind} goes back to how it was ${back} your step${list === 'shared' ? ' in every frame' : ''}, and their change to it is replaced. ${other} puts their change back.`;
  if (list === 'library') {
    body = `If you ${ask.dir} anyway, your step is taken back over their change. ${other} puts their change back.`;
  } else if (ask.changed.every((c) => c.stays)) {
    body = `If you ${ask.dir} anyway, only what your step changed goes back. Their change stays.`;
  } else if (takes) {
    body = `If you ${ask.dir} anyway, the ${kind} is taken away, with their change. ${other} puts it back.`;
  }
  return {
    title: title[0].toUpperCase() + title.slice(1),
    body,
    anyway: ask.dir === 'undo' ? 'Undo anyway' : 'Redo anyway',
  };
}
