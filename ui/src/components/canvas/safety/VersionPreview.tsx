import type { CanvasBoard } from '../../../api/canvases';
import { BoardFrame } from '../BoardFrame';

/**
 * One saved revision of a frame, drawn live but not clickable.
 * @param props.canvasId - The canvas.
 * @param props.board - The frame as it is now (its size and name).
 * @param props.rev - The revision to show.
 * @param props.entry - That revision's main page.
 * @param props.scale - Draw size (1 = the frame's size).
 */
export function VersionPreview({
  canvasId,
  board,
  rev,
  entry,
  scale,
}: {
  canvasId: string;
  board: CanvasBoard;
  rev: number;
  entry: string;
  scale: number;
}) {
  const content = { files: [], bytes: 0, skipped: [], title: board.name, ...board.content, rev, entry };
  return <BoardFrame canvasId={canvasId} board={{ ...board, kind: 'html', content }} rev={rev} scale={scale} live />;
}
