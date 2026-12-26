import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { extractError } from '../../api/extractError';
import type { AiSaved } from '../../api/ideaAi';
import { useAddLogEntry, useSaveToWorkspace } from '../../api/ideas';
import { linkOutsidePictures } from '../../utils/outsidePictures';
import type { Idea } from '../../types/idea';
import { LineIcon } from '../ui/LineIcon';
import { focusOnMount } from './focusOnMount';
import { plainText } from './logText';

/** `research/<the first words of the answer>.md`, as the name the save box starts with. */
export function suggestedPath(text: string): string {
  const firstLine =
    plainText(text)
      .split('\n')
      .find((l) => l.trim()) ?? '';
  const slug = firstLine
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .slice(0, 40)
    // the line above left no two hyphens together
    .replace(/^-|-$/g, '');
  return `research/${slug || 'answer'}.md`;
}

function isFileThere(err: unknown): boolean {
  const e = err as { response?: { status?: number; data?: { detail?: { code?: string } } } };
  return e?.response?.status === 409 && e.response.data?.detail?.code === 'file_exists';
}

/**
 * What can be done with an AI answer about an idea: keep it as a file in the idea's folder, as a research log entry in
 * the AI's name, or as a comment.
 * @param props.text - The answer, as Markdown.
 * @param props.aiMember - The AI that wrote it; it is named as the author of what is saved.
 * @param props.onPostComment - Posts the answer as a comment.
 * @param props.kept - What was done with this answer, when the caller keeps it past this component's life.
 * @param props.onKeep - Records a change to it.
 */
export function AiSave({
  idea,
  text,
  aiMember,
  onPostComment,
  kept,
  onKeep,
}: {
  idea: Idea;
  text: string;
  aiMember?: string;
  onPostComment: () => Promise<unknown>;
  kept?: AiSaved;
  onKeep?: (change: AiSaved) => void;
}) {
  const qc = useQueryClient();
  const save = useSaveToWorkspace();
  const addLog = useAddLogEntry();
  const [own, setOwn] = useState<AiSaved>({});
  const done = (onKeep ? kept : own) ?? {};
  const keep = (change: AiSaved) => (onKeep ? onKeep(change) : setOwn((now) => ({ ...now, ...change })));
  const [path, setPath] = useState(() => done.savedAs ?? suggestedPath(text));
  const [taken, setTaken] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // a viewer may comment; a closed idea takes no new file or entry
  const locked = !idea.canEdit || idea.stage === 'archived' || idea.stage === 'shipped';

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (isFileThere(e)) setTaken(true);
      else setError(extractError(e));
    } finally {
      setBusy(false);
    }
  };

  const toWorkspace = (overwrite: boolean) =>
    run(async () => {
      const written = await save.mutateAsync({
        id: idea.id,
        path: path.trim(),
        content: linkOutsidePictures(text),
        overwrite,
        aiMember,
      });
      keep({ savedAs: written.path });
      setPath(written.path);
      setTaken(false);
      await qc.invalidateQueries({ queryKey: ['ticket_workspace', idea.id] });
    });

  const toLog = (kind: 'research' | 'finding') =>
    run(async () => {
      // marked before it is sent: the panel closed and opened again must not send it a second time
      keep({ logging: true });
      try {
        await addLog.mutateAsync({ id: idea.id, kind, body: linkOutsidePictures(text), ai: true, aiMember });
        keep({ logging: false, logged: kind });
        setChoosing(false);
      } catch (e) {
        keep({ logging: false });
        throw e;
      }
    });

  const toComments = () =>
    run(async () => {
      keep({ posting: true });
      try {
        await onPostComment();
        keep({ posting: false, posted: true });
      } catch (e) {
        keep({ posting: false });
        throw e;
      }
    });

  const saved = !!done.savedAs && (done.savedAs === path.trim() || path.trim() === '');

  return (
    <div className="is-ai-save" data-testid="ai-save">
      <div className="is-ai-save-row">
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={locked || busy || saved || !path.trim()}
          onClick={() => void toWorkspace(false)}
        >
          <LineIcon name="folder" size={13} /> {saved ? 'Saved to workspace' : 'Save to workspace'}
        </button>
        {choosing ? (
          <div
            className="is-contents"
            role="none"
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.stopPropagation();
              setChoosing(false);
            }}
          >
            <fieldset className="is-group is-ai-save-kinds" aria-label="Save to the log as">
              <span className="is-muted">Save as</span>
              <button
                type="button"
                className="is-btn is-btn-sm"
                ref={focusOnMount}
                disabled={busy}
                onClick={() => void toLog('research')}
              >
                Research
              </button>
              <button type="button" className="is-btn is-btn-sm" disabled={busy} onClick={() => void toLog('finding')}>
                Finding
              </button>
            </fieldset>
          </div>
        ) : (
          <button
            type="button"
            className="is-btn is-btn-sm"
            disabled={locked || !!done.logged || !!done.logging}
            onClick={() => setChoosing(true)}
          >
            <LineIcon name="page" size={13} /> {done.logged ? 'Saved to the log' : 'Save to log'}
          </button>
        )}
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={busy || !!done.posted || !!done.posting}
          onClick={() => void toComments()}
        >
          <LineIcon name="chat" size={13} /> {done.posted ? 'Posted to comments' : 'Post to comments'}
        </button>
      </div>
      {!locked && (
        <div className="is-ai-save-where">
          {saved ? 'Saved as' : 'Saves as'}{' '}
          <input
            className="is-ai-save-path"
            aria-label="File name in the idea's folder"
            value={path}
            size={Math.min(Math.max(path.length, 12), 36)}
            onChange={(e) => {
              setPath(e.target.value);
              setTaken(false);
              setError(null);
            }}
          />
          . It can only write inside this idea’s folder.
        </div>
      )}
      {taken && (
        <div className="is-ai-save-taken" role="alert">
          <span>
            <code>{path.trim()}</code> is already there. Replace it?
          </span>
          <button
            type="button"
            className="is-btn is-btn-sm is-btn-danger"
            disabled={busy}
            onClick={() => void toWorkspace(true)}
          >
            Replace
          </button>
          <button type="button" className="is-btn is-btn-sm" onClick={() => setTaken(false)}>
            Keep
          </button>
        </div>
      )}
      {error && (
        <div className="is-ai-save-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
