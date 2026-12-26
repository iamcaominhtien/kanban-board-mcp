import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  createWorkspaceFolder,
  deleteWorkspaceEntry,
  initTicketWorkspace,
  moveTicketWorkspace,
  openTicketWorkspace,
  uploadWorkspaceFile,
  useSetTicketWorkspaceRetention,
  useTicketWorkspace,
  useWorkspaceAction,
  workspaceFileUrl,
} from '../api/tickets';
import { extractError } from '../api/extractError';
import type { TicketWorkspaceInfo, WorkspaceFile } from '../types/ticket';
import {
  baseName,
  depthOf,
  formatBytes,
  formatBytesWhole,
  formatTimeAgo,
  formatTimeLeft,
  previewKind,
  visibleEntries,
} from '../utils/workspaceTree';
import { usePreview } from './preview/PreviewContext';
import type { PreviewItem } from './preview/types';
import { getFileTypeMeta } from '../utils/fileIcons';
import styles from './WorkspaceSection.module.css';
import { LineIcon } from './ui/LineIcon';
import { StateCard, storyTime } from './ideas/ideaShared';
import { RowMenu } from './ideas/RowMenu';
import { plural } from './docs/docsShared';

/** An idea keeps its folder under its own key; its retention is "while open, then 30 days", 30 days or forever. */
export interface IdeaRetentionControl {
  value: 'open_then_30' | '30_days' | 'forever';
  onChange: (value: 'open_then_30' | '30_days' | 'forever') => void;
}

interface WorkspaceSectionProps {
  ticketId: string;
  readOnly?: boolean;
  /** Someone who may only read: "Open folder" is off too, because the server refuses it. */
  viewOnly?: boolean;
  /** Set when the folder belongs to an idea: it then looks and speaks as the idea's workspace board does. */
  idea?: IdeaWorkspaceProps;
}

/** What an idea's workspace shows beyond a ticket's. */
export interface IdeaWorkspaceProps {
  retention: IdeaRetentionControl;
  /** Files an AI saved from the chat: path to who and when. */
  writtenByAi: Map<string, { by: string; at: string }>;
  /** Opens the settings where the workspace feature is switched on. */
  onOpenSettings?: () => void;
}

function Icon({ d, color = 'currentColor', size = 13 }: { d: string | string[]; color?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {(Array.isArray(d) ? d : [d]).map((p) => (
        <path key={p} d={p} />
      ))}
    </svg>
  );
}

const FOLDER =
  'M3 7C3 5.9 3.9 5 5 5H9.2L11.2 7.5H19C20.1 7.5 21 8.4 21 9.5V17C21 18.1 20.1 19 19 19H5C3.9 19 3 18.1 3 17V7Z';
const FILE = ['M14 3H7C5.9 3 5 3.9 5 5V19C5 20.1 5.9 21 7 21H17C18.1 21 19 20.1 19 19V8L14 3Z', 'M14 3V8H19'];
const EYE = [
  'M2 12C4.5 7.5 8 5.5 12 5.5S19.5 7.5 22 12C19.5 16.5 16 18.5 12 18.5S4.5 16.5 2 12Z',
  'M12 14.5A2.5 2.5 0 1 0 12 9.5A2.5 2.5 0 0 0 12 14.5Z',
];
const DOWNLOAD = ['M12 4V15', 'M7 11L12 16L17 11', 'M5 20H19'];
const TRASH = ['M4 7H20', 'M10 11V17', 'M14 11V17', 'M6 7L7 19H17L18 7', 'M9 7V4H15V7'];
const CHEVRON = 'M9 6L15 12L9 18';
const REFRESH = ['M4 4V10H10', 'M4 10L8 6.5A8 8 0 1 1 4 14'];
const UPLOAD = ['M12 16V5', 'M7 9L12 4L17 9', 'M5 20H19'];
const FOLDER_PLUS = [FOLDER, 'M12 10V16', 'M9 13H15'];
const IMAGE = ['M3 5H21V19H3Z', 'M21 15L16 10L5 19', 'M9 10.5A1 1 0 1 0 9 8.5A1 1 0 0 0 9 10.5Z'];

/** `/root/kanban-workspace/KAN-1` as `~/kanban-workspace/KAN-1` (the title and Copy keep the real path). */
function tildePath(path: string): string {
  return path.replace(/^\/(?:root|home\/[^/]+|Users\/[^/]+)(?=\/|$)/, '~');
}

/** "3 files" for a folder row. */
function folderCount(files: WorkspaceFile[], dir: string): string {
  const n = files.filter((f) => !f.isDir && f.name.startsWith(`${dir}/`)).length;
  return `${n} ${n === 1 ? 'file' : 'files'}`;
}

function FileIcon({ entry }: { entry: WorkspaceFile }) {
  if (entry.isDir) {
    return (
      <span className={styles.tcFileIcon} style={{ background: '#F1F3F1' }}>
        <Icon d={FOLDER} color="#5B6B60" size={14} />
      </span>
    );
  }
  // A tint per type, from the design: image orange, video purple, JSON blue, log grey
  const meta = getFileTypeMeta(entry.name);
  if (previewKind(entry.name) === 'image' && /\.(png|jpe?g|gif|webp)$/i.test(entry.name)) {
    return (
      <span className={styles.tcFileIcon} style={{ background: meta.bgColor }}>
        <Icon d={['M3 5H21V19H3Z', 'M21 15L16 10L5 19']} color={meta.color} size={14} />
      </span>
    );
  }
  return (
    <span className={styles.tcFileIcon} style={{ background: meta.bgColor }}>
      <Icon d={FILE} color={meta.color} size={14} />
    </span>
  );
}

interface RetentionChipText {
  text: string;
  forever: boolean;
}

/** What the chip of an idea's folder says. */
function ideaRetentionChip(value: IdeaRetentionControl['value']): RetentionChipText {
  if (value === 'forever') return { text: 'Kept forever', forever: true };
  if (value === '30_days') return { text: 'Auto-delete after 30 days', forever: false };
  return { text: 'Keeps while the idea is open', forever: false };
}

/** What the retention chip says, for a ticket's folder or an idea's. */
function retentionChipOf(ws: TicketWorkspaceInfo | undefined, idea?: IdeaRetentionControl): RetentionChipText {
  if (idea) return ideaRetentionChip(idea.value);
  const days = ws?.retentionDays ?? 0;
  if (!days) return { text: 'Kept forever', forever: true };
  if (!ws?.sweepEligible) return { text: `Auto-delete ${days}d after Done / Won't do`, forever: false };
  if (ws.expiresAt) return { text: `Auto-delete ${formatTimeLeft(ws.expiresAt)}`, forever: false };
  return { text: `Auto-delete after ${days} days idle`, forever: false };
}

/** The folder's files as the viewer takes them. */
function previewItems(ticketId: string, root: string | undefined, shown: string, files: WorkspaceFile[]) {
  const sep = shown.includes('\\') ? '\\' : '/';
  return files
    .filter((f) => !f.isDir)
    .map((f): PreviewItem => ({
      id: f.name,
      name: baseName(f.name),
      // images are served as they are; everything else is read as bytes through the download URL
      src: /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i.test(f.name)
        ? workspaceFileUrl(ticketId, f.name)
        : workspaceFileUrl(ticketId, f.name, true),
      downloadUrl: workspaceFileUrl(ticketId, f.name, true),
      size: f.size,
      uploadedAt: formatTimeAgo(f.modifiedAt),
      usedIn: [`${ticketId} workspace · ${f.name}`],
      localPath: root ? `${root}${sep}${f.name.split('/').join(sep)}` : undefined,
    }));
}

/** "✦ by <name>" for a file an AI saved, unless somebody has changed the file since. */
function savedBy(idea: IdeaWorkspaceProps | undefined, file: WorkspaceFile): string | undefined {
  const save = idea?.writtenByAi.get(file.name);
  return save && Date.parse(file.modifiedAt) <= Date.parse(save.at) + 5000 ? save.by : undefined;
}

type Notice = { kind: 'error' | 'info'; text: string };

/** Which folders are closed in the list. */
function useCollapsedDirs() {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  function toggle(name: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }
  return { collapsed, toggle };
}

/** The "Move every file to" row of a ticket: open or not, the ticket typed, and what sends it. */
function useMoveForm(
  move: ReturnType<typeof useWorkspaceAction<{ to: string; mode: 'move' | 'copy' }>>,
  onError: (err: unknown) => void,
) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  function close() {
    setOpen(false);
    setTo('');
  }
  function submit() {
    const target = to.trim().toUpperCase();
    if (!target) return;
    move.mutate({ to: target, mode: 'move' }, { onSuccess: close, onError });
  }
  return { open, to, setTo, toggle: () => setOpen((v) => !v), close, submit, pending: move.isPending };
}

/** The "New folder" row: open or not, the name typed, and what creates the folder in the chosen one. */
function useNewFolderForm(
  create: ReturnType<typeof useWorkspaceAction<string>>,
  parent: string,
  { onDone, onError }: { onDone: () => void; onError: (err: unknown) => void },
) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  function close() {
    setOpen(false);
    setName('');
  }
  function submit() {
    const typed = name.trim().replace(/^\/+|(?<!\/)\/+$/g, '');
    if (!typed) return;
    create.mutate(parent ? `${parent}/${typed}` : typed, {
      onSuccess: () => {
        close();
        onDone();
      },
      onError,
    });
  }
  return { open, name, setName, show: () => setOpen(true), toggle: () => setOpen((v) => !v), close, submit, create };
}

/** Files dragged over the panel are uploaded, where dropping is allowed. */
function useFileDrop(allowed: boolean, onFiles: (files: FileList) => void) {
  const [dragging, setDragging] = useState(false);
  const handlers = {
    onDragOver: (e: DragEvent) => {
      if (!allowed || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (e.currentTarget === e.target) setDragging(false);
    },
    onDrop: (e: DragEvent) => {
      if (!allowed) return;
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
    },
  };
  return { dragging, handlers };
}

interface PathProps {
  path: string;
  copied: boolean;
  onCopy: () => void;
}

/** An idea's path, which a click copies, and its retention. */
function IdeaPath({
  path,
  copied,
  onCopy,
  retention,
  chip,
  readOnly,
}: PathProps & { retention: IdeaRetentionControl; chip: RetentionChipText; readOnly: boolean }) {
  return (
    <div className={styles.topActions}>
      <button
        type="button"
        className={styles.ideaPath}
        onClick={onCopy}
        title={copied ? 'Copied!' : `Copy path: ${path}`}
      >
        {copied ? 'Copied!' : tildePath(path)}
      </button>
      {readOnly ? (
        <span className={styles.ideaChip} data-testid="retention-chip">
          <LineIcon name="clock" size={13} />
          {chip.text}
        </span>
      ) : (
        <RetentionMenu
          plain
          chipText={chip.text}
          forever={false}
          heading="This idea's retention"
          options={[
            { value: 'open_then_30', label: 'Keep while the idea is open', sub: 'Then 30 days after it is archived' },
            { value: '30_days', label: 'Auto-delete after 30 days' },
            { value: 'forever', label: 'Keep forever' },
          ]}
          value={retention.value}
          onChange={(v) => retention.onChange(v as IdeaRetentionControl['value'])}
        />
      )}
    </div>
  );
}

/** A ticket's path with its copy button. */
function TicketPath({ path, copied, onCopy }: PathProps) {
  return (
    <div className={styles.wsPathBar}>
      <Icon d={FOLDER} color="#9AA8A0" size={12} />
      <span className={styles.pathText} title={path}>
        {tildePath(path)}
      </span>
      <button
        type="button"
        className={styles.copyBtn}
        onClick={onCopy}
        title={copied ? 'Copied!' : 'Copy path'}
        aria-label="Copy path"
      >
        {copied ? (
          <Icon d="M20 6L9 17L4 12" color="#2E6F40" size={10} />
        ) : (
          <Icon d={['M9 9H21V21H9Z', 'M5 15H4A2 2 0 0 1 2 13V4A2 2 0 0 1 4 2H13A2 2 0 0 1 15 4V5']} size={10} />
        )}
      </button>
    </div>
  );
}

/** A ticket's retention: the chip, or the menu that overrides the app's default. */
function TicketRetention({
  chip,
  readOnly,
  override,
  onChange,
}: {
  chip: RetentionChipText;
  readOnly: boolean;
  override: number | null;
  onChange: (days: number | null) => void;
}) {
  if (readOnly)
    return (
      <span
        className={`${styles.retentionChip} ${chip.forever ? styles.retentionChipForever : ''}`}
        data-testid="retention-chip"
      >
        {chip.text}
      </span>
    );
  return (
    <RetentionMenu
      chipText={chip.text}
      forever={chip.forever}
      heading="This task's retention"
      hint="Defaults to whatever's set in Settings — override per task here. Once the ticket is Done or Won't do, the folder is deleted after it has been idle this long; open tickets are never cleaned."
      options={[
        { value: 'inherit', label: 'Use the workspace default' },
        { value: '7', label: 'Auto-delete after 7 days' },
        { value: '14', label: 'Auto-delete after 14 days' },
        { value: '30', label: 'Auto-delete after 30 days' },
        { value: '0', label: 'Keep forever' },
      ]}
      value={override === null ? 'inherit' : String(override)}
      onChange={(v) => onChange(v === 'inherit' ? null : Number.parseInt(v, 10))}
    />
  );
}

/** The panel's top line: where the folder is, how long it is kept, and "Open folder". */
function TopBar({
  path,
  copied,
  onCopy,
  chip,
  readOnly,
  idea,
  override,
  onRetention,
  onOpenFolder,
  openOff,
}: PathProps & {
  chip: RetentionChipText;
  readOnly: boolean;
  idea?: IdeaWorkspaceProps;
  override: number | null;
  onRetention: (days: number | null) => void;
  onOpenFolder: () => void;
  openOff: boolean;
}) {
  return (
    <div className={styles.topBar}>
      {idea ? (
        <IdeaPath
          path={path}
          copied={copied}
          onCopy={onCopy}
          retention={idea.retention}
          chip={chip}
          readOnly={readOnly}
        />
      ) : (
        <TicketPath path={path} copied={copied} onCopy={onCopy} />
      )}
      <div className={styles.topActions}>
        {!idea && <TicketRetention chip={chip} readOnly={readOnly} override={override} onChange={onRetention} />}
        <button type="button" className={styles.actionBtn} onClick={onOpenFolder} disabled={openOff}>
          {idea ? (
            <LineIcon name="external" size={14} />
          ) : (
            <Icon d={[FOLDER, 'M12 11V16', 'M9.5 13.5L12 11L14.5 13.5']} />
          )}
          Open folder
        </button>
      </div>
    </div>
  );
}

/** A folder that was there and is not any more. */
function GoneFolder({ path, onCreate, pending }: { path: string; onCreate?: () => void; pending: boolean }) {
  return (
    <StateCard
      tone="warn"
      icon="warning"
      title="The folder is gone"
      testId="workspace-gone"
      actions={
        onCreate && (
          <button
            type="button"
            className={`${styles.actionBtn} ${styles.primaryBtn}`}
            onClick={onCreate}
            disabled={pending}
          >
            Create it again
          </button>
        )
      }
    >
      <code>{tildePath(path)}</code> was moved or deleted outside the app. Nothing in the log is affected.
    </StateCard>
  );
}

/** A ticket or an idea that has no folder yet. */
function NoFolder({ owner, onCreate, pending }: { owner: string; onCreate?: () => void; pending: boolean }) {
  return (
    <div className={styles.tableContainer}>
      <div className={styles.emptyState}>
        <div>This {owner} has no workspace folder yet.</div>
        <div className={styles.emptyHint}>
          AI agents can create it themselves through the MCP workspace path, or create it here.
        </div>
        {onCreate && (
          <button
            type="button"
            className={`${styles.actionBtn} ${styles.primaryBtn}`}
            onClick={onCreate}
            disabled={pending}
          >
            <Icon d={FOLDER_PLUS} />
            Create folder
          </button>
        )}
      </div>
    </div>
  );
}

/** How many files there are and how large, in an idea's words or a ticket's. */
function totalsText(ws: TicketWorkspaceInfo, files: WorkspaceFile[], idea: boolean): string {
  if (!idea) {
    const noun = ws.fileCount === 1 ? 'FILE' : 'FILES';
    return `${ws.fileCount} ${noun} · ${formatBytes(ws.totalBytes)}`;
  }
  const folders = files.filter((f) => f.isDir).length;
  return `${plural(folders, 'folder')} · ${plural(ws.fileCount, 'file')} · ${formatBytesWhole(ws.totalBytes)}`;
}

/** The buttons that add to a folder, and the hidden file picker they open. */
function AddButtons({
  idea,
  move,
  newFolder,
  onUpload,
  uploading,
  fileInput,
}: {
  idea: boolean;
  move: ReturnType<typeof useMoveForm>;
  newFolder: ReturnType<typeof useNewFolderForm>;
  onUpload: (files: FileList) => void;
  uploading: boolean;
  fileInput: RefObject<HTMLInputElement>;
}) {
  return (
    <>
      {!idea && (
        <>
          <button type="button" className={styles.actionBtn} onClick={move.toggle} data-testid="workspace-move-open">
            <Icon d={[FOLDER, 'M10 13H16', 'M13.5 10.5L16 13L13.5 15.5']} size={12} />
            Move to ticket…
          </button>
          <button type="button" className={styles.actionBtn} onClick={newFolder.toggle}>
            <Icon d={FOLDER_PLUS} size={12} />
            New folder
          </button>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={() => fileInput.current?.click()}
            disabled={uploading}
          >
            <Icon d={UPLOAD} size={12} />
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </>
      )}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        data-testid="workspace-upload-input"
        onChange={(e) => {
          if (e.target.files) onUpload(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** "Move every file to" with the ticket to move them to. */
function MoveForm({ form }: { form: ReturnType<typeof useMoveForm> }) {
  return (
    <form
      className={styles.newFolderRow}
      data-testid="workspace-move-form"
      onSubmit={(e) => {
        e.preventDefault();
        form.submit();
      }}
    >
      <Icon d={FOLDER} color="#5B6B60" size={14} />
      <span className={styles.moveLabel}>Move every file to</span>
      <input
        className={styles.newFolderInput}
        autoFocus
        placeholder="ticket ID, e.g. KAN-12"
        aria-label="Ticket to move the workspace to"
        value={form.to}
        onChange={(e) => form.setTo(e.target.value)}
      />
      <button
        type="submit"
        className={`${styles.actionBtn} ${styles.primaryBtn}`}
        disabled={!form.to.trim() || form.pending}
      >
        Move
      </button>
      <button type="button" className={styles.actionBtn} onClick={form.close}>
        Cancel
      </button>
    </form>
  );
}

/** The name of a new folder, under the chosen one. */
function NewFolderForm({ form, parent }: { form: ReturnType<typeof useNewFolderForm>; parent: string }) {
  return (
    <form
      className={styles.newFolderRow}
      onSubmit={(e) => {
        e.preventDefault();
        form.submit();
      }}
    >
      <Icon d={FOLDER} color="#5B6B60" size={14} />
      <span className={styles.newFolderPrefix}>{parent ? `${parent}/` : ''}</span>
      <input
        className={styles.newFolderInput}
        autoFocus
        placeholder="folder name"
        aria-label="New folder name"
        value={form.name}
        onChange={(e) => form.setName(e.target.value)}
      />
      <button
        type="submit"
        className={`${styles.actionBtn} ${styles.primaryBtn}`}
        disabled={!form.name.trim() || form.create.isPending}
      >
        Create
      </button>
      <button type="button" className={styles.actionBtn} onClick={form.close}>
        Cancel
      </button>
    </form>
  );
}

/** What the list says when the folder holds nothing. */
function EmptyFolder({ idea, path }: { idea: boolean; path: string }) {
  if (idea)
    return (
      <div className={styles.ideaEmpty}>
        <span>Empty. The folder exists; nothing has been put in it yet.</span>
        <span className={styles.ideaEmptyHint}>
          <LineIcon name="sparkle" size={14} />
          <span>
            Answers in the AI chat have a <strong>Save to workspace</strong> button.
          </span>
        </span>
      </div>
    );
  return (
    <div className={`${styles.emptyState} ${styles.emptyDashed}`}>
      <span className={styles.emptyFolderIcon} aria-hidden="true">
        <LineIcon name="folder" size={20} />
      </span>
      <div>No files yet. The folder exists, nothing has been written to it yet.</div>
      <div className={styles.emptyHint}>
        Drop files here, use Upload, or let an agent write into <code>{tildePath(path)}</code>.
      </div>
    </div>
  );
}

/** What the rows of the list act on. */
interface RowActions {
  ticketId: string;
  idea?: IdeaWorkspaceProps;
  readOnly: boolean;
  files: WorkspaceFile[];
  collapsed: Set<string>;
  selectedDir: string;
  onToggle: (name: string) => void;
  onSelectDir: (name: string) => void;
  onOpenFile: (name: string) => void;
  onDelete: (file: WorkspaceFile) => void;
}

/** A folder's name: the chevron that opens it and the button that makes it the target of Upload. */
function DirName({
  file,
  idea,
  collapsed,
  selectedDir,
  onToggle,
  onSelectDir,
}: Pick<RowActions, 'idea' | 'collapsed' | 'selectedDir' | 'onToggle' | 'onSelectDir'> & { file: WorkspaceFile }) {
  const closed = collapsed.has(file.name);
  return (
    <>
      <button
        type="button"
        className={styles.chevronBtn}
        onClick={() => onToggle(file.name)}
        aria-label={`${closed ? 'Expand' : 'Collapse'} ${file.name}`}
        aria-expanded={!closed}
      >
        <span className={`${styles.chevron} ${closed ? '' : styles.chevronOpen}`}>
          <Icon d={CHEVRON} size={11} />
        </span>
      </button>
      <button
        type="button"
        className={styles.dirToggle}
        onClick={() => onSelectDir(selectedDir === file.name ? '' : file.name)}
        aria-pressed={selectedDir === file.name}
        title="Select as the target for Upload / New folder"
      >
        {idea ? <LineIcon name="folder" size={15} /> : <FileIcon entry={file} />}
        <span className={styles.fileName} title={file.name}>
          {baseName(file.name)}
          {idea && '/'}
        </span>
      </button>
    </>
  );
}

/** The icon before a file's name: an idea's board has two, a ticket's tints them by type. */
function NameIcon({ file, idea }: { file: WorkspaceFile; idea: boolean }) {
  if (!idea) return <FileIcon entry={file} />;
  return <Icon d={previewKind(file.name) === 'image' ? IMAGE : FILE} size={15} />;
}

/** A file's name, which opens the preview, and who saved it. */
function FileName({ file, idea, onOpenFile }: Pick<RowActions, 'idea' | 'onOpenFile'> & { file: WorkspaceFile }) {
  const by = savedBy(idea, file);
  return (
    <button
      type="button"
      className={styles.dirToggle}
      onClick={() => onOpenFile(file.name)}
      aria-label={`Preview ${file.name}`}
    >
      <span className={styles.chevronSpacer} />
      <NameIcon file={file} idea={!!idea} />
      <span className={styles.fileName} title={file.name}>
        {baseName(file.name)}
      </span>
      {by && (
        <span className={styles.aiChip}>
          <LineIcon name="sparkle" size={12} />
          by {by}
        </span>
      )}
    </button>
  );
}

/** One file or folder of the list, with its size, age and actions. */
function FileRow(props: RowActions & { file: WorkspaceFile }) {
  const { file, idea, files, selectedDir, ticketId, readOnly, onOpenFile, onDelete } = props;
  const bytes = idea ? formatBytesWhole : formatBytes;
  return (
    <div
      className={`${styles.wsRow} ${file.isDir && selectedDir === file.name ? styles.wsRowSelected : ''}`}
      style={{ paddingLeft: 14 + depthOf(file.name) * 18 }}
      data-testid="workspace-row"
      data-name={file.name}
    >
      {file.isDir ? <DirName {...props} /> : <FileName {...props} />}
      <span className={styles.fileSize}>{file.isDir ? folderCount(files, file.name) : bytes(file.size)}</span>
      <span className={styles.fileTime}>{(idea ? storyTime : formatTimeAgo)(file.modifiedAt)}</span>
      <span className={styles.rowActions}>
        {!file.isDir && (
          <>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={() => onOpenFile(file.name)}
              title="Preview"
              aria-label={`Preview ${file.name}`}
            >
              <Icon d={EYE} size={12} />
            </button>
            <a
              className={styles.copyBtn}
              href={workspaceFileUrl(ticketId, file.name, true)}
              download={baseName(file.name)}
              title="Download"
              aria-label={`Download ${file.name}`}
            >
              <Icon d={DOWNLOAD} size={12} />
            </a>
          </>
        )}
        {!readOnly && (
          <button
            type="button"
            className={`${styles.copyBtn} ${styles.dangerBtn}`}
            onClick={() => onDelete(file)}
            title="Delete"
            aria-label={`Delete ${file.name}`}
          >
            <Icon d={TRASH} size={12} />
          </button>
        )}
      </span>
    </div>
  );
}

/** The files and folders, or what an empty folder says. */
function FileList({ rows, path, ...actions }: RowActions & { rows: WorkspaceFile[]; path: string }) {
  const idea = !!actions.idea;
  return (
    <div className={styles.tableContainer}>
      {idea && rows.length > 0 && (
        <div className={styles.ideaHead} aria-hidden="true">
          <span>Name</span>
          <span>Size</span>
          <span>Changed</span>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyFolder idea={idea} path={path} />
      ) : (
        rows.map((file) => <FileRow key={file.name} file={file} {...actions} />)
      )}
    </div>
  );
}

/** A folder that exists: its totals and buttons, the open forms and the list. */
function FolderContents({
  ws,
  rows,
  path,
  move,
  newFolder,
  onUpload,
  uploading,
  onRefresh,
  refreshing,
  ...actions
}: RowActions & {
  ws: TicketWorkspaceInfo;
  rows: WorkspaceFile[];
  path: string;
  move: ReturnType<typeof useMoveForm>;
  newFolder: ReturnType<typeof useNewFolderForm>;
  onUpload: (files: FileList) => void;
  uploading: boolean;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const { idea, readOnly, files, selectedDir, onSelectDir } = actions;
  return (
    <>
      <div className={styles.metaRow}>
        <span className={idea ? styles.ideaTotals : styles.tcLabel}>
          {totalsText(ws, files, !!idea)}
          {selectedDir && (
            <button
              type="button"
              className={styles.dirChip}
              onClick={() => onSelectDir('')}
              title="Back to the folder root"
            >
              in /{selectedDir} <LineIcon name="close" size={12} />
            </button>
          )}
        </span>
        <div className={styles.topActions}>
          {!readOnly && (
            <AddButtons
              idea={!!idea}
              move={move}
              newFolder={newFolder}
              onUpload={onUpload}
              uploading={uploading}
              fileInput={fileInput}
            />
          )}
          <button type="button" className={styles.actionBtn} onClick={onRefresh} disabled={refreshing}>
            {idea ? <LineIcon name="refresh" size={14} /> : <Icon d={REFRESH} size={11} />}
            Refresh
          </button>
          {!readOnly && idea && (
            <span className="is-menu-always">
              <RowMenu
                label="Add to the folder"
                items={[
                  { label: 'Upload files', onSelect: () => fileInput.current?.click() },
                  { label: 'New folder', onSelect: newFolder.show },
                ]}
              />
            </span>
          )}
        </div>
      </div>

      {move.open && !idea && <MoveForm form={move} />}

      {newFolder.open && <NewFolderForm form={newFolder} parent={selectedDir} />}

      <FileList rows={rows} path={path} {...actions} />
      {ws.truncated && <div className={styles.retentionHint}>Showing the first 2000 entries only.</div>}
      {idea && rows.length > 0 && (
        <p className={styles.ideaFoot}>
          A plain folder on this computer. Anything put there by hand, by a script, or saved from the AI chat shows up
          on refresh. This panel only lists it; nothing is stored in the database.
        </p>
      )}
    </>
  );
}

/** Asks before a file or a folder is removed from disk. */
function DeleteDialog({
  file,
  onCancel,
  onDelete,
}: {
  file: WorkspaceFile;
  onCancel: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Confirm delete">
      <div className={styles.dialog}>
        <div className={styles.dialogTitle}>Delete {file.isDir ? 'folder' : 'file'}?</div>
        <div className={styles.dialogBody}>
          <code>{file.name}</code>
          {file.isDir && ' and everything inside it'} will be permanently removed from disk.
        </div>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.actionBtn} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={`${styles.actionBtn} ${styles.dangerAction}`} onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

/** What an idea's board says while the workspace feature is off. */
function NotSetUp({ onOpenSettings }: { onOpenSettings?: () => void }) {
  return (
    <StateCard
      icon="folder"
      title="Workspace is not set up yet"
      testId="workspace-not-set-up"
      actions={
        onOpenSettings && (
          <button type="button" className={styles.actionBtn} onClick={onOpenSettings}>
            Open Settings
          </button>
        )
      }
    >
      Turn it on in Settings and choose a folder. Every idea and ticket then gets its own subfolder.
    </StateCard>
  );
}

/**
 * Ticket's workspace folder: browse, upload, preview and delete files.
 * @param props.readOnly - Hide upload, folder creation and delete actions.
 */
export function WorkspaceSection({ ticketId, readOnly = false, viewOnly = false, idea }: WorkspaceSectionProps) {
  const { data: ws, isLoading, refetch, isFetching } = useTicketWorkspace(ticketId);
  const setRetention = useSetTicketWorkspaceRetention();
  const initMut = useWorkspaceAction<void>(ticketId, () => initTicketWorkspace(ticketId));
  const folderMut = useWorkspaceAction<string>(ticketId, (p) => createWorkspaceFolder(ticketId, p));
  const uploadMut = useWorkspaceAction<{ file: File; dir: string }>(ticketId, ({ file, dir }) =>
    uploadWorkspaceFile(ticketId, file, dir),
  );
  const deleteMut = useWorkspaceAction<string>(ticketId, (p) => deleteWorkspaceEntry(ticketId, p));
  const moveMut = useWorkspaceAction<{ to: string; mode: 'move' | 'copy' }>(ticketId, async ({ to, mode }) => {
    const r = await moveTicketWorkspace(ticketId, to, mode);
    setNotice({ kind: 'info', text: `Workspace ${r.result} to ${r.to}: ${r.path}` });
  });

  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const { collapsed, toggle } = useCollapsedDirs();
  const [selectedDir, setSelectedDir] = useState('');
  const preview = usePreview();
  const [confirmDelete, setConfirmDelete] = useState<WorkspaceFile | null>(null);

  const files = useMemo(() => ws?.files ?? [], [ws?.files]);
  const rows = useMemo(() => visibleEntries(files, collapsed), [files, collapsed]);
  const displayPath = ws?.path || `~/kanban-workspace/${ticketId}`;

  /** Open the viewer on a workspace file, with the other files of the workspace around it. */
  function openFile(name: string) {
    const items = previewItems(ticketId, ws?.path, displayPath, files);
    const index = items.findIndex((it) => it.id === name);
    preview.open(items, Math.max(index, 0));
  }

  function fail(err: unknown) {
    setNotice({ kind: 'error', text: extractError(err) });
  }

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(displayPath);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({ kind: 'error', text: 'Could not copy to the clipboard' });
    }
  }

  async function openFolder() {
    try {
      await openTicketWorkspace(ticketId);
      setNotice(null);
    } catch (err) {
      await copyPath();
      // the server's own words already end in that advice
      const why = extractError(err).replace(/; copy the path instead$/, '');
      setNotice({ kind: 'info', text: `${why} — path copied instead.` });
    }
  }

  function uploadFiles(list: FileList | File[]) {
    setNotice(null);
    for (const file of Array.from(list)) {
      uploadMut.mutate({ file, dir: selectedDir }, { onError: fail });
    }
  }

  function deleteEntry(target: WorkspaceFile) {
    deleteMut.mutate(target.name, {
      onSuccess: () => {
        if (selectedDir === target.name || selectedDir.startsWith(`${target.name}/`)) setSelectedDir('');
      },
      onError: fail,
      onSettled: () => setConfirmDelete(null),
    });
  }

  const move = useMoveForm(moveMut, fail);
  const newFolder = useNewFolderForm(folderMut, selectedDir, { onDone: () => setNotice(null), onError: fail });
  const exists = !!ws?.exists;
  const drop = useFileDrop(!readOnly && exists, uploadFiles);

  if (isLoading) return <div className={styles.emptyState}>Loading workspace...</div>;

  if (idea && ws && !ws.enabled) return <NotSetUp onOpenSettings={idea.onOpenSettings} />;

  const gone = !!idea && !!ws && !ws.exists && !!ws.made;
  const createFolder = readOnly ? undefined : () => initMut.mutate(undefined, { onError: fail });

  function folder() {
    if (gone) return <GoneFolder path={displayPath} onCreate={createFolder} pending={initMut.isPending} />;
    if (!ws?.exists)
      return <NoFolder owner={idea ? 'idea' : 'ticket'} onCreate={createFolder} pending={initMut.isPending} />;
    return (
      <FolderContents
        ticketId={ticketId}
        idea={idea}
        readOnly={readOnly}
        ws={ws}
        files={files}
        rows={rows}
        path={displayPath}
        collapsed={collapsed}
        selectedDir={selectedDir}
        onToggle={toggle}
        onSelectDir={setSelectedDir}
        onOpenFile={openFile}
        onDelete={setConfirmDelete}
        move={move}
        newFolder={newFolder}
        onUpload={uploadFiles}
        uploading={uploadMut.isPending}
        onRefresh={() => refetch()}
        refreshing={isFetching}
      />
    );
  }

  return (
    <div
      className={`${styles.container} ${idea ? styles.idea : ''} ${drop.dragging ? styles.dropActive : ''}`}
      {...drop.handlers}
    >
      <TopBar
        path={displayPath}
        copied={copied}
        onCopy={copyPath}
        chip={retentionChipOf(ws, idea?.retention)}
        readOnly={readOnly}
        idea={idea}
        override={ws?.retentionOverride ?? null}
        onRetention={(retentionDays) => setRetention.mutate({ ticketId, retentionDays }, { onError: fail })}
        onOpenFolder={openFolder}
        openOff={viewOnly || gone || (!exists && readOnly)}
      />

      {notice && (
        <div className={`${styles.notice} ${notice.kind === 'error' ? styles.noticeError : ''}`} role="alert">
          {notice.text}
          <button type="button" className={styles.noticeClose} onClick={() => setNotice(null)} aria-label="Dismiss">
            <LineIcon name="close" size={14} />
          </button>
        </div>
      )}

      {folder()}

      {drop.dragging && (
        <div className={styles.dropHint}>Drop to upload{selectedDir ? ` into /${selectedDir}` : ''}</div>
      )}

      {confirmDelete && (
        <DeleteDialog
          file={confirmDelete}
          onCancel={() => setConfirmDelete(null)}
          onDelete={() => deleteEntry(confirmDelete)}
        />
      )}
    </div>
  );
}

/**
 * The retention chip ("Auto-delete in 12 days") as a button that opens the retention menu (Workspace 4, comp-2
 * WS-1): a heading, a checked list of the choices and the helper text. It replaces the permanent Retention Policy band.
 */
function RetentionMenu({
  chipText,
  forever,
  heading,
  hint,
  options,
  value,
  onChange,
  plain = false,
}: Readonly<{
  chipText: string;
  forever: boolean;
  /** The quiet chip of the idea's board: a clock, no visible heading. */
  plain?: boolean;
  heading: string;
  hint?: string;
  options: { value: string; label: string; sub?: string }[];
  value: string;
  onChange: (value: string) => void;
}>) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const tint = `${styles.retentionChipBtn} ${forever ? styles.retentionChipForever : ''}`;

  useLayoutEffect(() => {
    if (!open) return;
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.max(8, Math.min(r.right - 300, window.innerWidth - 308)), top: r.bottom + 6 });
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault(); // the ticket stays open
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={plain ? `${styles.ideaChip} ${styles.retentionChipBtn}` : `${styles.retentionChip} ${tint}`}
        data-testid="retention-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Change how long this folder is kept"
        onClick={() => setOpen((o) => !o)}
      >
        {plain && <LineIcon name="clock" size={13} />}
        {chipText}
        {!plain && <LineIcon name="chevronDown" size={11} strokeWidth={2.2} />}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={heading}
            data-testid="retention-menu"
            className={styles.retentionMenu}
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0 }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              e.preventDefault();
              const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
              const i = items.indexOf(document.activeElement as HTMLElement);
              items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
            }}
          >
            {!plain && <div className={styles.retentionMenuHead}>{heading}</div>}
            <div className={styles.retentionMenuList}>
              {options.map((o) => {
                const on = o.value === value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    className={`${styles.retentionMenuItem} ${on ? styles.retentionMenuItemOn : ''}`}
                    onClick={() => {
                      setOpen(false);
                      btnRef.current?.focus();
                      if (!on) onChange(o.value);
                    }}
                  >
                    {on ? (
                      <LineIcon name="check" size={13} color="#2E6F40" strokeWidth={2.4} />
                    ) : (
                      <span style={{ width: 13, flexShrink: 0 }} />
                    )}
                    <span className={styles.retentionMenuText}>
                      <span>{o.label}</span>
                      {o.sub && <span className={styles.retentionMenuSub}>{o.sub}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
            {hint && <div className={styles.retentionMenuHint}>{hint}</div>}
          </div>,
          document.body,
        )}
    </>
  );
}
