/**
 * When a frame that is being edited by hand is saved and locked.
 *
 * The first change takes the lock and keeps it alive. Every change is kept in a draft on this computer at once; the
 * server gets it after 30 s of quiet, at least every 2 minutes, and whenever the caller flushes (before Done, Present,
 * export, history, copy, restore and close). Leaving the frame, or 10 minutes without a change, saves and lets go.
 */

export const QUIET_MS = 30_000;
export const MAX_WAIT_MS = 120_000;
export const IDLE_MS = 10 * 60_000;
export const HEARTBEAT_MS = 20_000;

/** What is kept on this computer while a frame has changes the server has not got. */
export interface FrameDraft {
  /** The content revision the changes were made from. */
  rev: number;
  text: string;
}

export interface FrameSaverDeps {
  lock: () => Promise<unknown>;
  unlock: () => Promise<unknown>;
  heartbeat: () => Promise<unknown>;
  /** Save the text over the revision `rev`; resolves to the new revision. */
  save: (text: string, rev: number) => Promise<number>;
  /** Keep the draft. `false` when it cannot be stored: the server is then given the change at once. */
  keep: (draft: FrameDraft) => boolean;
  forget: () => void;
  /** A save or the lock was refused. Nothing is saved again until `retry`. */
  failed?: (error: unknown) => void;
}

/** The saving and locking of one frame. */
export class FrameSaver {
  /** The content revision the next save is made over. */
  rev: number;
  private text: string;
  private saved: string;
  private locking: Promise<unknown> | null = null;
  private saving: Promise<boolean> | null = null;
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private max: ReturnType<typeof setTimeout> | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private beat: ReturnType<typeof setInterval> | undefined;
  private stopped = false;

  constructor(
    private readonly deps: FrameSaverDeps,
    loaded: FrameDraft,
  ) {
    this.rev = loaded.rev;
    this.text = loaded.text;
    this.saved = loaded.text;
  }

  /** Whether the server has not got everything yet. */
  get dirty(): boolean {
    return this.text !== this.saved;
  }

  /** The page as the server has it. */
  get savedText(): string {
    return this.saved;
  }

  /** A change was made: the whole text of the file as it is now. */
  edit(text: string): void {
    this.text = text;
    this.rearmIdle();
    if (!this.dirty) {
      // typed back to what the server has: nothing is left to keep
      this.deps.forget();
      return;
    }
    const kept = this.deps.keep({ rev: this.rev, text });
    void this.hold();
    if (!kept) {
      void this.flush();
      return;
    }
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => void this.flush(), QUIET_MS);
    this.max ??= setTimeout(() => void this.flush(), MAX_WAIT_MS);
  }

  /**
   * Somebody starts on the frame (typing, dragging): take the lock now, so that nobody writes it meanwhile.
   * @throws What the server answered when it was refused.
   */
  async claim(): Promise<void> {
    this.rearmIdle();
    await this.hold(true);
  }

  /** Somebody is still at it, though nothing was changed yet: the frame is not let go. */
  touch(): void {
    this.rearmIdle();
  }

  /** The frame turned out to be somebody else's after a change was made: nothing is saved until `retry`. */
  refused(error: unknown): void {
    this.stopped = true;
    this.deps.failed?.(error);
  }

  /** Save now. Resolves `true` when the server has everything. */
  async flush(): Promise<boolean> {
    if (this.saving) {
      await this.saving;
      return this.flush();
    }
    this.clearSaveTimers();
    if (!this.dirty) return true;
    if (this.stopped) return false;
    this.saving = this.send();
    const ok = await this.saving;
    this.saving = null;
    return ok && !this.dirty ? true : ok ? this.flush() : false;
  }

  /**
   * Let something else write the frame (a picture beside its page), in turn with the saves.
   * @param job - Gets the revision to write over and the page as it is now; resolves to the new revision, and whether
   *   that page went along.
   * @throws What the server answered when the frame is somebody else's, or what `job` threw.
   */
  async beside<T extends { rev: number; page: boolean }>(job: (rev: number, text: string) => Promise<T>): Promise<T> {
    while (this.saving) await this.saving;
    this.rearmIdle();
    const text = this.text;
    const run = (async () => {
      try {
        await this.hold(true);
        const out = await job(this.rev, text);
        this.rev = out.rev;
        if (out.page) this.saved = text;
        // what is kept on this computer is now made over the new revision
        if (this.dirty) this.deps.keep({ rev: this.rev, text: this.text });
        else this.deps.forget();
        return out;
      } finally {
        this.saving = null;
      }
    })();
    this.saving = run.then(
      () => true,
      () => true,
    );
    return run;
  }

  /** Try again after a refusal, from the revision the server holds now. */
  retry(rev = this.rev): Promise<boolean> {
    this.rev = rev;
    this.stopped = false;
    this.locking = null;
    void this.hold();
    return this.flush();
  }

  /** Forget a refusal: the next change is saved as usual. */
  again(): void {
    this.stopped = false;
  }

  /**
   * Give the lock up without saving or waiting. The next change takes it again.
   * @returns Whether one was held, so that the server is to be told.
   */
  drop(): boolean {
    const held = !!this.locking;
    this.locking = null;
    clearInterval(this.beat);
    this.beat = undefined;
    return held;
  }

  /** Leave the frame: save, then let go of the lock. A change that could not be saved stays in the draft. */
  async leave(): Promise<boolean> {
    const ok = await this.flush();
    this.clearSaveTimers();
    clearTimeout(this.idle);
    clearInterval(this.beat);
    this.beat = undefined;
    if (this.locking) {
      const taken = this.locking;
      this.locking = null;
      await taken.then(this.deps.unlock).catch(() => undefined);
    }
    return ok;
  }

  private async send(): Promise<boolean> {
    const text = this.text;
    try {
      await this.hold();
      this.rev = await this.deps.save(text, this.rev);
    } catch (e) {
      this.stopped = true;
      this.deps.keep({ rev: this.rev, text: this.text });
      this.deps.failed?.(e);
      return false;
    }
    this.saved = text;
    if (this.dirty) this.deps.keep({ rev: this.rev, text: this.text });
    else this.deps.forget();
    return true;
  }

  /**
   * Take the lock unless it is held. A refusal is handled here, so a caller may leave the result.
   * @param quiet - The caller says itself when the lock is refused.
   */
  private hold(quiet = false): Promise<unknown> {
    if (!this.locking) {
      this.locking = this.deps.lock();
      this.locking.catch((e: unknown) => {
        this.locking = null;
        if (!quiet && !this.saving) this.deps.failed?.(e);
      });
      this.beat ??= setInterval(() => void this.deps.heartbeat().catch(() => undefined), HEARTBEAT_MS);
    }
    return this.locking;
  }

  private rearmIdle(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => void this.leave(), IDLE_MS);
  }

  private clearSaveTimers(): void {
    clearTimeout(this.quiet);
    clearTimeout(this.max);
    this.quiet = undefined;
    this.max = undefined;
  }
}
