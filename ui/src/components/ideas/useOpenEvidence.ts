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
    const title = evidenceTitle(e);
    const drawing = /\b(sk|dg|cv)_[0-9a-f]{8}\b/.exec(e.ref);
    if ((e.kind === 'sketch' || e.kind === 'diagram') && drawing) {
      const id = drawing[0];
      if (drawing[1] === 'sk') {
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
      if (drawing[1] === 'cv') return { open: () => canvases.openViewer({ id }) };
      if (!diagrams) return null;
      return {
        open: () =>
          void fetchDiagramWithSource(id)
            .then((d) => diagrams.openViewer(d))
            .catch(() => toast.error('Could not open the diagram', 'It was deleted, or you cannot see it.')),
      };
    }
    if (e.kind === 'file' || e.kind === 'link') {
      // only web addresses: a stored "javascript:" one must not run
      const href = uploadUrl(e.ref) || (/^https?:\/\//i.test(e.ref) ? e.ref : '');
      return href ? { href } : null;
    }
    if (e.kind === 'ticket') {
      const key = /^[A-Z][A-Z0-9]*-\d+$/.exec(e.ref.trim())?.[0];
      return key ? { open: () => onOpenTicket(key) } : null;
    }
    const comment = /^comment:(?:([A-Z][A-Z0-9]*-\d+):)?[\w-]+$/.exec(e.ref);
    if (e.kind === 'comment' && comment)
      return { open: () => (comment[1] ? onOpenTicket(comment[1]) : onOpenTab('comments')) };
    if (e.kind === 'note' && e.ref.startsWith('log:')) return { open: () => onOpenTab('log') };
    return null;
  };
}
