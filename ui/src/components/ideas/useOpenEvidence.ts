import { fetchDiagramWithSource } from '../../api/diagrams';
import { uploadUrl } from '../../api/tickets';
import type { Idea, IdeaEvidence } from '../../types/idea';
import { useCanvas } from '../canvas/CanvasContext';
import { useDiagrams } from '../diagrams/DiagramsContext';
import { useSketch } from '../sketch/SketchContext';
import { useToast } from '../Toast';
import { evidenceTitle } from './evidence';

/** What a click on a piece of evidence does: an address for a link, or an action. */
export type EvidenceTarget = { href: string } | { open: () => void };

/** What opens a drawing. */
interface Tools {
  idea: Idea;
  readOnly: boolean;
  sketches: ReturnType<typeof useSketch>;
  diagrams: ReturnType<typeof useDiagrams>;
  canvases: ReturnType<typeof useCanvas>;
  toast: ReturnType<typeof useToast>;
}

/**
 * A sketch, canvas or diagram, opened in its own tool.
 * @param drawing - The id found in the reference, and its prefix, which says which tool it is.
 * @returns null when this place has no such tool.
 */
function drawingTarget(
  [id, prefix]: RegExpExecArray,
  title: string,
  { idea, readOnly, sketches, diagrams, canvases, toast }: Tools,
): EvidenceTarget | null {
  if (prefix === 'sk') {
    if (!sketches.available) return null;
    const own = {
      ownerKind: 'idea' as const,
      ownerId: idea.id,
      projectId: idea.projectId ?? undefined,
      ownerLabel: idea.title,
    };
    return {
      open: () =>
        readOnly ? sketches.openViewer({ id, title }) : void sketches.openSketch({ ...own, sketchId: id, title }),
    };
  }
  if (prefix === 'cv') return { open: () => canvases.present({ id }) };
  if (!diagrams) return null;
  return {
    open: () =>
      void fetchDiagramWithSource(id)
        .then((d) => diagrams.openViewer(d))
        .catch(() => toast.error('Could not open the diagram', 'It was deleted, or you cannot see it.')),
  };
}

/** A file or a link, when its address is safe to follow. */
function webTarget(ref: string): EvidenceTarget | null {
  // only web addresses: a stored "javascript:" one must not run
  const href = uploadUrl(ref) || (/^https?:\/\//i.test(ref) ? ref : '');
  return href ? { href } : null;
}

/** A ticket, a comment or a log entry: shown where it is. */
function placeTarget(
  e: Pick<IdeaEvidence, 'kind' | 'ref'>,
  onOpenTicket: (id: string) => void,
  onOpenTab: (tab: 'comments' | 'log') => void,
): EvidenceTarget | null {
  if (e.kind === 'ticket') {
    const key = /^[A-Z][A-Z0-9]*-\d+$/.exec(e.ref.trim())?.[0];
    return key ? { open: () => onOpenTicket(key) } : null;
  }
  const comment = /^comment:(?:([A-Z][A-Z0-9]*-\d+):)?[\w-]+$/.exec(e.ref);
  if (e.kind === 'comment' && comment)
    return { open: () => (comment[1] ? onOpenTicket(comment[1]) : onOpenTab('comments')) };
  if (e.kind === 'note' && e.ref.startsWith('log:')) return { open: () => onOpenTab('log') };
  return null;
}

/**
 * Where each piece of evidence leads: a drawing opens in its tool, a file or link in a new tab, a ticket or a comment
 * where it is.
 * @returns A function that gives the target of one piece, or null when there is nothing to open (a note).
 */
export function useOpenEvidence({
  idea,
  readOnly,
  onOpenTicket,
  onOpenTab,
}: {
  idea: Idea;
  readOnly: boolean;
  onOpenTicket: (id: string) => void;
  onOpenTab: (tab: 'comments' | 'log') => void;
}): (e: Pick<IdeaEvidence, 'kind' | 'ref' | 'title'>) => EvidenceTarget | null {
  const sketches = useSketch();
  const diagrams = useDiagrams();
  const canvases = useCanvas();
  const toast = useToast();
  return (e) => {
    const drawing = /\b(sk|dg|cv)_[0-9a-f]{8}\b/.exec(e.ref);
    if ((e.kind === 'sketch' || e.kind === 'diagram') && drawing)
      return drawingTarget(drawing, evidenceTitle(e), { idea, readOnly, sketches, diagrams, canvases, toast });
    if (e.kind === 'file' || e.kind === 'link') return webTarget(e.ref);
    return placeTarget(e, onOpenTicket, onOpenTab);
  };
}
