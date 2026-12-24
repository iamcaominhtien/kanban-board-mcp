/**
 * The text of the frames a person has changed by hand on one open canvas: loaded when a frame is entered, saved by
 * `FrameSaver`, and still there after the frame is left, so that Undo can reach back into it.
 */
import {
  addBoardFile,
  canvasFailure,
  fetchBoardSource,
  heartbeatBoard,
  lockBoard,
  saveBoardContent,
  unlockBoard,
  unlockBoardNow,
  type CanvasBoard,
  type CanvasFailure,
} from '../../../api/canvases';
import { blankPage, picturesIn, plainName } from './elements';
import { FrameSaver, type FrameDraft } from './frameSaver';
import { unmarked, withBody } from './source';

type TextFile = { path: string; text: string };

/**
 * Where changes by hand are kept until the server has them. Not where the code view keeps its own (`kanban-canvas-source`):
 * these are saved by themselves, those only by "Save to canvas", and neither may take the place of the other.
 */
const draftKey = (canvas: string, board: string) => `kanban-canvas-hand:${canvas}:${board}`;

interface StoredDraft {
  rev: number;
  files: TextFile[];
  entry: string;
}

/** What was changed by hand in a frame and never reached the server, or `null`. */
export function readDraft(canvas: string, board: string): StoredDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(canvas, board));
    const d = raw ? (JSON.parse(raw) as StoredDraft) : null;
    return d && Array.isArray(d.files) ? d : null;
  } catch {
    return null;
  }
}

/** Forget what was kept of a frame on this computer. */
function dropDraft(canvas: string, board: string): void {
  try {
    localStorage.removeItem(draftKey(canvas, board));
  } catch {
    // nothing was kept
  }
}

/** One frame's page and the files beside it. */
export interface OpenFile {
  boardId: string;
  entry: string;
  text: string;
  files: TextFile[];
  saver: FrameSaver;
  failure: CanvasFailure | null;
  /** Pictures the server has and no page names yet: the next one must not take their room. */
  coming: Set<string>;
  /** The answer to a picture never came, so the server may be one revision on. `page`: what went along with it. */
  unsure: { page: string } | null;
  /** The page as its author wrote it, without a `<body>` tag, and as it is edited, with one. */
  bare: { page: string; edited: string } | null;
}

export type StoreState = 'saved' | 'saving' | 'failed';

export interface StoreEvents {
  /** Something a person sees changed: dirty, saving, failed. */
  changed: () => void;
  /** The server took a frame's page. */
  saved: (board: CanvasBoard) => void;
  /** A frame could not be saved or taken hold of. */
  failed: (boardId: string, failure: CanvasFailure) => void;
  /** What a frame is called. */
  nameOf?: (boardId: string) => string | undefined;
}

/** The pages of the frames changed on one open canvas. */
export class FrameStore {
  private readonly open = new Map<string, OpenFile>();
  private quiet = false;
  /** Pages with the words that are being typed in them, not a change yet. */
  private readonly typed = new Map<string, string>();
  private readonly loading = new Map<string, Promise<OpenFile>>();

  constructor(
    private readonly canvasId: string,
    private readonly events: StoreEvents,
  ) {}

  get(boardId: string): OpenFile | undefined {
    return this.open.get(boardId);
  }

  /**
   * The page as it is now, or `undefined` when it has to be loaded (again) first.
   * @param rev - The content revision the canvas shows.
   */
  text(boardId: string, path: string, rev: number): string | undefined {
    const f = this.open.get(boardId);
    if (!f || f.entry !== path) return undefined;
    if (!f.saver.dirty && rev > f.saver.rev) return undefined;
    return f.text;
  }

  /**
   * Load a frame's page unless it is at hand and nobody changed it since.
   * A frame that was never written (`rev` 0) opens with an empty page, which is only kept once something is in it.
   * @param busy - Whether somebody is in the middle of a change to the page that is at hand; it then stays.
   */
  load(boardId: string, rev: number, busy: () => boolean = () => false): Promise<OpenFile> {
    const had = this.open.get(boardId);
    if (had && (had.saver.dirty || rev <= had.saver.rev)) return Promise.resolve(had);
    const running = this.loading.get(boardId);
    if (running) return running;
    if (!rev) {
      const text = blankPage(this.events.nameOf?.(boardId) ?? 'Frame');
      return Promise.resolve(this.put(boardId, 'index.html', [{ path: 'index.html', text }], text, 0));
    }
    const next = fetchBoardSource(this.canvasId, boardId)
      .then((src) => {
        const page = src.files.find((x) => x.path === src.entry)?.text;
        const text = page === undefined ? undefined : unmarked(withBody(page));
        if (text === undefined) throw new Error('This frame has no page to edit');
        // Changed here while the newer page was on its way: that change stays, and saving it asks whose to keep
        if (had && this.open.get(boardId) === had && (had.saver.dirty || busy())) return had;
        const file = this.put(boardId, src.entry, src.files, text, src.rev ?? 0);
        if (withBody(page!) !== page) file.bare = { page: page!, edited: text };
        return file;
      })
      .finally(() => this.loading.delete(boardId));
    this.loading.set(boardId, next);
    return next;
  }

  private put(boardId: string, entry: string, files: TextFile[], text: string, rev: number): OpenFile {
    const old = this.open.get(boardId);
    if (old) void old.saver.leave();
    const file: OpenFile = {
      boardId,
      entry,
      files,
      text,
      failure: null,
      coming: new Set(),
      unsure: null,
      bare: null,
      saver: new FrameSaver(
        {
          lock: () => lockBoard(this.canvasId, boardId),
          unlock: () => unlockBoard(this.canvasId, boardId),
          heartbeat: () => heartbeatBoard(this.canvasId, boardId),
          save: async (now, base) => {
            this.events.changed();
            const save = (over: number) =>
              saveBoardContent(this.canvasId, boardId, {
                // with everything undone, the page is its author's again to the last letter
                files: this.filesOf(file, now === file.bare?.edited ? file.bare.page : now),
                entry,
                baseContentRev: over,
                // the frame is still open: the lock goes when it is left
                release: false,
              });
            const out = await save(base).catch(async (e: unknown) => {
              if (canvasFailure(e).status !== 409 || !(await this.catchUp(file))) throw e;
              return save(file.saver.rev);
            });
            file.failure = file.unsure = null;
            const saved = out.board.content?.rev ?? out.rev;
            // After the saver has noted that everything is there
            setTimeout(() => {
              this.events.saved(out.board);
              this.events.changed();
            });
            return saved;
          },
          keep: (d) => this.keep(file, { rev: d.rev, text: this.typed.get(boardId) ?? d.text }),
          forget: () => {
            const text = this.typed.get(boardId);
            // everything is saved but the words being typed
            if (text === undefined) dropDraft(this.canvasId, boardId);
            else this.keep(file, { rev: file.saver.rev, text });
          },
          failed: (e) => {
            if (this.quiet) return;
            file.failure = canvasFailure(e);
            this.events.failed(boardId, file.failure);
            this.events.changed();
          },
        },
        { rev, text },
      ),
    };
    this.open.set(boardId, file);
    return file;
  }

  private filesOf(f: OpenFile, text: string): TextFile[] {
    return f.files.map((x) => (x.path === f.entry ? { path: x.path, text } : x));
  }

  private keep(f: OpenFile, d: FrameDraft): boolean {
    try {
      const draft: StoredDraft = { rev: d.rev, files: this.filesOf(f, d.text), entry: f.entry };
      localStorage.setItem(draftKey(this.canvasId, f.boardId), JSON.stringify(draft));
      return true;
    } catch {
      return false;
    }
  }

  /** Keep words that are still being typed, in case the page is closed before they are done. */
  jot(boardId: string, text: string): void {
    const f = this.open.get(boardId);
    if (!f) return;
    const first = !this.typed.has(boardId);
    this.typed.set(boardId, text);
    f.saver.touch();
    this.keep(f, { rev: f.saver.rev, text });
    if (first) this.events.changed();
  }

  /** The typing ended without a change: only what was changed before is kept. */
  unjot(boardId: string): void {
    const f = this.open.get(boardId);
    if (!this.typed.delete(boardId) || !f) return;
    if (f.saver.dirty) this.keep(f, { rev: f.saver.rev, text: f.text });
    else dropDraft(this.canvasId, boardId);
    this.events.changed();
  }

  /** What is left on this computer from a time before that never reached the server. `older` when the frame moved on. */
  leftBehind(f: OpenFile): { text: string; older: boolean } | null {
    if (f.saver.dirty) return null;
    const d = readDraft(this.canvasId, f.boardId);
    if (!d || d.entry !== f.entry) return null;
    const left = d.files.find((x) => x.path === d.entry)?.text;
    if (left === undefined) return null;
    // a picture that was on its way then does not come any more
    const text = unmarked(left);
    if (text === f.text) {
      dropDraft(this.canvasId, f.boardId);
      return null;
    }
    return { text, older: d.rev !== f.saver.rev };
  }

  /** The person chose the frame as it is over what was left behind. */
  dropLeft(boardId: string): void {
    dropDraft(this.canvasId, boardId);
  }

  /** A hand edit, an undo or a redo: the whole page as it is now. */
  set(boardId: string, text: string): void {
    const f = this.open.get(boardId);
    if (!f) return;
    f.text = text;
    this.typed.delete(boardId);
    f.saver.edit(text);
    this.events.changed();
  }

  /**
   * Save every changed frame now. `true` when the server has everything.
   * @param quiet - The caller says itself when that fails.
   */
  async flush(boardId?: string, quiet = false): Promise<boolean> {
    this.quiet = quiet;
    const all = boardId ? [this.open.get(boardId)] : [...this.open.values()];
    const done = await Promise.all(all.map((f) => (f?.saver.dirty ? f.saver.flush() : true)));
    // `saved` was told by then
    await new Promise((told) => setTimeout(told));
    this.quiet = false;
    this.events.changed();
    return done.every(Boolean);
  }

  /**
   * Put a picture among the files of a frame, in turn with the saves of its page.
   * @param wanted - Page texts whose pictures must stay (what undo can bring back), asked for when it is its turn.
   * @returns The address to write in the page. Call `placed` once it is there, or not wanted any more.
   * @throws What the server answered, or that it could not be reached.
   */
  async addPicture(
    boardId: string,
    file: File,
    o: { wanted: () => string[]; onProgress?: (part: number) => void; signal?: AbortSignal },
  ): Promise<{ src: string; board: CanvasBoard; placed: () => void }> {
    const f = this.open.get(boardId);
    if (!f) throw new Error('the frame is not open');
    const send = () =>
      f.saver.beside(async (rev, text) => {
        const out = await addBoardFile(this.canvasId, boardId, plainName(file), {
          baseContentRev: rev,
          page: rev ? undefined : text,
          keep: [...new Set([...f.coming, ...picturesIn([...o.wanted(), f.text, text])])],
          onProgress: o.onProgress,
          signal: o.signal,
        }).catch((e: unknown) => {
          // given up or cut off: it may have got there all the same
          if (!canvasFailure(e).status) f.unsure = { page: text };
          throw e;
        });
        f.unsure = null;
        picturesIn([out.src]).forEach((name) => f.coming.add(name));
        // a drawing in text form is one of the files a save of the page sends along
        if (/\.svg$/i.test(out.path) && !f.files.some((x) => x.path === out.path))
          f.files.push({ path: out.path, text: await file.text() });
        return { rev: out.contentRev, page: !rev, src: out.src, board: out.board };
      });
    let made: Awaited<ReturnType<typeof send>>;
    try {
      made = await send();
    } catch (e) {
      if (canvasFailure(e).status !== 409 || !(await this.catchUp(f))) throw e;
      made = await send();
    }
    this.events.saved(made.board);
    this.events.changed();
    return { ...made, placed: () => picturesIn([made.src]).forEach((name) => f.coming.delete(name)) };
  }

  /**
   * The answer to an earlier picture was lost on its way: go on from the newest revision, when the page there is still
   * ours.
   */
  private async catchUp(f: OpenFile): Promise<boolean> {
    if (!f.unsure) return false;
    const now = await fetchBoardSource(this.canvasId, f.boardId).catch(() => null);
    const page = now?.files.find((x) => x.path === now.entry)?.text;
    if (!now?.rev || now.entry !== f.entry || page === undefined) return false;
    if (![f.saver.savedText, f.unsure.page].map(unmarked).includes(unmarked(withBody(page)))) return false;
    f.saver.rev = now.rev;
    f.files = now.files;
    f.unsure = null;
    return true;
  }

  /** Save and let others in. */
  async leave(boardId: string): Promise<boolean> {
    const ok = (await this.open.get(boardId)?.saver.leave()) ?? true;
    this.events.changed();
    return ok;
  }

  /**
   * The page is going away (a reload, the tab closed): others must not wait for a lock that nobody is left to give back.
   * What was not saved is in the draft on this computer.
   */
  letGo(): void {
    for (const f of this.open.values()) if (f.saver.drop()) unlockBoardNow(this.canvasId, f.boardId);
  }

  /** Save and let go of everything: the canvas is closed. */
  async close(): Promise<void> {
    await Promise.all([...this.open.values()].map((f) => f.saver.leave()));
  }

  /** Try again after a refusal, over the revision `rev` when somebody saved in between. */
  retry(boardId: string, rev?: number): Promise<boolean> {
    const f = this.open.get(boardId);
    if (!f) return Promise.resolve(true);
    f.failure = null;
    this.events.changed();
    return f.saver.retry(rev);
  }

  /** A change could not be saved and is taken back: the page as it was before it. */
  back(boardId: string, text: string): void {
    const f = this.open.get(boardId);
    if (!f) return;
    f.text = text;
    f.failure = null;
    f.saver.again();
    f.saver.edit(text);
    this.events.changed();
  }

  /**
   * The frame was deleted somewhere else. What was not saved stays on this computer, for when it is brought back.
   * @returns Whether there was something.
   */
  orphan(boardId: string): boolean {
    const f = this.open.get(boardId);
    const kept = this.typed.get(boardId) ?? (f?.saver.dirty ? f.text : null);
    this.forget(boardId);
    if (f && kept !== null) this.keep(f, { rev: f.saver.rev, text: kept });
    return kept !== null;
  }

  /** Give up the unsaved change and take the frame as the server has it next time. */
  forget(boardId: string): void {
    const f = this.open.get(boardId);
    if (!f) return;
    this.open.delete(boardId);
    this.typed.delete(boardId);
    // takes the draft away too
    f.saver.edit(f.saver.savedText);
    void f.saver.leave();
    this.events.changed();
  }

  state(): StoreState {
    // words being typed have not been sent either
    let out: StoreState = this.typed.size ? 'saving' : 'saved';
    for (const f of this.open.values()) {
      if (f.failure) return 'failed';
      if (f.saver.dirty) out = 'saving';
    }
    return out;
  }

  /** The first frame that could not be saved. */
  failed(): OpenFile | undefined {
    return [...this.open.values()].find((f) => f.failure);
  }
}
