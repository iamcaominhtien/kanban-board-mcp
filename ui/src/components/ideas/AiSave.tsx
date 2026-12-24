import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { extractError } from '../../api/extractError';
import { useAddLogEntry, useSaveToWorkspace } from '../../api/ideas';
import type { Idea } from '../../types/idea';
import { LineIcon } from '../ui/LineIcon';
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
    .replace(/^-+|-+$/g, '');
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
 */
export function AiSave({
  idea,
  text,
  aiMember,
  onPostComment,
}: {
  idea: Idea;
  text: string;
  aiMember?: string;
  onPostComment: () => Promise<unknown>;
}) {
  const qc = useQueryClient();
  const save = useSaveToWorkspace();
  const addLog = useAddLogEntry();
  const [path, setPath] = useState(() => suggestedPath(text));
  const [savedAs, setSavedAs] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [logged, setLogged] = useState<'research' | 'finding' | null>(null);
  const [posted, setPosted] = useState(false);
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
      const done = await save.mutateAsync({ id: idea.id, path: path.trim(), content: text, overwrite, aiMember });
      setSavedAs(path.trim());
      setPath(done.path);
      setTaken(false);
      await qc.invalidateQueries({ queryKey: ['ticket_workspace', idea.id] });
    });

  const toLog = (kind: 'research' | 'finding') =>
    run(async () => {
      await addLog.mutateAsync({ id: idea.id, kind, body: text, ai: true, aiMember });
      setLogged(kind);
      setChoosing(false);
    });

  const saved = savedAs !== null && (savedAs === path.trim() || path.trim() === '');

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
          <span
            className="is-ai-save-kinds"
            role="group"
            aria-label="Save to the log as"
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.stopPropagation();
              setChoosing(false);
            }}
          >
            <span className="is-muted">Save as</span>
            <button
              type="button"
              className="is-btn is-btn-sm"
              autoFocus
              disabled={busy}
              onClick={() => void toLog('research')}
            >
              Research
            </button>
            <button type="button" className="is-btn is-btn-sm" disabled={busy} onClick={() => void toLog('finding')}>
              Finding
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="is-btn is-btn-sm"
            disabled={locked || logged !== null}
            onClick={() => setChoosing(true)}
          >
            <LineIcon name="page" size={13} /> {logged ? 'Saved to the log' : 'Save to log'}
          </button>
        )}
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={busy || posted}
          onClick={() =>
            void run(async () => {
              await onPostComment();
              setPosted(true);
            })
          }
        >
          <LineIcon name="chat" size={13} /> {posted ? 'Posted to comments' : 'Post to comments'}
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
