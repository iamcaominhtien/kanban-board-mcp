import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { docsErrorDetail, useDiscardDraft, useMarkDocsSeen, usePublishPage, useSaveDraft } from '../../api/docs';
import { extractError } from '../../api/extractError';
import { resolveOrigin } from '../../api/resolveOrigin';
import { onSSEDrop, subscribeSSE } from '../../hooks/sseEvents';
import type { DocsPage, DocsTreeNode, RichDoc } from '../../types/docs';
import { StreamPill } from '../workspace/StreamPill';
import { reportSavedEmbeds } from './embeds/cleanedHtml';
import { docToMarkdown, markdownToDoc } from '../../richdoc';
import { fitEditor } from '../../richdoc/fitEditor';
import {
  clearLocalDraft,
  leftDraftId,
  editableDoc,
  isStaleDraft,
  readLocalDraft,
  setAsideLocalDraft,
  writeLocalDraft,
} from './richPage';
import { useEditingLock } from './editingLock';
import { useToast } from '../Toast';
import { ConflictBanner } from './ConflictBanner';
import { HeadingRenameNote } from './HeadingRenameNote';
import { DiscardDialog } from './DiscardDialog';
import { previewOrphans } from '../../api/docsComments';
import { getAvatarColors } from '../MemberAvatar';
import { CommentsPanel } from './comments/CommentsPanel';
import { OrphanWarning } from './comments/OrphanWarning';
import { ideaPlace } from '../ideas/ideaSource';
import { ComposePopover, type Pick } from './comments/SelectionComment';
import { personOf } from './comments/people';
import { useCommentsController } from './comments/useCommentsController';
import './comments/comments.css';
import { DocsEditor, type DocsEditorHandle } from './editor/DocsEditor';
import { EditorTeamHost } from './suggestions/EditorTeamHost';
import { createEditorReplaceAdapter, setActiveReplaceAdapter } from './editorReplace';
import { Icon } from './Icon';
import { BackOnlineBanner, OfflineBanner, useOnline } from './OfflineBanners';
import { StIcon } from './states/stIcons';
import { PublishDialog } from './PublishDialog';
import { lineDiffCounts } from '../../utils/lineDiff';
import './docs.css';
import { DocsAi, docPrompt } from '../assist/DocsAi';
import { useAssist } from '../assist/AssistContext';
import { useDocsAiState } from '../../api/docsAi';
import { aiGate } from '../../utils/docsAiRules';
import { CreateTicketsDialog } from './ai/CreateTicketsDialog';
import { AiDraftChip, AiDraftPanel, goToText } from './ai/NeedsInput';
import { dropTicketChips } from './editor/dropTicketChips';
import { stripCitations } from '../../utils/writeRules';
import { consumeAiOnEdit } from './ai/editIntent';
import type { AiSlashId } from './editor/slashItems';
import { useKeyboardInset, type DocsLayout } from '../../hooks/useDocsLayout';
import { PageHeader, titleClass } from './PageHeader';
import { RichDocView } from './RichDocView';
import { BottomSheet, DocsDrawer } from './DocsSheets';
import { isWidePage, lookClass, lookVars, readPageLook } from './pageSettings';
import { useQueryClient } from '@tanstack/react-query';
import { client } from '../../api/client';
import { canonicalDoc, docToText } from '../../richdoc';
import { applyChoices, changedBlocks, type BlockChoice } from '../../richdoc/merge';
import { authorName, isOwnAuthor } from './docsShared';
import { StateBar, StateBars } from './states/StateBar';
import { PageDraftOffer } from '../ideas/PageClash';
import '../ideas/ideas.css';
import { SaveStatus, type SaveView } from './states/SaveStatus';
import { KeepCopyDialog } from './states/KeepCopyDialog';
import { WaitingList, waitingRows } from './states/WaitingList';
import { MergedDialog } from './states/MergedDialog';
import { ConflictChooser, JoinedToast, KeepMineConfirm } from './states/ConflictChooser';
import {
  fmtSize,
  PAGE_SIZE_WARN,
  PAGE_SIZE_LIMIT,
  pageBytes,
  SizeWarningBar,
  SpaceList,
  TooLargeDialog,
} from './states/PageSize';
import { reconcile, type Reconciled } from './states/reconcile';
import { isSessionEnded, SessionEnded } from './states/SessionEnded';
import { fixColour, ReadabilityCheck, readabilityIssues } from './states/Readability';
import { isNoConnection, useQueuedWrites } from './states/offlineQueue';
import { subscribeUploads, uploadsVersion, waitingUploads } from './editor/blocks/imageUpload';
import { LinkCheckerPanel } from './links/LinkChecker';
import { useEditHighlights } from './highlights/EditHighlights';

interface Props {
  projectId: string;
  /** Space root shown first in the breadcrumb. */
  projectName?: string;
  page: DocsPage;
  nodes: DocsTreeNode[];
  onExit: (page?: DocsPage) => void;
  onOpenPage?: (pageId: string, anchor?: string | null) => void;
  onOpenTicket?: (ticketId: string) => void;
  /** Collapsed tree rail shown at the left while editing. */
  rail?: ReactNode;
  /** Ref to the ProseMirror root (for find-in-page). */
  onEditorRoot?: (el: HTMLElement | null) => void;
  /** Desktop, tablet or phone: where the formatting bar sits and how much the header holds. */
  layout?: DocsLayout;
  /** Opens the Page settings panel; no Page settings button without it. */
  onOpenSettings?: () => void;
}

type SaveState = 'saved' | 'saving' | 'error' | 'dirty';
const AUTOSAVE_MS = 3000;
/** How long Publish waits for a draft save that is on its way. */
const PUBLISH_WAITS_MS = 10_000;
/** A failed save is tried again after this long; after three tries the bar says "Not saved" (Docs states, C 13). */
const RETRY_MS = 3000;
const RETRY_SLOW_MS = 10000;
const TRIES_BEFORE_NOT_SAVED = 3;
/** How many sends without an answer are remembered: each may be what the server's draft holds now. */
const UNANSWERED_KEPT = 5;

/** A newer version found while editing, and (rich pages) the draft merged with it block by block. */
interface ConflictState {
  latestVersion: number;
  latestAuthor?: string | null;
  latestAt?: string | null;
  /** Null when a version is not rich (only Keep mine / Reload then). */
  rec?: Reconciled | null;
}

/** Coming back online or publishing over a newer version: merging, joined by itself, or a choice to make. */
type SyncState =
  | { kind: 'merging' }
  | { kind: 'synced' }
  | { kind: 'newer'; version: number; author?: string | null }
  | { kind: 'joined'; rec: Reconciled; doc: RichDoc; reason: 'online' | 'publish' }
  | { kind: 'same'; rec: Reconciled };

/** What the "Back online" bar says of a sync: who published, how many blocks, and which version. */
function bannerFacts(sync: SyncState) {
  const nameOf = (author: string) => (isOwnAuthor(author) ? 'You' : authorName(author));
  if (sync.kind === 'newer') {
    return { who: nameOf(sync.author ?? ''), count: 0, publish: false, version: sync.version };
  }
  if (sync.kind !== 'joined' && sync.kind !== 'same') {
    return { who: undefined, count: 0, publish: false, version: undefined };
  }
  const { merge, theirs } = sync.rec;
  const count = sync.kind === 'joined' ? merge.joined.filter((j) => j.by !== 'mine').length : merge.conflicts.length;
  const publish = sync.kind === 'joined' && sync.reason === 'publish';
  return { who: nameOf(theirs.author), count, publish, version: theirs.version };
}

/** A proxy in front of the server answered that it could not reach it (502, 503, 504). */
function isGatewayError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } }).response?.status ?? 0;
  return status >= 502 && status <= 504;
}

/** The server refused a save or a publish: the draft was saved since this window last saw it. */
function isDraftChanged(err: unknown): boolean {
  return docsErrorDetail(err)?.code === 'draft_changed';
}

/**
 * Full-screen page editor with Publish, Discard and conflict handling.
 * @param props.projectId - Project the page belongs to.
 * @param props.projectName - Space root shown first in the breadcrumb.
 * @param props.page - Page being edited.
 * @param props.nodes - Page tree, used for `[[` suggestions.
 * @param props.onExit - Called when leaving the editor; receives the updated page after Publish, nothing after Discard.
 * @param props.onOpenPage - Called with page id and anchor when a page reference is opened.
 * @param props.onOpenTicket - Called with a ticket id when a ticket reference is opened.
 * @param props.rail - Collapsed tree rail shown at the left while editing.
 * @param props.onEditorRoot - Receives the ProseMirror root element (for find-in-page).
 * @param props.layout - Desktop (bar on top), tablet (a strip that scrolls sideways) or phone (a compact header, the
 *   bar at the bottom above the on-screen keyboard, Discard and the rest in a "…" menu).
 * @param props.onOpenSettings - Opens the Page settings panel.
 */
export function DocsEditScreen({
  projectId,
  projectName,
  page,
  nodes,
  onExit,
  onOpenPage,
  onOpenTicket,
  rail,
  onEditorRoot,
  layout = 'desktop',
  onOpenSettings,
}: Props) {
  const toast = useToast();
  const assist = useAssist();
  const [aiMenu, setAiMenu] = useState(false);
  const [aiCommand, setAiCommand] = useState<{ id: AiSlashId; n: number } | null>(null);
  const [ticketsFrom, setTicketsFrom] = useState<string | null>(null);
  const docsAiState = useDocsAiState(projectId);
  const docsAiNow = aiGate(docsAiState.data);
  const docsAiOn = docsAiNow.show && docsAiNow.reason === null;
  // "Edit with AI…" in the reader opens the editor with the AI menu ready
  useEffect(() => {
    if (consumeAiOnEdit(page.id)) setAiMenu(true);
  }, [page.id]);
  const saveDraft = useSaveDraft(projectId);
  const publish = usePublishPage(projectId);
  const markSeen = useMarkDocsSeen();
  const discard = useDiscardDraft(projectId);
  const { online, setOnline, justBack, clearJustBack } = useOnline();

  const baseMarkdown = page.markdown;
  // a draft typed offline and never synced wins over the server copy (read once, when the editor opens)
  // a copy the draft was saved after is not loaded (and so never sent by itself): the reading view offers it
  const [localDraft] = useState(() => {
    const found = readLocalDraft(page.id);
    if (!found || !isStaleDraft(found, page)) return found;
    setAsideLocalDraft(page.id);
    return null;
  });
  // the draft the server holds, as far as this editor knows: kept with the copy in this browser
  const draftAt = useRef(page.draft?.updatedAt ?? null);
  // after this window was offline or signed out, or a save could not reach the server, the draft may have been saved
  // from somewhere else: the server's draft is read before anything is sent again
  const lapsed = useRef(Boolean(localDraft) || !navigator.onLine);
  const unanswered = useRef<{ content: RichDoc; title: string }[]>([]);
  const [elsewhere, setElsewhere] = useState<DocsPage | null>(null);
  const held = useRef<DocsPage | null>(null);
  const queryClient = useQueryClient();
  useEditingLock(page.id);
  // the page is edited as rich JSON; its plain Markdown is kept beside it for the diffs, the heading note and the AI
  const [content, setContent] = useState<RichDoc>(() => localDraft?.content ?? editableDoc(page));
  const [markdown, setMarkdown] = useState(() => docToMarkdown(content));
  const [title, setTitle] = useState(localDraft ? localDraft.title : (page.draft?.title ?? page.title));
  const [baseVersion, setBaseVersion] = useState(localDraft?.baseVersion ?? page.draft?.baseVersion ?? page.version);
  const [saveState, setSaveState] = useState<SaveState>(localDraft ? 'dirty' : 'saved');
  const [savedAt, setSavedAt] = useState<Date | null>(page.draft ? new Date(page.draft.updatedAt) : null);
  const [publishOpen, setPublishOpen] = useState(false);
  // from the press of Publish to its answer: nothing else is sent, the dialog stays and a second press does nothing
  const publishing = useRef(false);
  const [sending, setSending] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [orphans, setOrphans] = useState<{ id: string; quote: string }[] | null>(null);
  const [compose, setCompose] = useState<Pick | null>(null);
  const cc = useCommentsController(page.id);
  const commentsData = cc.query.data;
  const commentTotal = commentsData ? commentsData.counts.all + commentsData.counts.page : 0;
  const canComment = commentsData?.role !== 'viewer';
  // the readers' shared highlights stay visible while editing, as dotted lines (highlights/EditHighlights.tsx)
  const sharedHl = useEditHighlights(page.id, page.version > 0 && online, commentsData);
  const highlightThreads = useMemo(
    () =>
      (commentsData?.threads ?? []).flatMap((t) =>
        t.kind === 'inline' && t.status === 'open' && t.number != null && t.anchor?.quote
          ? [
              {
                id: t.id,
                number: t.number,
                quote: t.anchor.quote,
                prefix: t.anchor.prefix,
                suffix: t.anchor.suffix,
                section: t.anchor.section,
                blockId: t.anchor.blockId ?? null,
                pos: t.anchor.pos,
              },
            ]
          : [],
      ),
    [commentsData],
  );
  const suggest = useMemo(
    () => (commentsData?.members ?? []).map((m) => ({ id: m.id, name: m.name, ...getAvatarColors(m.color) })),
    [commentsData],
  );

  function onPick(p: Pick) {
    if (cc.reattachId) {
      const threadId = cc.reattachId;
      void cc.actions.reattach.mutateAsync({ threadId, anchor: p.anchor }).then(() => {
        cc.setReattachId(null);
        cc.activate(threadId);
      });
      return;
    }
    setCompose(p);
  }
  const [error, setError] = useState<string | null>(null);
  // the message says the server was out of reach: the next save that gets through makes it untrue
  const errorOfReach = useRef(false);
  // the page as readers will see it (Preview): the text at the moment Preview was turned on
  const [preview, setPreview] = useState<RichDoc | null>(null);
  const [more, setMore] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const phone = layout === 'phone';
  const look = readPageLook(page.settings);
  const settingsKey = JSON.stringify(page.settings ?? {});
  const surface = useMemo(
    () => ({ className: lookClass(readPageLook(page.settings)), style: lookVars(readPageLook(page.settings), layout) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settingsKey, layout],
  );
  const keyboard = useKeyboardInset(phone);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  // the states of saving, offline and merging (Docs states, C-G)
  const [failures, setFailures] = useState(0);
  const [tooLarge, setTooLarge] = useState<number | null>(null);
  const [sync, setSync] = useState<SyncState | null>(null);
  const [dialog, setDialog] = useState<null | 'keep-copy' | 'merged' | 'choose' | 'keep-mine' | 'too-large'>(null);
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [spaceOpen, setSpaceOpen] = useState(false);
  const [sizeHidden, setSizeHidden] = useState(false);
  const [bytes, setBytes] = useState(() => pageBytes(content));
  // the server stopped taking this window's changes (F 38): 'open' shows the dialog, 'later' only the bar
  const [sessionEnded, setSessionEnded] = useState<null | 'open' | 'later'>(null);
  const [joinedToast, setJoinedToast] = useState<{ version: number; undo: () => void } | null>(null);
  // the draft as the server last stored it: what is queued is what differs from it
  const savedDoc = useRef<RichDoc>(localDraft ? editableDoc(page) : content);
  const savedTitle = useRef(page.draft?.title ?? page.title);

  const editor = useRef<DocsEditorHandle>(null);
  const mountedAt = useRef(Date.now());
  const userInput = useRef(false);
  const latest = useRef({ content, markdown, title, baseVersion });
  latest.current = { content, markdown, title, baseVersion };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(Boolean(localDraft));
  // the draft saves still on their way, and whether the draft is being discarded (then nothing is saved again)
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  // one save at a time: each says which draft it is made on top of, and two at once would name the same one. A save
  // with no answer holds the next ones back only so long
  const inTurn = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const before = Promise.race([saving.current, new Promise((done) => setTimeout(done, PUBLISH_WAITS_MS))]);
    const run = before.then(job);
    saving.current = Promise.allSettled([saving.current, run]);
    return run;
  }, []);
  const discarding = useRef(false);

  // text typed, or left unsent, while the server was out of reach: sending it later is worth saying
  const unreached = useRef(Boolean(localDraft?.offline));
  const keepLocal = useCallback(() => {
    const { content, title, baseVersion } = latest.current;
    unreached.current ||= !navigator.onLine;
    writeLocalDraft(page.id, { content, title, baseVersion, draftAt: draftAt.current, offline: unreached.current });
  }, [page.id]);

  // a copy typed here that the saved draft passed is kept aside: offered here too, not only on the reading view
  const [aside, setAside] = useState(() => leftDraftId(page.id));
  const asideCopy = aside ? readLocalDraft(aside) : null;

  /** Take the editor's text as it is now (the editor reports edits after a short debounce). */
  const settle = useCallback((doc: RichDoc) => {
    if (JSON.stringify(doc) === JSON.stringify(latest.current.content)) return false;
    const md = docToMarkdown(doc);
    latest.current = { ...latest.current, content: doc, markdown: md };
    setContent(doc);
    setMarkdown(md);
    return true;
  }, []);

  useEffect(() => {
    const down = () => {
      lapsed.current = true;
    };
    window.addEventListener('offline', down);
    return () => window.removeEventListener('offline', down);
  }, []);

  // a server that went away (a restart) is a lapse too, also for a window that had nothing to send meanwhile
  useEffect(() => {
    const stopHearing = onSSEDrop(() => {
      lapsed.current = true;
    });
    const stopListening = subscribeSSE(() => undefined);
    return () => {
      stopHearing();
      stopListening();
    };
  }, []);

  /**
   * The page as the server has it when its draft was saved by somebody else since this window last saved or read it,
   * else null. It asks the server only after a lapse, and throws when the server cannot be asked.
   */
  const savedElsewhere = useCallback(async () => {
    if (!lapsed.current) return null;
    const known = draftAt.current;
    const live = (await client.get<DocsPage>(`/docs/pages/${page.id}`)).data;
    // a save of this window ended while the server was asked: what came back may be older than that save
    if (draftAt.current !== known) return null;
    const theirs = live.draft;
    if (theirs && theirs.updatedAt !== draftAt.current) {
      const form = (doc: RichDoc) => JSON.stringify(canonicalDoc(doc));
      const saved = theirs.content ? form(theirs.content) : null;
      // the same words are no loss: a save of ours that arrived although its answer did not, say
      const same = [...unanswered.current, latest.current].some(
        (mine) => (!mine.title.trim() || mine.title.trim() === theirs.title) && form(mine.content) === saved,
      );
      if (!same) return live;
      draftAt.current = theirs.updatedAt;
    }
    lapsed.current = false;
    return null;
  }, [page.id]);

  /** Stop sending: the text stays in this browser until the person says which draft stands. */
  const hold = useCallback(
    (live: DocsPage) => {
      held.current = live;
      setElsewhere(live);
      if (dirty.current) keepLocal();
      setSaveState('dirty');
      setSync(null);
      // the bar says what is wrong now: no "Not saved" or "You are offline" beside it
      setFailures(0);
      setOnline(true);
    },
    [keepLocal, setOnline],
  );

  /** The server took `sent`: what is left to send, and what the screen says about it. */
  const saveSettled = useCallback(
    (sent: RichDoc, sentTitle: string, saved: unknown) => {
      // what the server cleaned out of HTML embeds is said on each embed ("Saved. N things were removed…")
      reportSavedEmbeds(sent, (saved as DocsPage | undefined)?.draft?.content);
      savedDoc.current = sent;
      savedTitle.current = sentTitle;
      unanswered.current = [];
      setSessionEnded(null);
      if (errorOfReach.current) {
        errorOfReach.current = false;
        setError(null);
      }
      // a change typed while this save was on its way is still to be sent
      dirty.current = latest.current.content !== sent || latest.current.title !== sentTitle;
      unreached.current = false;
      draftAt.current = (saved as DocsPage | undefined)?.draft?.updatedAt ?? draftAt.current;
      if (!dirty.current) clearLocalDraft(page.id);
      else keepLocal();
      setSavedAt(new Date());
      setSaveState(dirty.current ? 'dirty' : 'saved');
      setFailures(0);
      setTooLarge(null);
      setBytes(pageBytes(sent));
      setOnline(true);
    },
    [page.id, keepLocal, setOnline],
  );

  /** A save that failed: the draft stays in this browser, and the screen says why. */
  const saveFailed = useCallback(
    (err: unknown) => {
      // the server was out of reach, or a sign-in ran out: others may have saved by the time this window can
      if (isNoConnection(err) || isSessionEnded(err) || isGatewayError(err)) {
        lapsed.current = true;
        unreached.current = true;
      }
      keepLocal();
      setSaveState('error');
      setFailures((n) => n + 1);
      const d = docsErrorDetail(err);
      if (isSessionEnded(err)) {
        // signed out: the draft waits in this browser; the dialog says so once (F 38)
        setSessionEnded((cur) => cur ?? 'open');
      } else if (d?.code === 'too_large') {
        const size = pageBytes(latest.current.content);
        setTooLarge(size);
        setBytes(size);
        setDialog((cur) => cur ?? 'too-large');
      } else if (isNoConnection(err)) setOnline(false);
    },
    [keepLocal, setOnline],
  );

  /** Sends what is not saved yet, unless the draft was saved elsewhere. False when it could not be saved. */
  const sendDraft = useCallback(
    async function send(mayAskAgain: boolean): Promise<boolean> {
      if (!dirty.current || discarding.current || publishing.current) return true;
      if (held.current) {
        keepLocal();
        return false;
      }
      setSaveState('saving');
      try {
        const live = await savedElsewhere();
        // a discard or a publish may have started while the server was asked: nothing is sent after one
        if (discarding.current || publishing.current) return true;
        if (live || held.current) {
          if (live) hold(live);
          return false;
        }
        const { content: sent, title: sentTitle } = latest.current;
        unanswered.current = [...unanswered.current, { content: sent, title: sentTitle }].slice(-UNANSWERED_KEPT);
        const saved = await saveDraft.mutateAsync({
          pageId: page.id,
          content: sent,
          title: sentTitle,
          baseVersion: latest.current.baseVersion,
          baseDraftAt: draftAt.current,
        });
        saveSettled(sent, sentTitle, saved);
        return true;
      } catch (err) {
        if (mayAskAgain && isDraftChanged(err)) {
          // the draft moved on: read it, and either hold back or go on from it when it has this window's own words
          lapsed.current = true;
          return send(false);
        }
        saveFailed(err);
        return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page.id, keepLocal, savedElsewhere, hold, saveSettled, saveFailed],
  );

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    editor.current?.flushContent();
    return inTurn(() => sendDraft(true));
  }, [inTurn, sendDraft]);

  // "Retry now" of the offline banner: the banner goes only when the server answers. With an edit to save, the save
  // is the check; with nothing to save, flush() sends nothing, so the server's health is asked instead.
  const [checkingConnection, setCheckingConnection] = useState(false);
  const retryConnection = useCallback(async () => {
    editor.current?.flush();
    if (dirty.current) {
      if (await flush()) setOnline(true);
      return;
    }
    setCheckingConnection(true);
    try {
      const res = await fetch(`${resolveOrigin()}/health`, { cache: 'no-store' });
      if (res.ok) setOnline(true);
    } catch {
      /* still offline: the banner stays */
    } finally {
      setCheckingConnection(false);
    }
  }, [flush, setOnline]);

  const touch = useCallback(() => {
    dirty.current = true;
    setSaveState('dirty');
    keepLocal();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush, keepLocal]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // the AI (or "Remove citations") rewrites the whole page as Markdown: it goes through the editor, as an edit
  const replaceWithMarkdown = (md: string) => {
    userInput.current = true;
    const ed = editor.current?.getEditor();
    if (ed && !ed.isDestroyed) {
      // the editor's own reading drops a comment somebody wrote and leaves a picture inside its sentence: such a text
      // is read by the page reader first
      if (md.includes('<!--') || md.includes('!['))
        ed.commands.setContent(fitEditor(markdownToDoc(md)), { emitUpdate: true });
      else ed.commands.setContent(md, { contentType: 'markdown', emitUpdate: true } as never);
      const doc = editor.current?.flushContent();
      if (doc) settle(doc);
    } else settle(markdownToDoc(md));
    touch();
  };

  /** Puts the copy kept aside into the editor. What the editor shows is kept aside in its place, so both stay. */
  const takeAside = () => {
    const ed = editor.current?.getEditor();
    if (!aside || !asideCopy || !ed || ed.isDestroyed) return;
    const shownNow = editor.current?.flushContent();
    if (shownNow) settle(shownNow);
    keepLocal();
    setAsideLocalDraft(page.id);
    const mine = leftDraftId(page.id);
    // storage that is full or blocked keeps nothing: the text on the screen is not replaced then
    const stored = mine && mine !== aside ? readLocalDraft(mine) : null;
    if (JSON.stringify(stored?.content) !== JSON.stringify(latest.current.content)) {
      toast.error('Could not keep the text on the screen', 'Copy yours from the bar instead.');
      return;
    }
    userInput.current = true;
    ed.commands.setContent(fitEditor(asideCopy.content), { emitUpdate: true });
    const doc = editor.current?.flushContent();
    if (doc) settle(doc);
    latest.current = { ...latest.current, title: asideCopy.title };
    setTitle(asideCopy.title);
    clearLocalDraft(aside);
    setAside(leftDraftId(page.id));
    touch();
  };

  // a pending draft is saved when the screen goes away (e.g. another page is opened)
  useEffect(
    () => () => {
      if (dirty.current && !held.current) {
        const { content, title, baseVersion } = latest.current;
        void inTurn(async () => {
          // saved elsewhere meanwhile: not sent, the copy kept in this browser is offered on the reading view
          if (held.current || (await savedElsewhere())) return null;
          const baseDraftAt = draftAt.current;
          return saveDraft.mutateAsync({ pageId: page.id, content, title, baseVersion, baseDraftAt });
        }).then(
          // saved: a copy left in this browser would be offered later, and could write over newer words
          (saved) => {
            if (saved && JSON.stringify(readLocalDraft(page.id)?.content) === JSON.stringify(content))
              clearLocalDraft(page.id);
          },
          () => undefined,
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page.id],
  );

  useEffect(() => {
    // the editor reports typing a moment late: take the last keys first, so they are kept in this browser
    const keep = () => void editor.current?.flushContent();
    const warn = (e: BeforeUnloadEvent) => {
      keep();
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pagehide', keep);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', keep);
    };
  }, []);

  // find-in-page can replace text through the editor
  useEffect(() => {
    setActiveReplaceAdapter(createEditorReplaceAdapter(() => editor.current?.getEditor() ?? null));
    return () => setActiveReplaceAdapter(undefined);
  }, []);

  // a failed save is tried again every few seconds while the browser has a connection (C 15: "We keep trying")
  useEffect(() => {
    if (saveState !== 'error' || tooLarge != null || conflict || sync?.kind === 'merging' || sessionEnded)
      return undefined;
    if (!navigator.onLine) return undefined;
    const t = setTimeout(() => void flush(), failures < TRIES_BEFORE_NOT_SAVED ? RETRY_MS : RETRY_SLOW_MS);
    return () => clearTimeout(t);
  }, [saveState, failures, tooLarge, conflict, sync, flush, sessionEnded]);

  // signed out: try again whenever this window comes back to the front (after signing in in the other tab)
  useEffect(() => {
    if (!sessionEnded) return undefined;
    const again = () => {
      if (document.visibilityState === 'visible') void flush();
    };
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [sessionEnded, flush]);

  /** Put a page into the editor as an edit of its own (a merge, a choice, Undo): it is saved like typing. */
  const applyDoc = useCallback(
    (doc: RichDoc) => {
      userInput.current = true;
      settle(doc);
      touch();
    },
    [settle, touch],
  );

  /** Merge the draft with a newer version: joined by itself, or the blocks both changed are left to choose. */
  const joinNewer = useCallback(
    async (
      meta: { latestVersion: number; latestAuthor?: string | null; latestAt?: string | null },
      reason: 'online' | 'publish',
    ) => {
      const doc = editor.current?.flushContent() ?? latest.current.content;
      const rec = await reconcile(page.id, latest.current.baseVersion, meta.latestVersion, doc).catch(() => null);
      if (rec && rec.merge.conflicts.length === 0) {
        const merged = applyChoices(rec.merge, {}) as RichDoc;
        setBaseVersion(rec.theirs.version);
        latest.current = { ...latest.current, baseVersion: rec.theirs.version };
        applyDoc(merged);
        setConflict(null);
        setSync({ kind: 'joined', rec, doc: merged, reason });
        return;
      }
      setConflict({ ...meta, rec });
      setSync(rec && reason === 'online' ? { kind: 'same', rec } : null);
    },
    [page.id, applyDoc],
  );

  /**
   * Back online with nothing to send, but someone may have published meanwhile: say so and show it, never "no one
   * changed it". False when something was typed while the page was asked for, which is then joined like any other words
   * of this window.
   */
  const showPublished = useCallback(async () => {
    const live = (await client.get<DocsPage>(`/docs/pages/${page.id}`).catch(() => null))?.data;
    // what was typed while it was asked for reaches the page late: taken before anything can replace it
    editor.current?.flushContent();
    if (!live) return true;
    if (dirty.current) return false;
    if (live.version <= latest.current.baseVersion) {
      setSync((cur) => (cur && cur.kind !== 'synced' ? cur : { kind: 'synced' }));
      return true;
    }
    if (live.draft) {
      const meta = { latestVersion: live.version, latestAuthor: live.updatedBy, latestAt: live.updatedAt };
      await joinNewer(meta, 'online');
      return true;
    }
    settle(editableDoc(live));
    setTitle(live.title);
    latest.current = { ...latest.current, title: live.title, baseVersion: live.version };
    savedTitle.current = live.title;
    savedDoc.current = latest.current.content;
    setBaseVersion(live.version);
    setSync({ kind: 'newer', version: live.version, author: live.updatedBy });
    return true;
  }, [page.id, joinNewer, settle]);

  /**
   * Back online with changes queued: read the page, merge with what others published meanwhile, then save. `quiet`
   * sends without the "Back online" bar: a copy kept by a window that was never offline.
   */
  const syncBack = useCallback(
    async (quiet = false) => {
      editor.current?.flushContent();
      if (held.current) return;
      // asked before anything else: with nothing typed here, this window still shows the older draft
      const passed = await savedElsewhere().catch(() => null);
      if (passed) {
        hold(passed);
        return;
      }
      if (!dirty.current && (await showPublished())) return;
      if (!quiet) setSync({ kind: 'merging' });
      try {
        const live = (await client.get<DocsPage>(`/docs/pages/${page.id}`)).data;
        if (live.version > latest.current.baseVersion) {
          await joinNewer(
            { latestVersion: live.version, latestAuthor: live.updatedBy, latestAt: live.updatedAt },
            'online',
          );
          return;
        }
        setSync(null);
        if ((await flush()) && !quiet) setSync({ kind: 'synced' });
      } catch {
        setSync(null);
        setSaveState('error');
      }
    },
    [page.id, joinNewer, flush, savedElsewhere, hold, showPublished],
  );

  // reconnect (and opening a page whose changes were kept in this browser): send what is queued
  const syncRef = useRef(syncBack);
  syncRef.current = syncBack;
  useEffect(() => {
    // syncBack takes the editor's last keystrokes first: they may not have reached the screen yet
    if (!justBack) return;
    clearJustBack();
    void syncRef.current();
  }, [justBack, clearJustBack]);
  useEffect(() => {
    if (localDraft && navigator.onLine) void syncRef.current(!localDraft.offline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Publishes over the draft this window knows. Null when the draft was saved elsewhere: that is shown instead. */
  async function publishOver(args: Parameters<typeof publish.mutateAsync>[0]): Promise<DocsPage | null> {
    const send = () => publish.mutateAsync({ ...args, baseDraftAt: draftAt.current });
    try {
      return await send();
    } catch (err) {
      if (!isDraftChanged(err)) throw err;
      lapsed.current = true;
      const theirs = await savedElsewhere();
      if (!theirs) return send();
      setPublishOpen(false);
      hold(theirs);
      return null;
    }
  }

  /** What the screen says, and does, when a publish on top of version `base` did not go through. */
  function publishRefused(err: unknown, base: number) {
    const d = docsErrorDetail(err);
    if (d?.code === 'conflict') {
      setPublishOpen(false);
      const meta = { latestVersion: d.latestVersion ?? base + 1, latestAuthor: d.latestAuthor, latestAt: d.latestAt };
      // shown at once; the block-by-block merge fills in when the versions are read
      setConflict(meta);
      void joinNewer(meta, 'publish');
    } else if (isSessionEnded(err)) {
      setPublishOpen(false);
      setSessionEnded('open');
    } else {
      setError(d?.message ?? extractError(err));
      errorOfReach.current = isNoConnection(err) || isGatewayError(err);
      if (isNoConnection(err)) setOnline(false);
    }
  }

  async function doPublish(note: string, notify: boolean, base = baseVersion, override?: RichDoc) {
    setError(null);
    errorOfReach.current = false;
    if (!title.trim()) {
      setError('Give the page a title before publishing.');
      return;
    }
    if (publishing.current) return;
    const doc = override ?? editor.current?.flushContent() ?? latest.current.content;
    publishing.current = true;
    setSending(true);
    let published = false;
    try {
      // publishing would take the place of a draft saved elsewhere too
      const passed = held.current ?? (await savedElsewhere());
      if (passed) {
        setPublishOpen(false);
        hold(passed);
        return;
      }
      // a draft save that arrived after the publish would leave a draft behind: none is started (see flush), and the one
      // on its way is waited for, though not for ever
      if (timer.current) clearTimeout(timer.current);
      await Promise.race([saving.current, new Promise((done) => setTimeout(done, PUBLISH_WAITS_MS))]);
      const updated = await publishOver({
        pageId: page.id,
        baseVersion: base,
        note: note.trim() || undefined,
        content: doc,
        title: title.trim(),
        notify,
      });
      if (!updated) return;
      published = true;
      if (timer.current) clearTimeout(timer.current);
      dirty.current = false;
      clearLocalDraft(page.id);
      setPublishOpen(false);
      setConflict(null);
      markSeen(page.id, updated.version);
      toast.success(`Published v${updated.version}`, updated.title);
      onExit(updated);
    } catch (err) {
      publishRefused(err, base);
    } finally {
      publishing.current = false;
      setSending(false);
      // not published: what is not saved yet goes on being saved
      if (!published && dirty.current && !held.current) timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
    }
  }

  /** The draft saved elsewhere stands: what was typed here waits on the reading view. */
  function keepSaved() {
    editor.current?.flushContent();
    if (dirty.current) {
      keepLocal();
      // storage that is full or blocked keeps nothing: the text stays on the screen then
      if (JSON.stringify(readLocalDraft(page.id)?.content) !== JSON.stringify(latest.current.content)) {
        toast.error('Could not keep your text', 'Copy it before you leave this page.');
        return;
      }
      setAsideLocalDraft(page.id);
      dirty.current = false;
    }
    if (timer.current) clearTimeout(timer.current);
    // not awaited: a connection that drops again must not hold the person here
    void queryClient.invalidateQueries({ queryKey: ['docs'] });
    onExit();
  }

  /** What was typed here replaces the draft saved elsewhere, as the person asked. */
  function replaceSaved() {
    // read again before sending: a draft saved once more since then is asked about again
    draftAt.current = held.current?.draft?.updatedAt ?? draftAt.current;
    lapsed.current = true;
    held.current = null;
    setElsewhere(null);
    dirty.current = true;
    void flush();
  }

  async function doDiscard() {
    // a save that reaches the server after the delete would bring the draft back: send no more, wait for the rest
    discarding.current = true;
    if (timer.current) clearTimeout(timer.current);
    try {
      await saving.current;
      // a draft saved elsewhere is not this window's to delete: only what was typed here goes, also from the publish
      // conflict's Reload. The server is asked whether or not the connection lapsed: another window that stayed online
      // may have saved since
      lapsed.current = true;
      const passed = held.current ?? (await savedElsewhere());
      if (passed) {
        dirty.current = false;
        clearLocalDraft(page.id);
        setDiscardOpen(false);
        toast.success('Your text was discarded', 'The draft saved elsewhere was kept.');
        void queryClient.invalidateQueries({ queryKey: ['docs'] });
        onExit();
        return;
      }
      await discard.mutateAsync(page.id);
      dirty.current = false;
      clearLocalDraft(page.id);
      setDiscardOpen(false);
      // Reload has no dialog of its own: it says what it did
      if (conflict) toast.success('Your text was discarded', 'The published version is shown.');
      onExit();
    } catch (err) {
      discarding.current = false;
      setError(extractError(err));
      errorOfReach.current = isNoConnection(err) || isGatewayError(err);
      setDiscardOpen(false);
      // nothing was discarded: what was typed goes on being saved
      if (isNoConnection(err)) lapsed.current = true;
      if (dirty.current) {
        keepLocal();
        setSaveState('error');
      }
    }
  }

  // lines this edit changed against the version it started from (the conflict banner quotes it)
  const ownLines = conflict
    ? (() => {
        const d = lineDiffCounts(baseMarkdown, markdown);
        return d.added + d.removed;
      })()
    : undefined;

  /**
   * The server wrote the draft itself (ticket keys put into its lines, or taken out again): the editor shows it and
   * sends nothing back. With the draft gone (Undo, when there was none before) it shows the published page. `gone`
   * names the tickets that Undo deleted.
   */
  const takeServerDraft = (gone: string[] = []) =>
    void inTurn(async () => {
      const live = (await client.get<DocsPage>(`/docs/pages/${page.id}`)).data;
      // what was typed in the moment the editor has not reported yet counts too
      editor.current?.flushContent();
      if (dirty.current || held.current) {
        // the text on the screen stays, less the deleted tickets' keys; it goes on top of the draft Undo put back
        if (gone.length === 0) return;
        draftAt.current = live.draft?.updatedAt ?? null;
        userInput.current = true;
        dropTicketChips(editor.current?.getEditor(), gone);
        editor.current?.flushContent();
        return;
      }
      const shown = editableDoc(live);
      settle(shown);
      savedDoc.current = shown;
      draftAt.current = live.draft?.updatedAt ?? null;
      setSavedAt(live.draft ? new Date(live.draft.updatedAt) : null);
    }).catch(() => undefined);

  const openPublish = () => {
    if (conflict || elsewhere || !online || sync?.kind === 'merging') return;
    void flush().then(async () => {
      if (held.current) return;
      // comments whose text the edits removed would be orphaned: warn first
      try {
        const res = await previewOrphans(page.id, editor.current?.flush() ?? latest.current.markdown);
        if (res.count > 0) {
          setOrphans(res.orphaned);
          return;
        }
      } catch {
        /* the warning is a courtesy: publishing still works without it */
      }
      setPublishOpen(true);
    });
  };

  // From the first keystroke until the autosave lands the draft is not up to date: "Saving…" (design/docs-editor A).
  // A keystroke that changed nothing never reaches touch(): settle the label again.
  useEffect(() => {
    if (saveState !== 'dirty') return;
    const t = setTimeout(() => {
      if (!dirty.current) setSaveState('saved');
    }, AUTOSAVE_MS + 1500);
    return () => clearTimeout(t);
  }, [saveState]);

  // Cmd/Ctrl+S saves the draft now, Cmd/Ctrl+Enter opens Publish.
  // Captured before the editor sees the key (Mod-Enter would otherwise leave a code block or add a break).
  const keys = useRef({ openPublish, flush, blocked: false });
  keys.current = {
    openPublish,
    flush,
    blocked: publishOpen || discardOpen || Boolean(orphans) || Boolean(compose),
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
      const k = e.key.toLowerCase();
      const act = k === 's' && !e.shiftKey ? 'save' : k === 'enter' && !e.shiftKey ? 'publish' : null;
      if (!act) return;
      e.preventDefault();
      if (keys.current.blocked) return;
      e.stopPropagation();
      if (act === 'save') void keys.current.flush();
      else keys.current.openPublish();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  function togglePreview() {
    setMore(false);
    setPreview((cur) => (cur ? null : (editor.current?.flushContent() ?? latest.current.content)));
  }

  // the readability check (J 74): what may be hard to read, checked as the page changes; it never blocks Publish
  const pageHex = (lookVars(look, layout) as Record<string, string>)['--dp-page'] ?? '#FFFFFF';
  const readIssues = useMemo(() => readabilityIssues(content, pageHex), [content, pageHex]);
  const [readOpen, setReadOpen] = useState(false);

  // what waits in this browser: the blocks that differ from the draft the server has, and the title
  const queued = !online || saveState === 'error';
  const waitingBlocks = useMemo(
    () => (queued ? changedBlocks(canonicalDoc(savedDoc.current), canonicalDoc(content)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queued, content, savedAt],
  );
  const titleChanged = queued && title !== savedTitle.current;
  // pictures that wait to upload, and the page's other writes kept in this browser (highlights…)
  useSyncExternalStore(subscribeUploads, uploadsVersion);
  const upWaiting = waitingUploads();
  const writes = useQueuedWrites(page.id);
  const writeRows = Object.entries(
    writes.reduce<Record<string, number>>((m, w) => ({ ...m, [w.label]: (m[w.label] ?? 0) + 1 }), {}),
  ).map(([label, count]) => ({ label, count }));
  const waiting =
    Math.max(waitingBlocks.length + (titleChanged ? 1 : 0), dirty.current ? 1 : 0) + upWaiting.length + writes.length;

  const saveView: SaveView =
    conflict || elsewhere
      ? { kind: 'paused' }
      : sync?.kind === 'merging'
        ? { kind: 'merging' }
        : !online
          ? { kind: 'offline', waiting }
          : // a retry on its way does not hide "Not saved" (the bar would jump away under the pointer)
            saveState !== 'saved' && (failures >= TRIES_BEFORE_NOT_SAVED || tooLarge != null || sessionEnded)
            ? { kind: 'error' }
            : saveState === 'saved'
              ? { kind: 'saved', at: savedAt }
              : { kind: 'saving' };
  const notSaved = saveView.kind === 'error';
  const retryNow = () => {
    setFailures(0);
    void retryConnection();
  };

  const readButton =
    readIssues.length > 0 && !phone ? (
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className="dst-read-btn"
          data-testid="readability-button"
          aria-expanded={readOpen}
          onClick={() => setReadOpen((v) => !v)}
        >
          <StIcon name="eye" size={12} sw={2} />
          {readIssues.length} to look at
        </button>
        {readOpen && (
          <ReadabilityCheck
            issues={readIssues}
            pageHex={pageHex}
            onFix={(x) => {
              if (!x.suggestion) return;
              applyDoc(
                fixColour(editor.current?.flushContent() ?? latest.current.content, x.blockId, x.hex, x.suggestion),
              );
            }}
            onAdd={(x) => {
              setReadOpen(false);
              goToBlock(x.blockId);
            }}
            onClose={() => setReadOpen(false)}
          />
        )}
      </span>
    ) : null;

  const saveStatus = (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {readButton}
      <SaveStatus
        view={saveView}
        compact={phone}
        onRetry={retryNow}
        onOpenWaiting={() => setWaitingOpen((v) => !v)}
        waitingOpen={waitingOpen}
      />
      {waitingOpen && !online && !phone && (
        <WaitingList
          total={waiting}
          rows={waitingRows(waitingBlocks)}
          titleChanged={titleChanged}
          uploads={upWaiting.map((u) => ({ name: u.name, size: fmtSize(u.size) }))}
          writes={writeRows}
          onRetry={retryNow}
          onClose={() => setWaitingOpen(false)}
        />
      )}
    </span>
  );
  const goToBlock = (id: string) => {
    setDialog(null);
    setSpaceOpen(false);
    window.requestAnimationFrame(() => {
      const root = editor.current?.getRoot();
      const el = root?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`);
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    });
  };
  const keepMineNow = () => {
    const c = conflict;
    if (!c) return;
    setDialog(null);
    if (!c.rec) {
      void doPublish('', false, c.latestVersion);
      return;
    }
    const all = Object.fromEntries(c.rec.merge.conflicts.map((x) => [x.id, 'mine' as BlockChoice]));
    const merged = applyChoices(c.rec.merge, all) as RichDoc;
    applyDoc(merged);
    void doPublish('', false, c.latestVersion, merged);
  };
  const applyChosen = (choices: Record<string, BlockChoice>) => {
    const c = conflict;
    if (!c?.rec) return;
    const before = { doc: latest.current.content, base: latest.current.baseVersion, conflict: c };
    const merged = applyChoices(c.rec.merge, choices) as RichDoc;
    setBaseVersion(c.rec.theirs.version);
    latest.current = { ...latest.current, baseVersion: c.rec.theirs.version };
    applyDoc(merged);
    setConflict(null);
    setSync(null);
    setDialog(null);
    setJoinedToast({
      version: c.rec.theirs.version,
      undo: () => {
        setBaseVersion(before.base);
        latest.current = { ...latest.current, baseVersion: before.base };
        applyDoc(before.doc);
        setConflict(before.conflict);
      },
    });
  };
  const dismissSync = useCallback(() => setSync(null), []);
  // signing in happens in a new tab, so this page and its kept changes stay as they are (F 38)
  const signInAgain = () => {
    window.open(window.location.href, '_blank', 'noopener');
    setSessionEnded('later');
  };
  const copyText = () => {
    const text = docToText(editor.current?.flushContent() ?? latest.current.content);
    void navigator.clipboard?.writeText(text).then(
      () => toast.success('Text copied', title || page.title),
      () => toast.error('Could not copy the text', 'Use Keep a copy to download it instead.'),
    );
  };
  const sizeWarn = !tooLarge && !sizeHidden && bytes >= PAGE_SIZE_LIMIT * PAGE_SIZE_WARN;

  return (
    <div
      className={`docs-root dk-edit-${layout}`}
      data-testid="docs-edit-screen"
      data-layout={layout}
      style={
        {
          flex: 1,
          minWidth: 0,
          display: 'flex',
          minHeight: 0,
          background: '#FFFFFF',
          '--dk-kb': `${keyboard}px`,
        } as CSSProperties
      }
    >
      {rail}
      <div
        className="dk-find-push"
        style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}
      >
        {phone ? (
          <header className="dk-edit-head dk-edit-head-phone" data-testid="edit-header">
            <button
              type="button"
              className="dk-icobtn dk-bar-ico"
              aria-label="Back to the page"
              data-testid="edit-back"
              // the draft stays: save what is typed, then leave as moving to another page does
              onClick={() => void flush().finally(() => onExit())}
            >
              <Icon name="chevronRight" size={20} strokeWidth={1.8} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1, paddingLeft: 2 }}>
              <span className="dk-edit-title">{title || 'Untitled'}</span>
              <span className="dk-edit-sub">
                <span className="dk-edit-sub-dot" aria-hidden="true" />
                <span>Draft</span>
                <span aria-hidden="true" style={{ color: '#C7D2CB' }}>
                  ·
                </span>
                {saveStatus}
              </span>
            </div>
            <button
              type="button"
              className="dk-icobtn dk-bar-ico"
              aria-label={preview ? 'Back to editing' : 'Preview'}
              aria-pressed={!!preview}
              data-testid="preview-toggle-head"
              onClick={togglePreview}
            >
              <Icon name="eye" size={20} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="st-btn st-btn-primary"
              style={{ height: 40, boxSizing: 'border-box', margin: '0 2px' }}
              disabled={Boolean(conflict) || Boolean(elsewhere) || !online || sync?.kind === 'merging'}
              onClick={openPublish}
              data-testid="publish"
            >
              Publish
            </button>
            <button
              type="button"
              className="dk-icobtn dk-bar-ico"
              aria-label="More"
              aria-expanded={more}
              data-testid="edit-more"
              onClick={() => setMore(true)}
            >
              <Icon name="more" size={18} strokeWidth={1.8} />
            </button>
          </header>
        ) : (
          <header
            className="dk-edit-head"
            data-layout={layout}
            data-testid="edit-header"
            style={{
              display: 'flex',
              alignItems: 'center',
              // the buttons go to a second line rather than off the screen (the AI stream controls are wide)
              flexWrap: 'wrap',
              columnGap: 12,
              rowGap: 6,
              minHeight: 56,
              boxSizing: 'border-box',
              padding: '8px 20px',
              borderBottom: '1px solid #F0F3F1',
              background: '#FFFFFF',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 260px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, overflow: 'hidden' }}>
                <Icon name="folder" size={14} strokeWidth={1.7} style={{ color: '#7A8A80', flexShrink: 0 }} />
                {projectName && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}>
                    <span style={{ fontSize: 13, color: '#5B6B60' }}>{projectName}</span>
                    <Icon name="i05" size={11} strokeWidth={2} style={{ color: '#9AA8A0' }} />
                  </span>
                )}
                {page.path.map((p) => (
                  <span
                    key={p.id}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}
                  >
                    <span style={{ fontSize: 13, color: '#5B6B60' }}>{p.title}</span>
                    <Icon name="i05" size={11} strokeWidth={2} style={{ color: '#9AA8A0' }} />
                  </span>
                ))}
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: '#1E2A22',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {title || 'Untitled'}
                </span>
              </div>
              <span
                className="mc-chip"
                style={{
                  flexShrink: 0,
                  height: 24,
                  padding: '0 10px',
                  fontSize: 11.5,
                  background: '#FDF3E3',
                  color: '#8A5A00',
                }}
              >
                <span className="mc-dot" style={{ width: 6, height: 6, background: '#8A5A00' }} />
                {page.version === 0 ? 'Draft' : `Draft · based on v${baseVersion}`}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'flex-end',
                columnGap: 12,
                rowGap: 6,
                marginLeft: 'auto',
              }}
            >
              {saveStatus}
              {!phone && online && <StreamPill targetKind="doc" targetId={page.id} />}
              <button
                type="button"
                className="st-btn"
                aria-pressed={cc.open}
                data-testid="comments-button"
                title={`${commentsData?.counts.all ?? 0} inline · ${commentsData?.counts.page ?? 0} on the page`}
                onClick={() => cc.setOpen((v) => !v)}
              >
                <Icon name="comment" size={13} strokeWidth={1.9} />
                Comments
                <span className="dc-btn-count" data-testid="comments-count">
                  {commentTotal}
                </span>
              </button>
              <button
                type="button"
                className="st-btn"
                aria-pressed={linksOpen}
                data-testid="check-links"
                onClick={() => setLinksOpen((v) => !v)}
              >
                <Icon name="link" size={13} strokeWidth={1.9} />
                Check links
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  className="dk-icobtn dk-bar-ico"
                  aria-label="Page settings"
                  title="Page settings"
                  data-testid="edit-page-settings"
                  onClick={onOpenSettings}
                >
                  <Icon name="i42" size={16} strokeWidth={1.8} />
                </button>
              )}
              <button
                type="button"
                className="st-btn"
                aria-pressed={!!preview}
                data-testid="preview-toggle"
                onClick={togglePreview}
              >
                <Icon name="eye" size={13} strokeWidth={1.9} />
                Preview
              </button>
              <button
                type="button"
                className="st-btn st-btn-danger-outline"
                onClick={() => setDiscardOpen(true)}
                data-testid="discard"
              >
                Discard
              </button>
              <button
                type="button"
                className="st-btn st-btn-primary"
                disabled={Boolean(conflict) || Boolean(elsewhere) || !online || sync?.kind === 'merging'}
                onClick={openPublish}
                data-testid="publish"
              >
                <Icon name="i46" size={13} />
                Publish
              </button>
            </div>
          </header>
        )}

        <StateBars phone={phone}>
          {conflict && sync?.kind !== 'same' && (
            <ConflictBanner
              pageId={page.id}
              baseVersion={baseVersion}
              latestVersion={conflict.latestVersion}
              latestAuthor={conflict.latestAuthor ?? conflict.rec?.theirs.author}
              latestAt={conflict.latestAt ?? conflict.rec?.theirs.at}
              ownLines={ownLines}
              busy={sending}
              needChoice={conflict.rec?.merge.conflicts.length}
              onChoose={conflict.rec ? () => setDialog('choose') : undefined}
              onKeepMine={() => (conflict.rec ? setDialog('keep-mine') : keepMineNow())}
              onReload={() => void doDiscard()}
              phone={phone}
            />
          )}
          {!online && <OfflineBanner phone={phone} onRetry={retryNow} checking={checkingConnection} />}
          {elsewhere && (
            <StateBar
              tone="amber"
              icon="warn"
              role="alert"
              testId="draft-elsewhere-bar"
              title="This draft was saved somewhere else"
              text="It was saved after this window last read it. Nothing typed here has been sent over it."
              actions={
                <>
                  <button type="button" className="st-btn st-btn-sm st-btn-primary" onClick={keepSaved}>
                    Keep the saved draft
                  </button>
                  <button type="button" className="st-btn st-btn-sm" onClick={replaceSaved}>
                    Replace it with mine
                  </button>
                </>
              }
            />
          )}
          {online && sessionEnded && (
            <StateBar
              tone="amber"
              icon="warn"
              role="alert"
              testId="session-ended-bar"
              title="Your session ended"
              text="Your changes are kept in this browser and saved when you sign in again."
              actions={
                <button type="button" className="st-btn st-btn-sm st-btn-primary" onClick={signInAgain}>
                  <StIcon name="person" size={13} sw={2} />
                  Sign in again
                </button>
              }
            />
          )}
          {online && notSaved && tooLarge == null && !sessionEnded && (
            <StateBar
              tone="red"
              icon="warn"
              role="alert"
              testId="save-failed-bar"
              title="Couldn't save your changes"
              text={
                phone
                  ? 'Your text is still here and a copy is kept in this browser.'
                  : 'Your text is still here, and a copy is kept in this browser. We keep trying every few seconds.'
              }
              actions={
                <>
                  <button type="button" className="st-btn st-btn-sm st-btn-primary" onClick={retryNow}>
                    <StIcon name="retry" size={13} sw={2} />
                    Retry now
                  </button>
                  {!phone && (
                    <button type="button" className="st-btn st-btn-sm" onClick={() => setDialog('keep-copy')}>
                      <StIcon name="download" size={13} sw={2} />
                      Keep a copy
                    </button>
                  )}
                </>
              }
            />
          )}
          {online && tooLarge != null && (
            <StateBar
              tone="red"
              icon="storage"
              role="alert"
              testId="too-large-bar"
              title="This page is too large to save"
              text="Your text is kept in this browser. Make the page smaller and it saves by itself."
              actions={
                <button type="button" className="st-btn st-btn-sm st-btn-primary" onClick={() => setSpaceOpen(true)}>
                  See what takes space
                </button>
              }
            />
          )}
          {online && sync && (
            <BackOnlineBanner
              state={sync.kind}
              {...bannerFacts(sync)}
              onReview={() => setDialog('merged')}
              onChoose={() => setDialog('choose')}
              onDismiss={dismissSync}
            />
          )}
          {sizeWarn && (
            <SizeWarningBar bytes={bytes} onShow={() => setSpaceOpen(true)} onClose={() => setSizeHidden(true)} />
          )}
          {spaceOpen && (
            <div style={{ position: 'relative', height: 0 }}>
              <SpaceList doc={content} onShow={goToBlock} onClose={() => setSpaceOpen(false)} />
            </div>
          )}
        </StateBars>
        {aside && asideCopy && (docToMarkdown(asideCopy.content) !== markdown || asideCopy.title !== title) && (
          <PageDraftOffer
            draft={{ text: docToMarkdown(asideCopy.content), base: '' }}
            pageChanged={false}
            readOnly={false}
            words={{
              title: 'Another version of your text is kept here.',
              hint: `The editor shows the saved draft. Putting yours back keeps that one here, so you can swap again.${
                asideCopy.title === title ? '' : ` The title you typed: “${asideCopy.title}”.`
              }`,
              use: 'Put it in the editor',
            }}
            onUse={takeAside}
            onDiscard={() => {
              clearLocalDraft(aside);
              setAside(leftDraftId(page.id));
            }}
          />
        )}
        <HeadingRenameNote pageId={page.id} published={page.headings} markdown={markdown} />
        {docsAiOn && page.draft?.aiSource && (
          <div style={{ padding: '8px 24px', borderBottom: '1px solid #E3E8E5' }}>
            <AiDraftChip source={page.draft.aiSource} />
          </div>
        )}
        {error && !publishOpen && (
          <div role="alert" style={{ padding: '8px 24px', background: '#FBE7E4', color: '#A5321E', fontSize: 12.5 }}>
            {error}
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <div
            style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}
            {...ideaPlace({ source: 'doc', id: page.id, label: page.title, projectId })}
          >
            <EditorTeamHost page={page} projectId={projectId} layout={layout} onOpenTicket={onOpenTicket}>
              <DocsEditor
                ref={editor}
                projectId={projectId}
                content={content}
                nodes={nodes}
                currentPageId={page.id}
                pageTitle={title}
                onOpenPage={onOpenPage}
                onOpenTicket={onOpenTicket}
                onContentChange={(doc) => {
                  if (!settle(doc)) return;
                  // a change the editor makes on its own right after loading (block ids) is not an edit
                  if (!userInput.current && Date.now() - mountedAt.current < 2500 && !dirty.current) return;
                  touch();
                }}
                comments={
                  canComment
                    ? { threads: highlightThreads, activeId: cc.activeId, onSelect: cc.activate, onPick }
                    : undefined
                }
                sharedHighlights={sharedHl.items}
                onBlur={() => void flush()}
                onUserInput={() => {
                  userInput.current = true;
                  // the editor reports changes after a short debounce: flag the draft as behind right away
                  setSaveState((s) => (s === 'saved' ? 'dirty' : s));
                }}
                inlineAi={{ surface: 'doc', projectId }}
                ai={{
                  onAsk: () => setAiMenu((v) => !v),
                  onSlash: (id) => setAiCommand((c) => ({ id, n: (c?.n ?? 0) + 1 })),
                  docsAi: docsAiOn,
                  onSelection: (action, text) => {
                    assist?.ask({ scope: 'doc', docId: page.id, text: docPrompt(action, text) });
                  },
                }}
                surface={surface}
                toolbarVariant={phone ? 'bottom' : layout === 'tablet' ? 'strip' : 'top'}
                hidden={!!preview}
                // "On this page" beside the text only on a desktop, for a page that has it and is not Wide or Full
                toc={layout !== 'desktop' || isWidePage(look) || !look.editorOutline ? null : undefined}
                focusStatus={
                  saveView.kind === 'saved'
                    ? 'Saved'
                    : saveView.kind === 'saving'
                      ? 'Saving…'
                      : saveView.kind === 'error'
                        ? 'Not saved'
                        : saveView.kind === 'offline'
                          ? 'Offline'
                          : undefined
                }
                header={
                  <div className="dk-edit-titlebox">
                    <PageHeader
                      look={look}
                      fallbackEyebrow={page.path[page.path.length - 1]?.title}
                      title={
                        <input
                          aria-label="Page title"
                          placeholder="Page title"
                          value={title}
                          className={`${titleClass(look)} dk-title-input`}
                          onChange={(e) => {
                            setTitle(e.target.value);
                            touch();
                          }}
                        />
                      }
                    />
                    <DocsAi
                      projectId={projectId}
                      pageId={page.id}
                      pageTitle={title}
                      menuOpen={aiMenu}
                      setMenuOpen={setAiMenu}
                      command={aiCommand}
                      // saved first: the ticket keys go into the lines of the saved draft
                      onCreateTickets={(selection) => void flush().then(() => setTicketsFrom(selection))}
                      ed={{
                        getEditor: () => editor.current?.getEditor() ?? null,
                        getMarkdown: () => editor.current?.flush() ?? latest.current.markdown,
                        setMarkdown: replaceWithMarkdown,
                      }}
                    />
                    {sharedHl.strip}
                  </div>
                }
              />
            </EditorTeamHost>
            {preview && (
              <div
                className={`dk-page-scroll ${surface.className}`}
                style={{ flex: 1, minHeight: 0, overflowY: 'auto', ...surface.style }}
                data-testid="editor-preview"
              >
                <div className="dk-preview-note" role="status">
                  <Icon name="eye" size={14} strokeWidth={1.9} />
                  Preview: the page as readers will see it once it is published.
                  <button type="button" className="st-btn st-btn-sm" onClick={togglePreview}>
                    Back to editing
                  </button>
                </div>
                <div className="dk-doc-col">
                  <PageHeader
                    look={look}
                    fallbackEyebrow={page.path[page.path.length - 1]?.title}
                    title={<h1 className={titleClass(look)}>{title || 'Untitled'}</h1>}
                  />
                  <div className="dk-doc-rule" />
                  <RichDocView
                    doc={preview}
                    projectId={projectId}
                    projectName={projectName}
                    onOpenPage={onOpenPage}
                    onOpenTicket={onOpenTicket}
                  />
                </div>
              </div>
            )}
          </div>
          {docsAiOn && page.draft?.aiSource && (
            <AiDraftPanel
              source={page.draft.aiSource}
              markdown={markdown}
              onGoTo={(text) => goToText(editor.current?.getEditor() ?? null, text)}
              onStripCitations={() => replaceWithMarkdown(stripCitations(editor.current?.flush() ?? markdown))}
            />
          )}
          {cc.open && layout === 'desktop' && (
            <CommentsPanel
              pageId={page.id}
              projectId={projectId}
              version={page.version}
              data={commentsData}
              loading={cc.query.isLoading}
              error={cc.query.isError}
              onRetry={() => void cc.query.refetch()}
              actions={cc.actions}
              tab={cc.tab}
              onTab={cc.setTab}
              activeId={cc.activeId}
              onActivate={cc.activate}
              reattachId={cc.reattachId}
              onReattach={cc.setReattachId}
              onClose={() => cc.setOpen(false)}
            />
          )}
          {cc.open && layout !== 'desktop' && (
            <DocsDrawer
              side="right"
              width={420}
              label="Comments"
              onClose={() => cc.setOpen(false)}
              testId="comments-drawer"
            >
              <CommentsPanel
                pageId={page.id}
                projectId={projectId}
                version={page.version}
                data={commentsData}
                loading={cc.query.isLoading}
                error={cc.query.isError}
                onRetry={() => void cc.query.refetch()}
                actions={cc.actions}
                tab={cc.tab}
                onTab={cc.setTab}
                activeId={cc.activeId}
                onActivate={cc.activate}
                reattachId={cc.reattachId}
                onReattach={cc.setReattachId}
                onClose={() => cc.setOpen(false)}
              />
            </DocsDrawer>
          )}
        </div>
        <EditorRootBridge editor={editor} onEditorRoot={onEditorRoot} />
      </div>

      {linksOpen && (
        <LinkCheckerPanel
          getEditor={() => editor.current?.getEditor() ?? null}
          projectId={projectId}
          nodes={nodes}
          onClose={() => setLinksOpen(false)}
        />
      )}
      {more && (
        <BottomSheet label="Page" onClose={() => setMore(false)} testId="edit-more-sheet">
          <div className="dk-menu-sheet" role="menu" aria-label="Page">
            <button
              type="button"
              role="menuitem"
              className="dk-mi"
              onClick={togglePreview}
              data-testid="preview-toggle"
            >
              <Icon name="eye" size={15} strokeWidth={1.8} />
              <span>{preview ? 'Back to editing' : 'Preview'}</span>
            </button>
            {onOpenSettings && (
              <button
                type="button"
                role="menuitem"
                className="dk-mi"
                onClick={() => {
                  setMore(false);
                  onOpenSettings();
                }}
              >
                <Icon name="i42" size={15} strokeWidth={1.8} />
                <span>Page settings…</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="dk-mi"
              data-testid="comments-button"
              onClick={() => {
                setMore(false);
                cc.setOpen(true);
              }}
            >
              <Icon name="comment" size={15} strokeWidth={1.8} />
              <span>Comments</span>
              <span className="dc-btn-count" style={{ marginLeft: 'auto' }}>
                {commentTotal}
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="dk-mi"
              style={{ color: '#C4432A' }}
              data-testid="discard"
              onClick={() => {
                setMore(false);
                setDiscardOpen(true);
              }}
            >
              <Icon name="i12" size={15} strokeWidth={1.8} />
              <span>Discard draft</span>
            </button>
          </div>
        </BottomSheet>
      )}
      {ticketsFrom !== null && (
        <CreateTicketsDialog
          projectId={projectId}
          page={page}
          selection={ticketsFrom || undefined}
          onClose={() => setTicketsFrom(null)}
          onOpenTicket={onOpenTicket}
          onDraftChanged={takeServerDraft}
        />
      )}
      {publishOpen && (
        <PublishDialog
          projectId={projectId}
          pageId={page.id}
          onGoToMarker={(text) => {
            setPublishOpen(false);
            window.setTimeout(() => goToText(editor.current?.getEditor() ?? null, text), 60);
          }}
          pageTitle={title || page.title}
          fromVersion={baseVersion}
          baseMarkdown={baseMarkdown}
          draftMarkdown={editor.current?.flush() ?? markdown}
          publishing={sending}
          error={error}
          onClose={() => !publishing.current && setPublishOpen(false)}
          onReview={() => {
            setPublishOpen(false);
            toast.info('Review changes', 'Open Page history to compare your draft with the published version.');
          }}
          onPublish={(note, notify) => void doPublish(note, notify)}
        />
      )}
      {orphans && (
        <OrphanWarning
          count={orphans.length}
          quotes={orphans.map((o) => o.quote)}
          onClose={() => setOrphans(null)}
          onReview={() => {
            setOrphans(null);
            cc.setTab('open');
            cc.setOpen(true);
          }}
          onPublish={() => {
            setOrphans(null);
            setPublishOpen(true);
          }}
        />
      )}
      {compose && (
        <ComposePopover
          pick={compose}
          projectId={projectId}
          members={suggest}
          me={commentsData ? personOf(commentsData.me, commentsData.members, commentsData.me) : undefined}
          onCancel={() => setCompose(null)}
          onSubmit={async (text) => {
            const t = await cc.actions.createThread.mutateAsync({ kind: 'inline', body: text, anchor: compose.anchor });
            setCompose(null);
            cc.created(t);
          }}
        />
      )}
      {dialog === 'keep-copy' && (
        <KeepCopyDialog
          pageTitle={title || page.title}
          sheet={phone}
          getHtml={() => editor.current?.getEditor()?.getHTML() ?? ''}
          getText={() => docToText(editor.current?.flushContent() ?? latest.current.content)}
          onClose={() => setDialog(null)}
          onDone={(what) => toast.success(what === 'download' ? 'Copy downloaded' : 'Text copied', title || page.title)}
        />
      )}
      {dialog === 'too-large' && tooLarge != null && (
        <TooLargeDialog
          bytes={tooLarge}
          onClose={() => setDialog(null)}
          onShowSpace={() => {
            setDialog(null);
            setSpaceOpen(true);
          }}
          onKeepCopy={() => setDialog('keep-copy')}
        />
      )}
      {dialog === 'merged' && sync?.kind === 'joined' && (
        <MergedDialog
          joined={sync.rec.merge.joined}
          baseOf={(id) => sync.rec.base.content.content?.find((b) => b.attrs?.blockId === id) ?? null}
          doc={sync.doc}
          fromVersion={sync.rec.base.version}
          toVersion={sync.rec.theirs.version}
          author={sync.rec.theirs.author}
          me={commentsData?.me}
          sheet={phone}
          onGoTo={goToBlock}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'choose' && conflict?.rec && conflict.rec.merge.conflicts.length > 0 && (
        <ConflictChooser
          conflicts={conflict.rec.merge.conflicts}
          joined={conflict.rec.merge.joined}
          theirs={conflict.rec.theirs}
          baseVersion={conflict.rec.base.version}
          mineAt={savedAt}
          me={commentsData?.me}
          doc={applyChoices(conflict.rec.merge, {})}
          layout={layout}
          onApply={applyChosen}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'keep-mine' && conflict?.rec && (
        <KeepMineConfirm
          count={conflict.rec.merge.conflicts.length}
          joinedCount={conflict.rec.merge.joined.length}
          who={conflict.rec.theirs.author}
          version={conflict.rec.theirs.version}
          pageTitle={title || page.title}
          sheet={phone}
          onConfirm={keepMineNow}
          onClose={() => setDialog(null)}
        />
      )}
      {sessionEnded === 'open' && (
        <SessionEnded
          waiting={waiting}
          sheet={phone}
          onSignIn={signInAgain}
          onCopy={copyText}
          onClose={() => setSessionEnded('later')}
        />
      )}
      {joinedToast && (
        <JoinedToast version={joinedToast.version} onUndo={joinedToast.undo} onClose={() => setJoinedToast(null)} />
      )}
      {discardOpen && (
        <DiscardDialog
          pageTitle={title || page.title}
          version={page.version}
          baseMarkdown={baseMarkdown}
          draftMarkdown={markdown}
          savedAt={savedAt}
          onClose={() => setDiscardOpen(false)}
          onDiscard={() => void doDiscard()}
        />
      )}
    </div>
  );
}

/** Hands the ProseMirror root to the parent (find-in-page) once it exists. */
function EditorRootBridge({
  editor,
  onEditorRoot,
}: {
  editor: React.RefObject<DocsEditorHandle>;
  onEditorRoot?: (el: HTMLElement | null) => void;
}) {
  useEffect(() => {
    onEditorRoot?.(editor.current?.getRoot() ?? null);
    return () => onEditorRoot?.(null);
  }, [editor, onEditorRoot]);
  return null;
}
