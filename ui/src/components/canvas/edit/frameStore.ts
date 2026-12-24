/**
 * The text of the frames a person has changed by hand on one open canvas: loaded when a frame is entered, saved by
 * `FrameSaver`, and still there after the frame is left, so that Undo can reach back into it.
 */
import {
  canvasFailure,
  fetchBoardSource,
  heartbeatBoard,
  lockBoard,
  saveBoardContent,
  unlockBoard,
  type CanvasBoard,
  type CanvasFailure,
} from '../../../api/canvases';
import { FrameSaver, type FrameDraft } from './frameSaver';

type TextFile = { path: string; text: string };

/** The same draft the code view keeps, so that either finds what the other left behind. */
const draftKey = (canvas: string, board: string) => `kanban-canvas-source:${canvas}:${board}`;

interface StoredDraft {
  rev: number;
  files: TextFile[];
  entry: string;
}

/** What was typed in a frame and never reached the server, or `null`. */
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
export function dropDraft(canvas: string, board: string): void {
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
}

export type StoreState = 'saved' | 'saving' | 'failed';

export interface StoreEvents {
  /** Something a person sees changed: dirty, saving, failed. */
  changed: () => void;
  /** The server took a frame's page. */
  saved: (board: CanvasBoard) => void;
  /** A frame could not be saved or taken hold of. */
  failed: (boardId: string, failure: CanvasFailure) => void;
}

/** Added to the name of a draft of the code view that made room for one of a change by hand. */
const ASIDE = ':code';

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
   * @param busy - Whether somebody is in the middle of a change to the page that is at hand; it then stays.
   */
  load(boardId: string, rev: number, busy: () => boolean = () => false): Promise<OpenFile> {
    const had = this.open.get(boardId);
    if (had && (had.saver.dirty || rev <= had.saver.rev)) return Promise.resolve(had);
    const running = this.loading.get(boardId);
    if (running) return running;
    const next = fetchBoardSource(this.canvasId, boardId)
      .then((src) => {
        const text = src.files.find((x) => x.path === src.entry)?.text;
        if (text === undefined) throw new Error('This frame has no page to edit');
        // Changed here while the newer page was on its way: that change stays, and saving it asks whose to keep
        if (had && this.open.get(boardId) === had && (had.saver.dirty || busy())) return had;
        return this.put(boardId, src.entry, src.files, text, src.rev ?? 0);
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
      saver: new FrameSaver(
        {
          lock: () => lockBoard(this.canvasId, boardId),
          unlock: () => unlockBoard(this.canvasId, boardId),
          heartbeat: () => heartbeatBoard(this.canvasId, boardId),
          save: async (now, base) => {
            this.events.changed();
            const out = await saveBoardContent(this.canvasId, boardId, {
              files: this.filesOf(file, now),
              entry,
              baseContentRev: base,
              // the frame is still open: the lock goes when it is left
              release: false,
            });
            file.failure = null;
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
            if (text === undefined) this.drop(file);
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

  /** Whether a draft holds changes to the files beside the page: such a one is the code view's. */
  private fromCode(f: OpenFile, d: StoredDraft): boolean {
    return d.files.some((x) => x.path !== d.entry && f.files.find((y) => y.path === x.path)?.text !== x.text);
  }

  /** Take the draft of a change by hand away. One of the code view stays, or comes back when it had to make room. */
  private drop(f: OpenFile): void {
    const { boardId } = f;
    const there = readDraft(this.canvasId, boardId);
    if (there && this.fromCode(f, there)) return;
    dropDraft(this.canvasId, boardId);
    try {
      const key = draftKey(this.canvasId, boardId);
      const aside = localStorage.getItem(key + ASIDE);
      if (aside === null) return;
      localStorage.setItem(key, aside);
      localStorage.removeItem(key + ASIDE);
    } catch {
      // nothing can be kept in this browser
    }
  }

  private keep(f: OpenFile, d: FrameDraft): boolean {
    try {
      const key = draftKey(this.canvasId, f.boardId);
      const there = readDraft(this.canvasId, f.boardId);
      if (there && this.fromCode(f, there)) localStorage.setItem(key + ASIDE, localStorage.getItem(key)!);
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
    this.typed.set(boardId, text);
    f.saver.touch();
    this.keep(f, { rev: f.saver.rev, text });
  }

  /** The typing ended without a change: only what was changed before is kept. */
  unjot(boardId: string): void {
    const f = this.open.get(boardId);
    if (!this.typed.delete(boardId) || !f) return;
    if (f.saver.dirty) this.keep(f, { rev: f.saver.rev, text: f.text });
    else this.drop(f);
  }

  /** What is left on this computer from a time before that never reached the server. `older` when the frame moved on. */
  leftBehind(f: OpenFile): { text: string; older: boolean } | null {
    if (f.saver.dirty) return null;
    const d = readDraft(this.canvasId, f.boardId);
    if (!d || d.entry !== f.entry) return null;
    const text = d.files.find((x) => x.path === d.entry)?.text;
    // the code view offers its own itself
    if (text === undefined || this.fromCode(f, d)) return null;
    if (text === f.text) {
      this.drop(f);
      return null;
    }
    return { text, older: d.rev !== f.saver.rev };
  }

  /** The person chose the frame as it is over what was left behind. */
  dropLeft(boardId: string): void {
    const f = this.open.get(boardId);
    if (f) this.drop(f);
    else dropDraft(this.canvasId, boardId);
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

  /** Save and let others in. */
  async leave(boardId: string): Promise<boolean> {
    const ok = (await this.open.get(boardId)?.saver.leave()) ?? true;
    this.events.changed();
    return ok;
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
    let out: StoreState = 'saved';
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
