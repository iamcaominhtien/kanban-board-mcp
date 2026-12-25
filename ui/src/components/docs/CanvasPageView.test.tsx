// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { DocsPage } from '../../types/docs';
import { CanvasPageView } from './CanvasPageView';

vi.mock('../canvas/CanvasEditor', () => ({ CanvasEditor: ({ where }: { where: ReactNode }) => <div>{where}</div> }));
afterEach(cleanup);

describe('CanvasPageView', () => {
  it('puts the project name of the path in its own box, so that a narrow bar can cut it with "…"', async () => {
    const page = { id: 'p1', title: 'Flows', markdown: 'canvas:cv_0123abcd', path: [{ id: 'p0', title: 'Design' }] };
    render(
      <CanvasPageView
        page={page as unknown as DocsPage}
        projectId="pr"
        projectName="Kanban board"
        onAction={() => undefined}
        onOpenPage={() => undefined}
      />,
    );
    const name = await screen.findByText('Kanban board');
    expect(name.tagName).toBe('SPAN');
    expect(name.textContent).toBe('Kanban board');
  });
});
