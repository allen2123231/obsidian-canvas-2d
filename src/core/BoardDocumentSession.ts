import type { TFile } from "obsidian";
import { EditingSession } from "./EditingSession";
import { PrimaryBoard } from "./PrimaryBoard";

/** One mutable graph, history and save queue per open primary file. */
export class BoardDocumentSession {
  private readonly listeners = new Set<() => void>();
  private queue = Promise.resolve();
  private writing: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private revision = 0;
  private savedRevision = 0;
  owner: object | null = null;
  readonly edits = new EditingSession(() => this.board.store.getDocument(), () => {
    this.revision++;
    this.changed();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.save().catch(this.report); }, 500);
  });

  constructor(
    public board: PrimaryBoard,
    private source: string,
    private readonly process: (replace: (current: string) => string) => Promise<string>,
    private readonly report: (error: unknown) => void,
  ) {}

  get clientCount(): number { return this.listeners.size; }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  receive(raw: string): void {
    if (raw === this.source || raw === this.writing) return;
    if (this.revision !== this.savedRevision || this.edits.inTransaction || this.owner) {
      this.report(new Error("Board changed on disk. Save a recovery copy before reopening."));
      return;
    }
    this.board = PrimaryBoard.parse(raw);
    this.source = raw;
    this.edits.reset();
    this.changed();
  }

  async refresh(read: () => Promise<string>): Promise<void> {
    await this.queue;
    this.receive(await read());
  }

  save(): Promise<void> {
    clearTimeout(this.timer);
    const saving = this.queue.then(async () => {
      if (this.revision === this.savedRevision || this.edits.inTransaction) return;
      const revision = this.revision;
      const data = this.board.serialize();
      this.writing = data;
      try {
        await this.process(current => {
          if (current !== this.source) throw new Error("Board changed on disk. Save a recovery copy before reopening.");
          return data;
        });
        this.source = data;
        this.savedRevision = revision;
      } finally {
        this.writing = null;
      }
    });
    this.queue = saving.catch(() => {});
    return saving;
  }
}

export type OpenBoardSessions = WeakMap<TFile, BoardDocumentSession>;
