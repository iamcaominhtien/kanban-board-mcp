import { useRef, useState } from 'react';
import { useProjects } from '../../api/projects';
import { uploadAnyFile } from '../../api/tickets';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { CanvasIcon } from './CanvasIcon';
import { MentionBox } from './MentionBox';
import { composing } from './shell/names';
import { RefSuggester, type SuggestMember } from '../docs/RefSuggester';
import styles from './Canvas.module.css';

interface UploadChip {
  id: string;
  name: string;
  status: 'uploading' | 'done' | 'error';
}

interface Props {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  placeholder?: string;
  submitLabel?: string;
  projectId?: string | null;
  members?: SuggestMember[];
  autoFocus?: boolean;
  compact?: boolean;
  disabled?: boolean;
  testId?: string;
  /** `onCancel` answers only Escape: no Cancel button (a reply box that is always there). */
  quiet?: boolean;
}

/** Rich Canvas comment composer with image/file upload & paste, Markdown toolbar, Write/Preview, and @/[[/# suggester. */
export function CanvasCommentComposer({
  value,
  onChange,
  onSubmit,
  onCancel,
  placeholder = 'Write a comment… (paste images, Markdown, @mention, [[doc]], #ticket)',
  submitLabel = 'Comment',
  projectId,
  members = [],
  autoFocus,
  compact,
  disabled,
  testId,
  quiet,
}: Props) {
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [chips, setChips] = useState<UploadChip[]>([]);
  const [dragging, setDragging] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: projects } = useProjects();
  const keyPrefix = projectId ? projects?.find((p) => p.id === projectId)?.prefix : undefined;
  const valueRef = useRef(value);
  valueRef.current = value;
  const uploading = chips.some((c) => c.status === 'uploading');

  const insertSnippet = (before: string, after = '', fallback = 'text') => {
    const el = taRef.current;
    if (!el) {
      onChange(`${value}${before}${fallback}${after}`);
      return;
    }
    const s = el.selectionStart ?? value.length;
    const e = el.selectionEnd ?? value.length;
    const picked = value.slice(s, e) || fallback;
    const next = `${value.slice(0, s)}${before}${picked}${after}${value.slice(e)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + picked.length);
    });
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const list = Array.from(fileList);
    for (const file of list) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setChips((c) => [...c, { id, name: file.name || 'image.png', status: 'uploading' }]);
      try {
        const res = await uploadAnyFile(file);
        const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name);
        const md = isImg ? `![${file.name || 'image'}](${res.url})` : `[${file.name}](${res.url})`;
        const cur = valueRef.current;
        const nextVal = cur ? `${cur}\n${md}` : md;
        valueRef.current = nextVal;
        onChange(nextVal);
        setChips((c) => c.map((x) => (x.id === id ? { ...x, status: 'done' } : x)));
        setTimeout(() => setChips((c) => c.filter((x) => x.id !== id)), 1800);
      } catch {
        setChips((c) => c.map((x) => (x.id === id ? { ...x, status: 'error' } : x)));
      }
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length > 0) {
      e.preventDefault();
      void handleFiles(files);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    setDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      e.preventDefault();
      void handleFiles(files);
    }
  };

  return (
    <div
      className={`${styles.composer} ${dragging ? styles.composerDrag : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {/* Toolbar */}
      <div className={styles.composerBar}>
        <button
          type="button"
          onClick={() => setTab('write')}
          data-testid="composer-tab-write"
          className={`${styles.composerTab} ${tab === 'write' ? styles.composerTabOn : ''}`}
        >
          Write
        </button>
        <button
          type="button"
          onClick={() => setTab('preview')}
          data-testid="composer-tab-preview"
          className={`${styles.composerTab} ${tab === 'preview' ? styles.composerTabOn : ''}`}
        >
          Preview
        </button>
        <span style={{ width: 1, height: 14, background: 'var(--cv-line)', margin: '0 4px' }} />
        {tab === 'write' && (
          <>
            <button
              type="button"
              title="Bold"
              aria-label="Bold"
              className={styles.composerFmtBtn}
              onClick={() => insertSnippet('**', '**', 'bold')}
            >
              <CanvasIcon name="bold" size={13} />
            </button>
            <button
              type="button"
              title="Italic"
              aria-label="Italic"
              className={styles.composerFmtBtn}
              onClick={() => insertSnippet('*', '*', 'italic')}
            >
              <CanvasIcon name="italic" size={13} />
            </button>
            <button
              type="button"
              title="Code words"
              aria-label="Code words"
              className={styles.composerFmtBtn}
              onClick={() => insertSnippet('`', '`', 'code')}
            >
              <CanvasIcon name="code" size={13} />
            </button>
            <button
              type="button"
              title="Bullet list"
              aria-label="Bullet list"
              className={styles.composerFmtBtn}
              onClick={() => insertSnippet('\n- ', '', 'item')}
            >
              <CanvasIcon name="list" size={13} />
            </button>
            <button
              type="button"
              title="Attach image or file"
              data-testid="composer-upload-btn"
              className={styles.composerUploadBtn}
              onClick={() => fileRef.current?.click()}
            >
              <CanvasIcon name="paperclip" size={13} /> Attach
            </button>
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          data-testid="composer-file-input"
          onChange={(e) => {
            if (e.target.files?.length) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Body */}
      <div style={{ padding: 8, position: 'relative' }} onPaste={onPaste}>
        {tab === 'preview' ? (
          <div
            data-testid="composer-preview"
            style={{
              minHeight: compact ? 48 : 68,
              fontSize: 13,
              lineHeight: 1.5,
              color: 'var(--lk-text, #1e2a22)',
            }}
          >
            {value.trim() ? (
              <MarkdownRenderer>{value}</MarkdownRenderer>
            ) : (
              <span style={{ color: 'var(--lk-text-muted, #8a998f)', fontSize: 12 }}>Nothing to preview yet.</span>
            )}
          </div>
        ) : projectId ? (
          <div style={{ position: 'relative' }}>
            <textarea
              ref={taRef}
              value={value}
              autoFocus={autoFocus}
              rows={compact ? 2 : 3}
              placeholder={placeholder}
              data-testid={testId ?? 'canvas-comment-input'}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && value.trim() && !uploading) {
                  e.preventDefault();
                  onSubmit();
                } else if (e.key === 'Escape' && onCancel && !composing(e)) {
                  // the box closes, not what is around it
                  e.preventDefault();
                  e.stopPropagation();
                  onCancel();
                }
              }}
              className={styles.composerTextarea}
            />
            <RefSuggester
              targetRef={taRef}
              projectId={projectId}
              keyPrefix={keyPrefix}
              members={members}
              zIndex={3000}
              onChanged={() => {
                if (taRef.current) onChange(taRef.current.value);
              }}
            />
          </div>
        ) : (
          <MentionBox
            multiline
            className={styles.input}
            value={value}
            onChange={onChange}
            members={members}
            placeholder={placeholder}
            rows={compact ? 2 : 3}
            autoFocus={autoFocus}
            testId={testId ?? 'canvas-comment-input'}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && value.trim() && !uploading) {
                e.preventDefault();
                onSubmit();
              } else if (e.key === 'Escape' && onCancel && !composing(e)) {
                e.preventDefault();
                e.stopPropagation();
                onCancel();
              }
            }}
          />
        )}

        {chips.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
            {chips.map((c) => (
              <span
                key={c.id}
                data-testid="composer-upload-chip"
                style={{
                  fontSize: 11,
                  padding: '2px 7px',
                  borderRadius: 6,
                  background:
                    c.status === 'error' ? 'var(--lk-danger-soft, #fdecec)' : 'var(--lk-accent-soft, #eef6f0)',
                  color: c.status === 'error' ? 'var(--lk-danger, #b42318)' : 'var(--lk-text, #1f5a31)',
                }}
              >
                {c.name} · {c.status === 'uploading' ? 'Uploading…' : c.status === 'done' ? 'Attached' : 'Failed'}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className={styles.composerFoot}>
        <span style={{ fontSize: 11, color: 'var(--cv-mute)' }}>Ctrl/⌘ + Enter</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {onCancel && !quiet && (
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={onCancel}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
            disabled={disabled || uploading || !value.trim()}
            onClick={onSubmit}
            data-testid={testId ? `${testId}-submit` : 'canvas-comment-submit'}
          >
            {uploading ? 'Uploading…' : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
