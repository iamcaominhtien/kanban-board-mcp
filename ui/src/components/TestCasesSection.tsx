import type { ReactNode } from 'react';
import { Fragment, useState, useRef, useEffect } from 'react';
import type {
  Member,
  TestCase,
  TestCaseRun,
  TestCaseRunRole,
  TestCaseRunStatus,
  TestCaseStatus,
  TestCaseFileData,
} from '../types';
import { MemberAvatar } from './MemberAvatar';
import { uploadAttachment, uploadUrl, uploadAnyFile } from '../api/tickets';
import { extractError } from '../api/extractError';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownRenderer } from './MarkdownRenderer';
import { useAiBoardState } from './ai/aiUi';
import { useMembers } from '../api/members';
import { useDocsRefs } from './docs/DocsRefsContext';
import { TestCaseMention } from './ai/TestCaseMention';
import { usePeopleAndAiSuggest } from './ai/useMentionList';
import type { SuggestMember } from './docs/RefSuggester';
import { hasProof, isUnprovable } from '../utils/proofRules';
import styles from './TestCasesSection.module.css';
import { LineIcon } from './ui/LineIcon';

interface ChildTestCaseSource {
  ticketId: string;
  ticketTitle: string;
  testCases: TestCase[];
}

interface TestCasesSectionProps {
  ticketId?: string;
  testCases: TestCase[];
  onChange: (updated: TestCase[]) => void;
  onAdd?: (title: string, description?: string) => Promise<void>;
  onRecordRun?: (
    testCaseId: string,
    data: { role: TestCaseRunRole; status: TestCaseRunStatus; proof?: string | null; by?: string | null },
  ) => Promise<void>;
  requireTesterPass?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  childTestCaseSources?: ChildTestCaseSource[];
  /** "Suggest cases" next to "Add test case" (Board AI, E). */
  aiActions?: ReactNode;
  /** Suggested cases and coverage, shown above the list. */
  aiPanel?: ReactNode;
  /** The ticket's acceptance criteria, to number the case's "AC n" chip. */
  criteria?: { id: string }[];
}

const STATUS_CYCLE: Record<TestCaseStatus, TestCaseStatus> = {
  pending: 'running',
  running: 'pass',
  pass: 'fail',
  fail: 'pending',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTimeAgo(isoString?: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay}d ago`;
}

function getInitials(name?: string | null): string {
  if (!name) return 'QA';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

type FileField = 'testDataFiles' | 'expectedFiles' | 'notesFiles';

/** The row's footer as the design writes it: "Started 4m ago by Ha My · Last edited 1m ago", "Failed 3h ago by Ha My". */
export function footerParts(tc: TestCase): string[] {
  const by = (who?: string | null) => (who && who !== 'user' ? ` by ${who}` : '');
  const out: string[] = [];
  if ((tc.status === 'pass' || tc.status === 'fail') && tc.statusAt) {
    out.push(`${tc.status === 'pass' ? 'Passed' : 'Failed'} ${formatTimeAgo(tc.statusAt)}${by(tc.statusBy)}`);
  } else if (tc.startedAt) {
    out.push(`Started ${formatTimeAgo(tc.startedAt)}${by(tc.startedBy)}`);
  }
  if (tc.updatedAt) out.push(`Last edited ${formatTimeAgo(tc.updatedAt)}`);
  return out;
}

/** File chips with "Attach file" under a field of a test case (Expected result, Test data, Notes). */
function FieldFiles({
  files,
  readOnly,
  testId,
  onChange,
}: {
  files: TestCaseFileData[];
  readOnly?: boolean;
  testId: string;
  onChange: (files: TestCaseFileData[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  async function attach(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded: TestCaseFileData[] = [];
      for (const file of Array.from(list)) uploaded.push(await uploadAttachment(file));
      onChange([...files, ...uploaded]);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }
  if (readOnly && files.length === 0) return null;
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {files.map((rawFile, i) => {
          const file: TestCaseFileData =
            typeof rawFile === 'string'
              ? {
                  id: `legacy-${i}`,
                  name: (rawFile as string).split('/').pop() || (rawFile as string),
                  url: rawFile as string,
                  size: undefined,
                }
              : rawFile;
          const href = file?.url ? uploadUrl(file.url, file.name) : '';
          const chip = (
            <>
              <div className={styles.fileIcon} style={{ background: '#F1F8F3' }}>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#2E6F40"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 3H7C5.9 3 5 3.9 5 5V19C5 20.1 5.9 21 7 21H17C18.1 21 19 20.1 19 19V8L14 3Z" />
                  <path d="M14 3V8H19" />
                </svg>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#1E2A22' }}>{file?.name || 'file'}</span>
                <span style={{ fontSize: 10, color: '#9AA8A0' }}>
                  {file?.size ? formatFileSize(file.size) : 'file'}
                </span>
              </div>
            </>
          );
          return (
            <div key={file?.id || i} className={styles.fileChip}>
              {href ? (
                <a
                  href={href}
                  download={file?.name}
                  title={`Download ${file?.name}`}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
                >
                  {chip}
                </a>
              ) : (
                chip
              )}
              {!readOnly && (
                <button
                  type="button"
                  className={styles.fileRemoveBtn}
                  aria-label={`Remove ${file?.name || 'file'}`}
                  onClick={() => onChange(files.filter((f) => f !== rawFile))}
                >
                  <LineIcon name="close" size={12} />
                </button>
              )}
            </div>
          );
        })}
        {!readOnly && (
          <>
            <button
              type="button"
              className={styles.fileAddBtn}
              onClick={() => inputRef.current?.click()}
              disabled={busy}
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              >
                <path d="M12 5V19" />
                <path d="M5 12H19" />
              </svg>
              {busy ? 'Uploading…' : 'Attach file'}
            </button>
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              data-testid={testId}
              onChange={(e) => attach(e.target.files)}
            />
          </>
        )}
      </div>
      {error && (
        <span style={{ fontSize: 11.5, color: '#A93226' }} role="alert">
          {error}
        </span>
      )}
    </>
  );
}

function RoleResultCard({
  roleLabel,
  emptyText,
  result,
}: {
  roleLabel: string;
  emptyText: string;
  result?: TestCaseRun | null;
}) {
  const cardClass =
    result?.status === 'pass'
      ? `${styles.resultCard} ${styles.resultCardPass}`
      : result?.status === 'fail'
        ? `${styles.resultCard} ${styles.resultCardFail}`
        : styles.resultCard;
  const pillClass =
    result?.status === 'pass'
      ? `${styles.rolePill} ${styles.rolePillPass}`
      : result?.status === 'fail'
        ? `${styles.rolePill} ${styles.rolePillFail}`
        : `${styles.rolePill} ${styles.rolePillPending}`;
  return (
    <div className={cardClass} data-testid={`tc-result-${roleLabel.toLowerCase()}`}>
      <div className={styles.resultCardHeader}>
        <span className={styles.resultRoleLabel}>{roleLabel}</span>
        <span className={pillClass}>
          {result?.status === 'pass' ? '✓ Pass' : result?.status === 'fail' ? '✗ Fail' : 'Not run'}
        </span>
      </div>
      {result ? (
        <>
          <div className={styles.resultMeta}>
            by {result.by || 'user'} · {formatTimeAgo(result.at)}
          </div>
          {result.proof?.trim() ? (
            <div className={styles.resultProof}>
              <MarkdownRenderer>{result.proof}</MarkdownRenderer>
            </div>
          ) : (
            <span className={styles.resultEmpty}>No evidence attached</span>
          )}
        </>
      ) : (
        <span className={styles.resultEmpty}>{emptyText}</span>
      )}
    </div>
  );
}

function TestCaseRowItem({
  tc,
  index,
  onUpdate,
  onDelete,
  onRecordRun,
  requireTesterPass = false,
  readOnly,
  disabled,
  ac,
  mentionMembers,
  askTicketId,
  members = [],
}: {
  tc: TestCase;
  index: number;
  onUpdate: (updated: TestCase) => void;
  onDelete: () => void;
  onRecordRun?: (data: {
    role: TestCaseRunRole;
    status: TestCaseRunStatus;
    proof?: string | null;
    by?: string | null;
  }) => Promise<void>;
  requireTesterPass?: boolean;
  readOnly: boolean;
  disabled?: boolean;
  /** Number of the acceptance criterion the case tests (coverage). */
  ac?: number;
  /** People and AI members offered after @ in the note. */
  mentionMembers?: SuggestMember[];
  /** The ticket this case belongs to: set when an AI mention in the note can be asked. */
  askTicketId?: string;
  /** Project members, to show the assignee's own avatar. */
  members?: Member[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(tc.title);
  const [showRunForm, setShowRunForm] = useState(false);
  const [runRole, setRunRole] = useState<TestCaseRunRole>('executor');
  const [runStatus, setRunStatus] = useState<TestCaseRunStatus>('pass');
  const [runProof, setRunProof] = useState('');
  const [runBy, setRunBy] = useState('');
  const [runSubmitting, setRunSubmitting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  // AI in the notes of a case (/ai, Ctrl+J, the selection bar)
  const { projectId: aiProjectId } = useAiBoardState();
  const aiNote = askTicketId
    ? { surface: 'test_case' as const, projectId: aiProjectId, ticketId: askTicketId }
    : undefined;

  // files beside a field (Expected result, Test data, Notes), each list stored on the case (TestCases design)
  const setFiles = (key: FileField, files: TestCaseFileData[]) =>
    onUpdate({ ...tc, [key]: files, updatedAt: new Date().toISOString() });
  const codeDisplay = tc.code || `TC-${index + 1}`;
  const assigneeMember = tc.assignee
    ? members.find((m) => m.id === tc.assignee || m.name.toLowerCase() === tc.assignee!.toLowerCase())
    : undefined;

  function cycleStatus() {
    if (readOnly || disabled) return;
    const nextStatus = STATUS_CYCLE[tc.status];
    const updates: Partial<TestCase> = { status: nextStatus };
    if (nextStatus === 'running' && !tc.startedAt) {
      updates.startedAt = new Date().toISOString();
    }
    updates.updatedAt = new Date().toISOString();
    onUpdate({ ...tc, ...updates });
  }

  function commitTitle() {
    setIsEditingTitle(false);
    if (titleDraft.trim() && titleDraft.trim() !== tc.title) {
      onUpdate({ ...tc, title: titleDraft.trim(), updatedAt: new Date().toISOString() });
    } else {
      setTitleDraft(tc.title);
    }
  }

  const runs = tc.runs ?? [];
  const hasRuns = runs.length > 0 || Boolean(tc.executorResult) || Boolean(tc.testerResult);
  const showRolePills = hasRuns || requireTesterPass;

  async function handleRunSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onRecordRun) return;
    setRunSubmitting(true);
    setRunError(null);
    try {
      await onRecordRun({
        role: runRole,
        status: runStatus,
        proof: runProof.trim() || null,
        by: runBy.trim() || null,
      });
      setRunProof('');
      setShowRunForm(false);
    } catch (err) {
      setRunError(extractError(err));
    } finally {
      setRunSubmitting(false);
    }
  }

  return (
    <div className={`${styles.rowItem} ${tc.disagreement ? styles.rowItemDisagree : ''}`}>
      <div className={`${styles.tcRow} ${expanded ? styles.tcRowExpanded : ''}`}>
        {/* Status Icon */}
        <button
          type="button"
          className={styles.tcStatusIc}
          onClick={cycleStatus}
          disabled={readOnly || disabled}
          aria-label={`Status: ${tc.status}. Click to cycle.`}
          title={`Status: ${tc.status}. Click to cycle.`}
        >
          {tc.status === 'pass' && (
            <svg width="15" height="15" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="7" r="6" stroke="#2E6F40" strokeWidth="1.6" />
              <path
                d="M4.3 7.2L6.1 9L9.8 5"
                stroke="#2E6F40"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          {tc.status === 'fail' && (
            <svg width="15" height="15" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="7" r="6" stroke="#C4432A" strokeWidth="1.6" />
              <path d="M5 5L9 9M9 5L5 9" stroke="#C4432A" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          )}
          {tc.status === 'running' && <span className={`${styles.tcStatusDot} ${styles.tcStatusDotRunning}`} />}
          {tc.status === 'pending' && <span className={`${styles.tcStatusDot} ${styles.tcStatusDotPending}`} />}
        </button>

        {/* Code mono */}
        <span className={styles.codeMono}>{codeDisplay}</span>
        {ac ? (
          <span
            title={
              tc.suggestedBy ? `Tests AC ${ac} · suggested by ${tc.suggestedBy}` : `Tests acceptance criterion ${ac}`
            }
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: 999,
              background: '#F1EEFB',
              color: '#6B5BD2',
              flexShrink: 0,
            }}
          >
            AC {ac}
          </span>
        ) : null}

        {(tc.status === 'pass' || tc.status === 'fail') && !hasProof(tc) && (
          <span
            className={`${styles.proofBadge} ${styles.proofBadgeMissing}`}
            title="Marked as a result without a proof. Add a screenshot, the command and its output, or say why it cannot be shown."
            data-testid="proof-missing"
          >
            No proof
          </span>
        )}
        {(tc.status === 'pass' || tc.status === 'fail') && isUnprovable(tc) && (
          <span
            className={`${styles.proofBadge} ${styles.proofBadgeUnprovable}`}
            title="The result is taken on trust: the proof says it cannot be shown."
            data-testid="proof-unprovable"
          >
            Not provable
          </span>
        )}

        {/* Title */}
        <div className={styles.titleArea}>
          {isEditingTitle && !readOnly ? (
            <input
              className={styles.titleInputEdit}
              value={titleDraft}
              autoFocus
              disabled={disabled}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(tc.title);
                  setIsEditingTitle(false);
                }
              }}
            />
          ) : (
            <span
              className={`${styles.titleText} ${expanded ? styles.titleTextExpanded : ''}`}
              onClick={() => {
                if (!readOnly && !disabled) {
                  setTitleDraft(tc.title);
                  setIsEditingTitle(true);
                }
              }}
              title={readOnly ? undefined : 'Click to edit title'}
            >
              {tc.title || 'Untitled test case'}
            </span>
          )}
        </div>

        {/* Dual executor / tester role pills & disagreement badge */}
        {showRolePills && (
          <div className={styles.rolePills}>
            <span
              className={`${styles.rolePill} ${
                tc.executorResult?.status === 'pass'
                  ? styles.rolePillPass
                  : tc.executorResult?.status === 'fail'
                    ? styles.rolePillFail
                    : styles.rolePillPending
              }`}
              title={
                tc.executorResult
                  ? `Executor: ${tc.executorResult.status} by ${tc.executorResult.by}`
                  : 'Executor: not run'
              }
            >
              Exec {tc.executorResult?.status === 'pass' ? '✓' : tc.executorResult?.status === 'fail' ? '✗' : '—'}
            </span>
            <span
              className={`${styles.rolePill} ${
                tc.testerResult?.status === 'pass'
                  ? styles.rolePillPass
                  : tc.testerResult?.status === 'fail'
                    ? styles.rolePillFail
                    : requireTesterPass
                      ? styles.rolePillNeeded
                      : styles.rolePillPending
              }`}
              title={
                tc.testerResult
                  ? `Tester: ${tc.testerResult.status} by ${tc.testerResult.by}`
                  : requireTesterPass
                    ? 'Tester: required before Done'
                    : 'Tester: not run'
              }
            >
              Tester {tc.testerResult?.status === 'pass' ? '✓' : tc.testerResult?.status === 'fail' ? '✗' : '—'}
            </span>
          </div>
        )}
        {tc.disagreement && (
          <span
            className={styles.disagreeBadge}
            data-testid="tc-disagreement"
            title={`Executor: ${tc.executorResult?.status ?? 'none'} · Tester: ${tc.testerResult?.status ?? 'none'}`}
          >
            Disagree
          </span>
        )}

        {/* Time / Status meta */}
        {/* A pending case shows no time at rest, as drawn (Test Cases 1); when it was added stays in the tooltip */}
        <span
          className={styles.timeMeta}
          title={tc.status === 'pending' && tc.createdAt ? `Added ${formatTimeAgo(tc.createdAt)}` : undefined}
        >
          {tc.status === 'pass' && (tc.updatedAt ? `passed ${formatTimeAgo(tc.updatedAt)}` : 'passed')}
          {tc.status === 'fail' && (tc.updatedAt ? `failed ${formatTimeAgo(tc.updatedAt)}` : 'failed')}
          {tc.status === 'running' && (tc.startedAt ? `started ${formatTimeAgo(tc.startedAt)}` : 'running')}
        </span>

        {/* Assignee Avatar */}
        {/* The assignee through the members list; nothing assigned shows a dashed circle, not a made-up "QA" (comp-2 TC-1) */}
        {assigneeMember ? (
          <MemberAvatar member={assigneeMember} size={20} />
        ) : tc.assignee ? (
          <div className={styles.avatarBadge} title={tc.assignee}>
            {getInitials(tc.assignee)}
          </div>
        ) : (
          <div className={`${styles.avatarBadge} ${styles.avatarNone}`} title="Unassigned" />
        )}

        {/* Expand / Collapse Button */}
        <button
          type="button"
          className={`${styles.iconBtn} ${expanded ? styles.iconBtnActive : ''}`}
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? 'Collapse details' : 'Expand details'}
          title={expanded ? 'Collapse details' : 'Expand details'}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {expanded ? <path d="M18 15L12 9L6 15" /> : <path d="M6 9L12 15L18 9" />}
          </svg>
        </button>

        {/* Delete Button */}
        {!readOnly && (
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onDelete}
            disabled={disabled}
            aria-label="Delete test case"
            title="Delete test case"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 6H21" />
              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <path d="M19 6L18 20a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            </svg>
          </button>
        )}
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className={styles.detailsBody}>
          {/* Description */}
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Description</span>
            <MarkdownEditor
              value={tc.description || ''}
              onChange={(val) => onUpdate({ ...tc, description: val, updatedAt: new Date().toISOString() })}
              placeholderText="What does this test case cover?"
              ai={aiNote}
              readOnly={readOnly || disabled}
              compact={true}
              onUploadFile={uploadAnyFile}
              onUploadImage={uploadAnyFile}
            />
          </div>

          {/* Expected Result */}
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Expected result</span>
            <MarkdownEditor
              value={tc.expectedResult || ''}
              onChange={(val) => onUpdate({ ...tc, expectedResult: val, updatedAt: new Date().toISOString() })}
              placeholderText="What is the expected behavior or pass bar?"
              ai={aiNote}
              readOnly={readOnly || disabled}
              compact={true}
              onUploadFile={uploadAnyFile}
              onUploadImage={uploadAnyFile}
            />
            <FieldFiles
              files={tc.expectedFiles ?? []}
              readOnly={readOnly}
              testId="tc-attach-expected"
              onChange={(f) => setFiles('expectedFiles', f)}
            />
          </div>

          {/* Verification results: side-by-side Executor vs Tester (KBM-40) */}
          <div className={styles.verificationSection}>
            <div className={styles.verificationHeader}>
              <span className={styles.fieldLabel}>Verification results</span>
              {!readOnly && onRecordRun && (
                <button
                  type="button"
                  className={styles.recordRunBtn}
                  onClick={() => setShowRunForm((prev) => !prev)}
                  disabled={disabled}
                >
                  {showRunForm ? (
                    'Close form'
                  ) : (
                    <>
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M12 5V19" />
                        <path d="M5 12H19" />
                      </svg>
                      Record run
                    </>
                  )}
                </button>
              )}
            </div>

            {tc.disagreement && (
              <div className={styles.disagreeStrip} role="status">
                Results disagree — Executor marked {tc.executorResult?.status}, Tester marked {tc.testerResult?.status}.
              </div>
            )}

            <div className={styles.resultsGrid}>
              <RoleResultCard
                roleLabel="Executor"
                emptyText="No executor self-test recorded yet."
                result={tc.executorResult}
              />
              <RoleResultCard
                roleLabel="Tester"
                emptyText={
                  requireTesterPass
                    ? 'Independent tester pass required before Done.'
                    : 'No independent tester run recorded yet.'
                }
                result={tc.testerResult}
              />
            </div>

            {showRunForm && !readOnly && onRecordRun && (
              <form className={styles.recordRunForm} onSubmit={handleRunSubmit} data-testid="record-run-form">
                <div className={styles.recordRunControls}>
                  <div className={styles.segmentedGroup} role="group" aria-label="Run role">
                    <button
                      type="button"
                      className={`${styles.segmentedBtn} ${runRole === 'executor' ? styles.segmentedBtnActive : ''}`}
                      aria-pressed={runRole === 'executor'}
                      onClick={() => setRunRole('executor')}
                    >
                      Executor
                    </button>
                    <button
                      type="button"
                      className={`${styles.segmentedBtn} ${runRole === 'tester' ? styles.segmentedBtnActive : ''}`}
                      aria-pressed={runRole === 'tester'}
                      onClick={() => setRunRole('tester')}
                    >
                      Tester
                    </button>
                  </div>
                  <div className={styles.segmentedGroup} role="group" aria-label="Run outcome">
                    <button
                      type="button"
                      className={`${styles.segmentedBtn} ${runStatus === 'pass' ? styles.segmentedBtnActive : ''}`}
                      aria-pressed={runStatus === 'pass'}
                      onClick={() => setRunStatus('pass')}
                    >
                      Pass
                    </button>
                    <button
                      type="button"
                      className={`${styles.segmentedBtn} ${runStatus === 'fail' ? styles.segmentedBtnFailActive : ''}`}
                      aria-pressed={runStatus === 'fail'}
                      onClick={() => setRunStatus('fail')}
                    >
                      Fail
                    </button>
                  </div>
                  <input
                    type="text"
                    className={styles.runnerInput}
                    placeholder="Runner name (optional)"
                    value={runBy}
                    onChange={(e) => setRunBy(e.target.value)}
                    disabled={runSubmitting}
                  />
                </div>
                <MarkdownEditor
                  value={runProof}
                  onChange={setRunProof}
                  placeholderText="Evidence for this run: command output, screenshot, or notes..."
                  compact={true}
                  readOnly={runSubmitting}
                  onUploadFile={uploadAnyFile}
                  onUploadImage={uploadAnyFile}
                />
                {runError && (
                  <span style={{ fontSize: 11.5, color: '#A93226' }} role="alert">
                    {runError}
                  </span>
                )}
                <div className={styles.inlineAddActions}>
                  <button type="submit" className={styles.btnSubmit} disabled={runSubmitting}>
                    {runSubmitting ? 'Saving…' : 'Save run'}
                  </button>
                  <button
                    type="button"
                    className={styles.btnCancel}
                    onClick={() => {
                      setShowRunForm(false);
                      setRunError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {runs.length > 0 && (
              <>
                <button type="button" className={styles.historyToggle} onClick={() => setShowHistory((prev) => !prev)}>
                  {showHistory ? `Hide run history (${runs.length})` : `Run history (${runs.length})`}
                </button>
                {showHistory && (
                  <div className={styles.historyList} data-testid="tc-run-history">
                    {runs.map((r) => {
                      const isStale = Boolean(tc.runsResetAt && r.at <= tc.runsResetAt);
                      return (
                        <div key={r.id} className={`${styles.historyItem} ${isStale ? styles.historyItemStale : ''}`}>
                          <div className={styles.historyItemHead}>
                            <span
                              className={`${styles.rolePill} ${
                                r.status === 'pass' ? styles.rolePillPass : styles.rolePillFail
                              }`}
                            >
                              {r.role === 'tester' ? 'Tester' : 'Executor'} {r.status === 'pass' ? '✓' : '✗'}
                            </span>
                            <span className={styles.resultMeta}>
                              by {r.by || 'user'} · {formatTimeAgo(r.at)}
                            </span>
                            {isStale && <span className={styles.staleTag}>before reopen</span>}
                          </div>
                          {r.proof?.trim() && (
                            <div className={styles.resultProof}>
                              <MarkdownRenderer>{r.proof}</MarkdownRenderer>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Legacy Result and proof (shown when no structured runs recorded yet) */}
          {!hasRuns && (
            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Result and proof</span>
              <MarkdownEditor
                value={tc.proof || ''}
                onChange={(val) => onUpdate({ ...tc, proof: val, updatedAt: new Date().toISOString() })}
                placeholderText="What happened, with evidence: a screenshot, the command and its output, a link. If it cannot be shown, write “Not provable: why”."
                ai={aiNote}
                readOnly={readOnly || disabled}
                compact={true}
                onUploadFile={uploadAnyFile}
                onUploadImage={uploadAnyFile}
              />
            </div>
          )}

          {/* Test Data */}
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Test data</span>
            <FieldFiles
              files={tc.testDataFiles ?? []}
              readOnly={readOnly}
              testId="tc-attach-input"
              onChange={(f) => setFiles('testDataFiles', f)}
            />
          </div>

          {/* Notes */}
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Notes</span>
            <MarkdownEditor
              value={tc.notes || tc.note || ''}
              onChange={(val) => onUpdate({ ...tc, notes: val, note: val, updatedAt: new Date().toISOString() })}
              placeholderText="Additional notes, screenshots, or environment details..."
              ai={aiNote}
              readOnly={readOnly || disabled}
              compact={true}
              mentionMembers={mentionMembers}
              onUploadFile={uploadAnyFile}
              onUploadImage={uploadAnyFile}
            />
            <FieldFiles
              files={tc.notesFiles ?? []}
              readOnly={readOnly}
              testId="tc-attach-notes"
              onChange={(f) => setFiles('notesFiles', f)}
            />
            {askTicketId && !readOnly && (
              <TestCaseMention ticketId={askTicketId} code={tc.code} notes={tc.notes || tc.note || ''} />
            )}
          </div>

          {/* Footer Info */}
          <div className={styles.detailsFooter}>
            {footerParts(tc).map((part, i) => (
              <Fragment key={part}>
                {i > 0 && <span>·</span>}
                <span>{part}</span>
              </Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Ticket's test cases with status and proof.
 * @param props.testCases - Test cases of the ticket.
 * @param props.onChange - Called with the full updated list after an edit.
 * @param props.onAdd - Called with title and optional description to add a test case; when omitted the list is edited locally via `onChange`.
 * @param props.readOnly - Hide add, edit and delete controls.
 * @param props.disabled - Disable the controls, e.g. while a save is running.
 * @param props.childTestCaseSources - Test cases of child tickets shown as read-only groups.
 */
export function TestCasesSection({
  ticketId = 'KAN',
  testCases,
  onChange,
  onAdd,
  onRecordRun,
  requireTesterPass = false,
  readOnly = false,
  disabled = false,
  childTestCaseSources = [],
  aiActions,
  aiPanel,
  criteria,
}: TestCasesSectionProps) {
  const projectId = useDocsRefs()?.projectId ?? '';
  const projectMembers = useMembers(projectId).data ?? [];
  const mentionMembers = usePeopleAndAiSuggest(projectMembers);
  const acIndex: Record<string, number> = Object.fromEntries((criteria ?? []).map((c, i) => [c.id, i + 1]));
  const [statusFilter, setStatusFilter] = useState<'all' | TestCaseStatus | 'disagree' | 'needs_tester'>('all');
  const [rollupSource, setRollupSource] = useState<string>('all');
  const [rollupDropdownOpen, setRollupDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const [addDescription, setAddDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showAddForm) {
      addInputRef.current?.focus();
    }
  }, [showAddForm]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setRollupDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const hasChildren = childTestCaseSources.length > 0;

  // Counts across all test cases
  const allTestCases = [...testCases, ...childTestCaseSources.flatMap((c) => c.testCases)];

  // Active source list according to rollup selection
  const sourceTestCases = !hasChildren
    ? testCases
    : rollupSource === 'all'
      ? allTestCases
      : rollupSource === 'parent'
        ? testCases
        : (childTestCaseSources.find((c) => c.ticketId === rollupSource)?.testCases ?? []);

  const passCount = sourceTestCases.filter((tc) => tc.status === 'pass').length;
  const failCount = sourceTestCases.filter((tc) => tc.status === 'fail').length;
  const runningCount = sourceTestCases.filter((tc) => tc.status === 'running').length;
  const pendingCount = sourceTestCases.filter((tc) => tc.status === 'pending').length;
  const disagreeCount = sourceTestCases.filter((tc) => tc.disagreement).length;
  const hasAnyRuns = sourceTestCases.some(
    (tc) => (tc.runs?.length ?? 0) > 0 || Boolean(tc.executorResult) || Boolean(tc.testerResult),
  );
  const needsTesterCount = sourceTestCases.filter((tc) => tc.testerResult?.status !== 'pass').length;

  const currentRollupLabel =
    rollupSource === 'all'
      ? `All (${allTestCases.length})`
      : rollupSource === 'parent'
        ? `Parent only (${testCases.length})`
        : `Child: ${rollupSource} (${childTestCaseSources.find((c) => c.ticketId === rollupSource)?.testCases.length ?? 0})`;

  function filterList(list: TestCase[]) {
    if (statusFilter === 'all') return list;
    if (statusFilter === 'disagree') return list.filter((tc) => Boolean(tc.disagreement));
    if (statusFilter === 'needs_tester') return list.filter((tc) => tc.testerResult?.status !== 'pass');
    return list.filter((tc) => tc.status === statusFilter);
  }

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = addTitle.trim();
    if (!trimmed) return;
    setIsSubmitting(true);
    try {
      if (onAdd) {
        await onAdd(trimmed, addDescription.trim() || undefined);
      } else {
        const nextCode = `TC-${testCases.length + 1}`;
        const newTC: TestCase = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          code: nextCode,
          title: trimmed,
          description: addDescription.trim() || undefined,
          status: 'pending',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        onChange([...testCases, newTC]);
      }
      setAddTitle('');
      setAddDescription('');
      setShowAddForm(false);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleUpdate(updated: TestCase) {
    onChange(testCases.map((tc) => (tc.id === updated.id ? updated : tc)));
  }

  function handleDelete(id: string) {
    onChange(testCases.filter((tc) => tc.id !== id));
  }

  return (
    <div className={styles.container}>
      {/* Top Bar: Count & Add Button (or Rollup Show row if parent ticket) */}
      {hasChildren ? (
        <div className={styles.topBar}>
          <div className={styles.rollupShowGroup}>
            <span className={styles.rollupShowLabel}>Show</span>
            <div className={styles.rollupDropdownWrapper} ref={dropdownRef}>
              <button
                type="button"
                className={styles.rollupDropdownBtn}
                onClick={() => setRollupDropdownOpen((prev) => !prev)}
                aria-haspopup="listbox"
                aria-expanded={rollupDropdownOpen}
              >
                {currentRollupLabel}
                <svg
                  width="9"
                  height="9"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#9AA8A0"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 9L12 15L18 9" />
                </svg>
              </button>
              {rollupDropdownOpen && (
                <div className={styles.rollupDropdownMenu} role="listbox">
                  <button
                    type="button"
                    className={`${styles.rollupMenuItem} ${rollupSource === 'all' ? styles.rollupMenuItemActive : ''}`}
                    onClick={() => {
                      setRollupSource('all');
                      setRollupDropdownOpen(false);
                    }}
                  >
                    All ({allTestCases.length})
                  </button>
                  <button
                    type="button"
                    className={`${styles.rollupMenuItem} ${rollupSource === 'parent' ? styles.rollupMenuItemActive : ''}`}
                    onClick={() => {
                      setRollupSource('parent');
                      setRollupDropdownOpen(false);
                    }}
                  >
                    Parent only ({testCases.length})
                  </button>
                  {childTestCaseSources.map((child) => (
                    <button
                      key={child.ticketId}
                      type="button"
                      className={`${styles.rollupMenuItem} ${rollupSource === child.ticketId ? styles.rollupMenuItemActive : ''}`}
                      onClick={() => {
                        setRollupSource(child.ticketId);
                        setRollupDropdownOpen(false);
                      }}
                    >
                      Child: {child.ticketId} ({child.testCases.length})
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className={styles.rollupSep}>·</span>
            <span className={styles.rollupBreakdown}>
              Parent only ({testCases.length})
              {childTestCaseSources.map((c) => ` · Child: ${c.ticketId} (${c.testCases.length})`).join('')}
            </span>
          </div>

          {!readOnly && (
            <div className={styles.topActions}>
              {aiActions}
              <button
                type="button"
                className={styles.tcAddBtn}
                title={`Adds to ${ticketId} itself — open a sub-ticket's own Test Cases panel to add one there`}
                onClick={() => setShowAddForm(true)}
                disabled={disabled || showAddForm}
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                >
                  <path d="M12 5V19" />
                  <path d="M5 12H19" />
                </svg>
                Add test case
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className={styles.topBar}>
          <span className={styles.tcLabel}>
            {testCases.length} test cases · {ticketId}
          </span>
          {!readOnly && (
            <div className={styles.topActions}>
              {aiActions}
              <button
                type="button"
                className={styles.tcAddBtn}
                onClick={() => setShowAddForm(true)}
                disabled={disabled || showAddForm}
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                >
                  <path d="M12 5V19" />
                  <path d="M5 12H19" />
                </svg>
                Add test case
              </button>
            </div>
          )}
        </div>
      )}

      {aiPanel}

      {/* Disagreement Banner */}
      {disagreeCount > 0 && (
        <div className={styles.disagreeBanner} role="alert" data-testid="tc-disagreement-banner">
          <span>
            {disagreeCount === 1
              ? '1 test case has conflicting executor and tester results.'
              : `${disagreeCount} test cases have conflicting executor and tester results.`}
          </span>
          <button
            type="button"
            className={styles.disagreeBannerBtn}
            onClick={() => setStatusFilter(statusFilter === 'disagree' ? 'all' : 'disagree')}
          >
            {statusFilter === 'disagree' ? 'Show all' : 'Show disagreements'}
          </button>
        </div>
      )}

      {/* Filter Chips */}
      <div className={styles.filterRow}>
        <button
          type="button"
          className={`${styles.filterChip} ${statusFilter === 'all' ? styles.filterChipActive : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          All ({sourceTestCases.length})
        </button>
        <button
          type="button"
          className={`${styles.filterChip} ${statusFilter === 'pass' ? styles.filterChipActive : ''}`}
          onClick={() => setStatusFilter('pass')}
        >
          <span className={styles.filterDot} style={{ background: '#2E6F40' }} />
          Pass ({passCount})
        </button>
        {(failCount > 0 || statusFilter === 'fail') && (
          <button
            type="button"
            className={`${styles.filterChip} ${statusFilter === 'fail' ? styles.filterChipActive : ''}`}
            onClick={() => setStatusFilter('fail')}
          >
            <span className={styles.filterDot} style={{ background: '#C4432A' }} />
            Fail ({failCount})
          </button>
        )}
        <button
          type="button"
          className={`${styles.filterChip} ${statusFilter === 'running' ? styles.filterChipActive : ''}`}
          onClick={() => setStatusFilter('running')}
        >
          <span className={styles.filterDot} style={{ background: '#2F6FB0' }} />
          Running ({runningCount})
        </button>
        <button
          type="button"
          className={`${styles.filterChip} ${statusFilter === 'pending' ? styles.filterChipActive : ''}`}
          onClick={() => setStatusFilter('pending')}
        >
          <span className={styles.filterDot} style={{ background: '#9AA8A0' }} />
          Pending ({pendingCount})
        </button>
        {(disagreeCount > 0 || statusFilter === 'disagree') && (
          <button
            type="button"
            className={`${styles.filterChip} ${statusFilter === 'disagree' ? styles.filterChipActive : ''}`}
            onClick={() => setStatusFilter('disagree')}
          >
            <span className={styles.filterDot} style={{ background: '#D9822B' }} />
            Disagree ({disagreeCount})
          </button>
        )}
        {(((requireTesterPass || hasAnyRuns) && needsTesterCount > 0) || statusFilter === 'needs_tester') && (
          <button
            type="button"
            className={`${styles.filterChip} ${statusFilter === 'needs_tester' ? styles.filterChipActive : ''}`}
            onClick={() => setStatusFilter('needs_tester')}
          >
            <span className={styles.filterDot} style={{ background: '#8A6D3B' }} />
            Needs tester ({needsTesterCount})
          </button>
        )}
      </div>

      {/* Inline Add Test Case Form */}
      {showAddForm && (
        <form className={styles.inlineAddCard} onSubmit={handleAddSubmit}>
          <input
            ref={addInputRef}
            className={styles.inlineAddInput}
            value={addTitle}
            placeholder="Test case title…"
            onChange={(e) => setAddTitle(e.target.value)}
            disabled={isSubmitting}
          />
          <div className={styles.inlineAddEditor}>
            <MarkdownEditor
              value={addDescription}
              onChange={setAddDescription}
              compact={true}
              placeholderText="Description (optional, markdown supported)…"
              onUploadFile={uploadAnyFile}
              onUploadImage={uploadAnyFile}
            />
          </div>
          <div className={styles.inlineAddActions}>
            <button type="submit" className={styles.btnSubmit} disabled={isSubmitting || !addTitle.trim()}>
              {isSubmitting ? 'Adding…' : 'Add'}
            </button>
            <button
              type="button"
              className={styles.btnCancel}
              onClick={() => {
                setShowAddForm(false);
                setAddTitle('');
                setAddDescription('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Main Ticket Test Cases */}
      {(rollupSource === 'all' || rollupSource === 'parent') && (
        <div className={styles.groupSection}>
          {hasChildren && (
            <div className={styles.groupHeader}>
              <span className={styles.groupKey}>{ticketId} — this ticket</span>
            </div>
          )}
          <div className={styles.groupTable}>
            {filterList(testCases).length === 0 ? (
              <div className={styles.emptyMsg}>No test cases in this view.</div>
            ) : (
              filterList(testCases).map((tc, idx) => (
                <TestCaseRowItem
                  key={tc.id}
                  tc={tc}
                  index={idx}
                  onUpdate={handleUpdate}
                  onDelete={() => handleDelete(tc.id)}
                  onRecordRun={onRecordRun ? (data) => onRecordRun(tc.id, data) : undefined}
                  requireTesterPass={requireTesterPass}
                  readOnly={readOnly}
                  disabled={disabled}
                  ac={tc.criterionId ? acIndex[tc.criterionId] : undefined}
                  mentionMembers={mentionMembers}
                  askTicketId={ticketId}
                  members={projectMembers}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-ticket groups (if rollup) */}
      {hasChildren &&
        childTestCaseSources.map((child) => {
          if (rollupSource !== 'all' && rollupSource !== child.ticketId) return null;
          // A child with no test cases at all is not listed (its count of 0 is already in the "Show" menu)
          if (child.testCases.length === 0 && rollupSource === 'all') return null;
          const childFiltered = filterList(child.testCases);
          return (
            <div key={child.ticketId} className={styles.groupSection}>
              <div className={styles.groupHeader}>
                <span className={styles.groupKey}>{child.ticketId}</span>
                <span style={{ color: '#C7D2CB' }}>·</span>
                <span>{child.ticketTitle} — read-only here</span>
              </div>
              <div className={styles.groupTable}>
                {childFiltered.length === 0 ? (
                  <div className={styles.emptyMsg}>No test cases for this child.</div>
                ) : (
                  childFiltered.map((tc, idx) => (
                    <TestCaseRowItem
                      key={tc.id}
                      tc={tc}
                      index={idx}
                      onUpdate={() => {}}
                      onDelete={() => {}}
                      readOnly={true}
                      disabled={true}
                      members={projectMembers}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
    </div>
  );
}
