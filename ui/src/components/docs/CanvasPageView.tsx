import { Fragment, Suspense, lazy, useMemo } from 'react';
import type { DocsPage } from '../../types/docs';
import { currentActor } from '../canvas/CanvasProvider';
import type { Entries } from '../canvas/shell/PopMenu';
import { GROUPS, type PageMenuAction } from './PageMenu';
import canvasStyles from '../canvas/Canvas.module.css';

// the editor is only fetched when a canvas page is opened
const CanvasEditor = lazy(() => import('../canvas/CanvasEditor').then((m) => ({ default: m.CanvasEditor })));

interface Props {
  page: DocsPage;
  projectId: string;
  projectName: string;
  onAction: (a: PageMenuAction) => void;
  onOpenPage: (pageId: string) => void;
}

/** What a canvas page does not have: page settings, and printing (the canvas has its own PDF). */
const CANVAS_HIDDEN: readonly PageMenuAction[] = ['settings', 'save-template', 'book', 'print'];

/** The page's own actions as a submenu of the canvas's ⋯ menu. */
export function pageEntriesOf(onAction: (a: PageMenuAction) => void): Entries {
  const groups = GROUPS.map((g) => g.filter((it) => !CANVAS_HIDDEN.includes(it.action))).filter((g) => g.length);
  return groups.flatMap((g, i): Entries => [
    ...(i ? (['sep'] as const) : []),
    ...g.map((it) => ({
      label: it.label,
      danger: it.danger,
      run: () => onAction(it.action),
      testId: `menu-${it.action}`,
    })),
  ]);
}

/**
 * A Docs page of kind canvas: the editor fills the page, without Done (changes save as they are made) and with Share.
 * Its bar keeps the path of the page, and its ⋯ menu the page's own actions (rename, move, page history, delete…).
 * @param props.page - The canvas page.
 * @param props.projectId - Its project.
 * @param props.projectName - Shown first in the path.
 * @param props.onAction - Called with a page menu action (rename, move, history, delete…).
 * @param props.onOpenPage - Called when a parent page in the path is clicked.
 */
export function CanvasPageView({ page, projectId, projectName, onAction, onOpenPage }: Props) {
  const canvasId = /canvas:(cv_[0-9a-f]{8})/.exec(page.markdown)?.[1];
  const entries = useMemo(() => pageEntriesOf(onAction), [onAction]);
  const where = (
    <nav aria-label="Breadcrumb" style={{ display: 'contents' }}>
      {/* its own box, so that it is cut with "…" like the parents after it */}
      <span>{projectName}</span>
      {page.path.map((p) => (
        <Fragment key={p.id}>
          {' › '}
          <button type="button" onClick={() => onOpenPage(p.id)}>
            {p.title}
          </button>
        </Fragment>
      ))}
    </nav>
  );
  return (
    <div className={canvasStyles.pageEditor} data-project={projectId} data-testid="canvas-page">
      {canvasId ? (
        <Suspense fallback={<div style={{ padding: 24, color: '#5B6B60' }}>Opening the canvas…</div>}>
          <CanvasEditor
            key={canvasId}
            canvasId={canvasId}
            variant="page"
            me={currentActor()}
            request={{ ownerKind: 'page', ownerId: page.id, canvasId, projectId, ownerLabel: `Docs › ${page.title}` }}
            where={where}
            pageEntries={entries}
            onClose={() => undefined}
          />
        </Suspense>
      ) : (
        <div style={{ padding: 24, color: '#5B6B60' }}>This canvas page has no canvas yet.</div>
      )}
    </div>
  );
}
