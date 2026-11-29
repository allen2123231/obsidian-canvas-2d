import { TextFileView, WorkspaceLeaf } from "obsidian";
import { CanvasDataStore } from "../core/CanvasDataStore";
import { ReservedInkLayer } from "../render/InkLayer";
import type Canvas2DPlugin from "../main";

export const CANVAS_2D_VIEW_TYPE = "canvas-2d-view";

/**
 * Custom Obsidian FileView powered by HTML5 2D Canvas.
 * Phase 1 (v0.1.0) will wire Canvas2DRenderer + InputController into `canvasEl`.
 */
export class Canvas2DView extends TextFileView {
  private plugin: Canvas2DPlugin;
  private store: CanvasDataStore = new CanvasDataStore();
  private inkLayer = new ReservedInkLayer();
  private canvasEl: HTMLCanvasElement | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: Canvas2DPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return CANVAS_2D_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.file ? `${this.file.basename} (2D)` : "Canvas 2D";
  }

  getIcon(): string {
    return "layout-dashboard";
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    const wrapper = this.contentEl.createDiv({ cls: "canvas-2d-container" });
    this.canvasEl = wrapper.createEl("canvas", { cls: "canvas-2d-surface" });
    wrapper.createDiv({ cls: "canvas-2d-overlay-layer" });

    this.addAction("layout-grid", "Switch to Native Canvas", () => {
      void this.switchToNativeCanvas();
    });
  }

  override async onClose(): Promise<void> {
    this.canvasEl = null;
    this.contentEl.empty();
  }

  getViewData(): string {
    return this.store.serialize();
  }

  setViewData(data: string, _clear: boolean): void {
    this.store = CanvasDataStore.parse(data);
    const ext = this.store.getDocument()["x-canvas-2d"];
    this.inkLayer.setEnabled(this.plugin.settings.enableInkLayer);
    this.inkLayer.setStrokes(ext?.inkStrokes ?? []);
    this.renderPlaceholderFrame();
  }

  clear(): void {
    this.store = new CanvasDataStore();
  }

  private renderPlaceholderFrame(): void {
    if (!this.canvasEl) return;
    const rect = this.canvasEl.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    this.canvasEl.width = Math.floor(width * dpr);
    this.canvasEl.height = Math.floor(height * dpr);

    const ctx = this.canvasEl.getContext("2d", { desynchronized: true });
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#2E3440";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#D4DAE5";
    ctx.font = "16px sans-serif";
    ctx.fillText(
      `Canvas 2D Engine initialized — ${this.store.getNodes().length} nodes, ${this.store.getEdges().length} edges`,
      24,
      40,
    );
  }

  private async switchToNativeCanvas(): Promise<void> {
    if (!this.file) return;
    this.plugin.markBypassAutoOpen(this.file.path);
    await this.leaf.setViewState({
      type: "canvas",
      state: { file: this.file.path },
    });
  }
}
