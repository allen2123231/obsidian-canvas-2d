import { Notice, TextFileView, TFile, WorkspaceLeaf } from "obsidian";
import { BOARD_EXTENSION } from "../core/PrimaryBoard";
import type Canvas2DPlugin from "../main";
import { CanvasSurface } from "./CanvasSurface";

export const CANVAS_2D_VIEW_TYPE = "canvas-2d-view";

export class Canvas2DView extends TextFileView {
  readonly surface: CanvasSurface;
  private returnAction: HTMLElement | null = null;
  private returnToArticle?: () => Promise<void>;
  private returning = false;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: Canvas2DPlugin) {
    super(leaf);
    this.surface = new CanvasSurface(plugin, {
      content: () => this.contentEl,
      file: () => this.file,
      requestSave: () => this.requestSave(),
      addAction: (icon, title, action) => this.addAction(icon, title, action),
      switchToNative: () => this.switchToNativeCanvas(),
    });
  }

  getViewType(): string { return CANVAS_2D_VIEW_TYPE; }
  getDisplayText(): string { return this.file ? `${this.file.basename} (2D)` : "Canvas 2D"; }
  getIcon(): string { return "layout-dashboard"; }
  override canAcceptExtension(extension: string): boolean {
    return extension === BOARD_EXTENSION || extension === "canvas";
  }

  get primaryBoard() { return this.surface.primaryBoard; }
  fitToView(): void { this.surface.fitToView(); }
  getViewData(): string { return this.surface.getViewData(); }
  setViewData(data: string, clear: boolean): void { this.surface.setViewData(data, clear); }
  clear(): void { this.surface.clear(); }
  saveRecoveryCopy(): Promise<void> { return this.surface.saveRecoveryCopy(); }

  override async onOpen(): Promise<void> {
    this.surface.load();
    this.surface.mount();
    this.returnAction = this.addAction("file-text", "Return to article", () => {
      void this.goBackToArticle().catch(error => new Notice(String(error)));
    });
    this.returnAction.hidden = !this.returnToArticle;
  }

  override async onClose(): Promise<void> {
    const closing = this.surface.close();
    this.surface.unload();
    await closing;
  }

  override async onUnloadFile(file: TFile): Promise<void> {
    this.setArticleReturn();
    if (!await this.surface.unloadBoard(file)) await super.onUnloadFile(file);
  }

  setArticleReturn(action?: () => Promise<void>): void {
    this.returnToArticle = action;
    if (this.returnAction) this.returnAction.hidden = !action;
  }

  private async goBackToArticle(): Promise<void> {
    const action = this.returnToArticle;
    if (!action || this.returning) return;
    this.returning = true;
    try {
      this.surface.prepareForLeave();
      await this.save();
      await action();
    } finally {
      this.returning = false;
    }
  }

  override async save(clear?: boolean): Promise<void> {
    if (this.file && !this.canAcceptExtension(this.file.extension)) return;
    if (this.file?.extension !== BOARD_EXTENSION) return super.save(clear);
    await this.surface.saveBoard();
    if (clear) this.clear();
  }

  private async switchToNativeCanvas(): Promise<void> {
    const file = this.file;
    if (!file?.path.endsWith(".canvas") || this.plugin.hasNativeCanvas?.() === false) return;
    this.surface.prepareForLeave();
    await this.save();
    if (this.file !== file) return;
    this.plugin.markBypassAutoOpen(file.path, this.leaf);
    await this.leaf.setViewState({ type: "canvas", state: { file: file.path } });
  }
}
