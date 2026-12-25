import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { IdeaRow } from '../../types/idea';
import { IdeaStages } from './IdeaStages';

const idea = (id: string, canEdit: boolean): IdeaRow =>
  ({
    id,
    title: id,
    stage: 'ready',
    canEdit,
    source: 'manual',
    warnings: [],
    tags: [],
    voters: [],
    assumptions: [],
    readiness: { state: 'ready', total: 0, validated: 0, testing: 0, disproved: 0 },
    // someone outside the ticket's project is sent its key only
    ticket: { id: 'MOB-1', projectId: 'p' },
  }) as unknown as IdeaRow;

const render = (ideas: IdeaRow[]) =>
  renderToStaticMarkup(<IdeaStages ideas={ideas} showArchived={false} onOpen={() => {}} onMove={() => {}} />);

describe('IdeaStages for someone who may not move ideas', () => {
  it('offers no drag and no Promote, and says why', () => {
    const html = render([idea('IDEA-1', false)]);
    expect(html).toContain('draggable="false"');
    expect(html).not.toContain('stage-promote-IDEA-1');
    expect(html).not.toContain('Drop an idea here');
    expect(html).toContain('Only owners and members can move ideas');
  });

  it('keeps the ideas they may move as they were', () => {
    const html = render([idea('IDEA-1', false), idea('IDEA-2', true)]);
    expect(html).toContain('stage-promote-IDEA-2');
    expect(html).not.toContain('stage-promote-IDEA-1');
    expect(html).toContain('Some of these ideas you can only view');
  });

  it('shows a ticket key without an empty title for an outsider', () => {
    const html = render([idea('IDEA-1', true)]);
    expect(html).toContain('MOB-1');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('view-only');
  });
});

describe('IdeaStages with no idea at all', () => {
  it('does not ask to drop one', () => {
    expect(render([])).not.toContain('Drop an idea here');
  });
});
