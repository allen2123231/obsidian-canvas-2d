import { AnimationEngine } from "../render/AnimationEngine";
import { Canvas2DRenderer } from "../render/Canvas2DRenderer";
import { ReservedInkLayer } from "../render/InkLayer";
import { computeGraphVisibility } from "../core/GraphEngine";
import { PrimaryBoard } from "../core/PrimaryBoard";
import { computeDocumentBounds, Viewport, type WorldRect } from "../core/Viewport";
import type { Canvas2DSettings } from "../settings/PluginSettings";
import type { BoardDisplay } from "../core/BoardEmbedReference";

/** Paints an article preview without creating an input controller or editing session. */
export class BoardPreview {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Canvas2DRenderer;
  private readonly observer: ResizeObserver;
  private readonly viewport = new Viewport();
  private readonly paintViewport = new Viewport();
  private readonly inkLayer = new ReservedInkLayer();
  private readonly animations = new AnimationEngine();
  private readonly scroller: HTMLElement | null;
  private readonly visualViewport = window.visualViewport;
  private width = 0;
  private height = 0;
  private board: PrimaryBoard;
  private region?: WorldRect;
  private fixed = false;

  constructor(private readonly host: HTMLElement, raw: string, settings: Canvas2DSettings, display: BoardDisplay) {
    this.board = PrimaryBoard.parse(raw);
    this.canvas = host.createEl("canvas", { cls: "canvas-2d-embed-preview", attr: { "aria-hidden": "true" } });
    this.renderer = new Canvas2DRenderer(this.canvas);
    this.inkLayer.setEnabled(settings.enableInkLayer);
    let lastBoard: PrimaryBoard | undefined;
    let visibility: ReturnType<typeof computeGraphVisibility>;
    this.renderer.bindDataSource(() => {
      const doc = this.board.store.getDocument();
      if (lastBoard !== this.board) {
        lastBoard = this.board;
        visibility = computeGraphVisibility(doc);
        this.inkLayer.setStrokes(doc["x-canvas-2d"]?.inkStrokes ?? []);
      }
      return {
        doc, viewport: this.paintViewport, visibility, inkLayer: this.inkLayer, animations: this.animations,
        interaction: { selectedNodeId: null, hoveredNodeId: null, hoveredWikilink: null,
          hoveredGroupToggleId: null, hoveredMindmapHandleId: null, hoveredMindmapHandle: null },
        showDotGrid: settings.showDotGrid, lodOverviewThreshold: settings.lodOverviewThreshold,
        lodDetailThreshold: settings.lodDetailThreshold,
      };
    });
    this.reset(display);
    this.scroller = host.closest(".cm-scroller, .markdown-preview-view");
    this.scroller?.addEventListener("scroll", this.paintVisibleFrame, { passive: true });
    this.visualViewport?.addEventListener("resize", this.paintVisibleFrame);
    this.visualViewport?.addEventListener("scroll", this.paintVisibleFrame);
    this.observer = new ResizeObserver(entries => {
      const rect = entries.find(entry => entry.target === host)?.contentRect;
      if (rect) {
        this.width = rect.width;
        this.height = rect.height;
        this.refreshFrame();
      } else this.paintVisibleFrame();
    });
    this.observer.observe(host);
    if (this.scroller) this.observer.observe(this.scroller);
  }

  update(raw: string): void {
    this.board = PrimaryBoard.parse(raw);
    this.refreshFrame();
  }

  refreshTheme(): void { this.renderer.refreshTheme(); }

  camera(): NonNullable<BoardDisplay["camera"]> {
    return { ...this.viewport.screenToWorld(0, 0), scale: this.viewport.scale };
  }

  freeze(): void {
    if (this.fixed) return;
    this.fixed = true;
    this.region = undefined;
    this.refreshFrame();
  }

  reset(display: BoardDisplay = {}): void {
    this.region = display.camera ? undefined : display.region;
    this.fixed = !!display.camera;
    if (display.camera) {
      const { x, y, scale } = display.camera;
      this.viewport.scale = scale;
      this.viewport.offsetX = -x * scale;
      this.viewport.offsetY = -y * scale;
    }
    this.refreshFrame();
  }

  reframe(fromX: number, fromY: number, toX: number, toY: number, factor: number): void {
    this.viewport.zoomAt(fromX, fromY, this.viewport.scale * factor);
    this.viewport.panBy(toX - fromX, toY - fromY);
    this.refreshFrame();
  }

  private refreshFrame(): void {
    if (!this.fixed && this.width > 2 && this.height > 2) {
      const bounds = this.region ?? computeDocumentBounds(this.board.store.getNodes());
      if (bounds) this.viewport.fitToBounds(bounds, this.width, this.height, 24);
    }
    this.paintVisibleFrame();
  }

  private readonly paintVisibleFrame = (): void => {
    if (this.width < 2 || this.height < 2) return;
    const host = this.host.getBoundingClientRect();
    const scroll = this.scroller?.getBoundingClientRect();
    const visibleTop = Math.max(scroll?.top ?? 0, this.visualViewport?.offsetTop ?? 0);
    const visibleBottom = Math.min(scroll?.bottom ?? window.innerHeight,
      (this.visualViewport?.offsetTop ?? 0) + (this.visualViewport?.height ?? window.innerHeight));
    const scale = host.height / this.height || 1;
    // Keep the canvas backing store near the visible area even when the document frame is very tall.
    const top = Math.max(0, Math.floor((visibleTop - host.top) / scale) - 96);
    const bottom = Math.min(this.height, Math.ceil((visibleBottom - host.top) / scale) + 96);
    const height = bottom - top;
    if (height < 2) return;
    this.canvas.style.top = `${top}px`;
    this.canvas.style.height = `${height}px`;
    this.renderer.resize(this.width, height);
    this.paintViewport.scale = this.viewport.scale;
    this.paintViewport.offsetX = this.viewport.offsetX;
    this.paintViewport.offsetY = this.viewport.offsetY - top;
    if (this.region) {
      const { x, y, width: w, height: h } = this.region;
      const a = this.paintViewport.worldToScreen(x, y);
      const b = this.paintViewport.worldToScreen(x + w, y + h);
      this.canvas.style.clipPath = `inset(${Math.max(0, a.y)}px ${Math.max(0, this.width - b.x)}px ${Math.max(0, height - b.y)}px ${Math.max(0, a.x)}px)`;
    } else this.canvas.style.clipPath = "";
    this.renderer.markDirty();
  };

  destroy(): void {
    this.observer.disconnect();
    this.scroller?.removeEventListener("scroll", this.paintVisibleFrame);
    this.visualViewport?.removeEventListener("resize", this.paintVisibleFrame);
    this.visualViewport?.removeEventListener("scroll", this.paintVisibleFrame);
    this.renderer.destroy();
    this.canvas.remove();
  }
}
