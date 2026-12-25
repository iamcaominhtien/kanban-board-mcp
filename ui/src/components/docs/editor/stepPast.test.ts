import { Schema } from '@tiptap/pm/model';
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { pastBlock, pastePast } from './stepPast';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    sketch: { group: 'block', atom: true },
    text: {},
  },
});
const p = (text = '') => schema.node('paragraph', null, text ? schema.text(text) : undefined);
const sketch = schema.node('sketch');
const lines = (state: EditorState) => state.doc.content.content.map((n) => n.textContent || n.type.name);

/** The page after typing `x` with the sketch at `at` selected. */
function type(blocks: (typeof sketch)[], at: number) {
  const doc = schema.node('doc', null, blocks);
  const state = EditorState.create({ doc, selection: NodeSelection.create(doc, at) });
  return lines(state.apply(pastBlock(state)!.insertText('x')));
}

describe('pastBlock: a letter typed on a selected drawing does not replace it', () => {
  it('goes to the empty line that follows', () => {
    expect(type([p('a'), sketch, p(), p('b')], 3)).toEqual(['a', 'sketch', 'x', 'b']);
  });

  it('makes a line before other text, before another drawing and at the end of the page', () => {
    expect(type([sketch, p('b')], 0)).toEqual(['sketch', 'x', 'b']);
    expect(type([sketch, sketch], 0)).toEqual(['sketch', 'x', 'sketch']);
    expect(type([sketch], 0)).toEqual(['sketch', 'x']);
  });

  it('leaves selected text to the editor', () => {
    const doc = schema.node('doc', null, [p('abc')]);
    expect(pastBlock(EditorState.create({ doc, selection: TextSelection.create(doc, 1, 3) }))).toBeNull();
  });
});

describe('pastePast: pasting with a drawing selected does not replace it (K14)', () => {
  const selected = () => {
    const doc = schema.node('doc', null, [p('a'), sketch, p('b')]);
    return EditorState.create({ doc, selection: NodeSelection.create(doc, 3) });
  };

  it('puts the paste under the drawing, in a page and in a Docs editor', () => {
    for (const bare of [true, false]) {
      const state = selected();
      const after = state.apply(pastePast(state, bare)!);
      expect(lines(after.apply(after.tr.insertText('pasted')))).toEqual(['a', 'sketch', 'pasted', 'b']);
    }
  });

  it('leaves a text selection to the paste', () => {
    const doc = schema.node('doc', null, [p('abc')]);
    expect(pastePast(EditorState.create({ doc, selection: TextSelection.create(doc, 1, 3) }), true)).toBeNull();
  });
});
