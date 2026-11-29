import { TextFileView, WorkspaceLeaf } from "obsidian";
import { CanvasDataStore } from "../core/CanvasDataStore";
import {
  computeGraphVisibility,
  toggleGroupCollapse,
  toggleMindmapCollapse,
  type GraphVisibilityState,
} from "../core/GraphEngine";
import type { EdgeSide } from "../core/types";
import { computeDocumentBounds, Viewport } from "../core/Viewport";
import { InputController } from "../input/InputController";
import { AnimationEngine } from "../render/AnimationEngine";
import { Canvas2DRenderer } from "../render/Canvas2DRenderer";
import { ReservedInkLayer } from "../render/InkLayer";
import type Canvas2DPlugin from "../main";

export const CANVAS_2D_VIEW_TYPE = "canvas-2d-view";

/**
 * Custom Obsidian FileView powered by HTML5 2D Canvas.
 * Targets 120Hz smooth pan/zoom on high-DPI Android tablets (e.g. Samsung Galaxy Tab S11).
 */
export class Canvas2DView extends TextFileView {
  private plugin: Canvas2DPlugin;
  private store: CanvasDataStore = new CanvasDataStore();
  private viewport: Viewport = new Viewport();
  private inkLayer = new ReservedInkLayer();
  private animations = new AnimationEngine();
  private visibility: GraphVisibilityState = computeGraphVisibility(
    this.store.getDocument(),
  );

  private containerElRef: HTMLDivElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private renderer: Canvas2DRenderer | null = null;
  private input: InputController | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private pendingInitialFit = true;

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
    this.containerElRef = wrapper;
    this.canvasEl = wrapper.createEl("canvas", { cls: "canvas-2d-surface" });
    const overlay = wrapper.createDiv({ cls: "canvas-2d-overlay-layer" });

    this.buildHudControls(overlay);

    this.renderer = new Canvas2DRenderer(this.canvasEl);
    this.input = new InputController(
      this.canvasEl,
      this.viewport,
      this.renderer,
      this.inkLayer,
      {
        getDocument: () => this.store.getDocument(),
        getVisibility: () => this.visibility,
        getLodOverviewThreshold: () =>
          this.plugin.settings.lodOverviewThreshold,
        isInkDrawingMode: () => false, // Reserved for future S-Pen Ink drawing toggle
        onToggleGroupCollapse: (groupId) => {
          this.handleToggleGroupCollapse(groupId);
        },
        onToggleMindmapCollapse: (nodeId, side) => {
          this.handleToggleMindmapCollapse(nodeId, side);
        },
        onOpenWikilink: (target) => {
          void this.app.workspace.openLinkText(
            target,
            this.file?.path ?? "",
            this.plugin.settings.openLinksInNewTab,
          );
        },
        onOpenFile: (filePath, subpath) => {
          const linkText = subpath ? `${filePath}${subpath}` : filePath;
          void this.app.workspace.openLinkText(
            linkText,
            this.file?.path ?? "",
            this.plugin.settings.openLinksInNewTab,
          );
        },
        onOpenExternalUrl: (url) => {
          window.open(url, "_blank", "noopener");
        },
        onFitToView: () => {
          this.fitToView();
        },
      },
    );

    this.renderer.bindDataSource(
      () => ({
        doc: this.store.getDocument(),
        viewport: this.viewport,
        inkLayer: this.inkLayer,
        visibility: this.visibility,
        animations: this.animations,
        interaction: this.input?.interaction ?? {
          selectedNodeId: null,
          hoveredNodeId: null,
          hoveredWikilink: null,
          hoveredGroupToggleId: null,
          hoveredMindmapHandle: null,
        },
        showDotGrid: this.plugin.settings.showDotGrid,
        lodOverviewThreshold: this.plugin.settings.lodOverviewThreshold,
        lodDetailThreshold: this.plugin.settings.lodDetailThreshold,
      }),
      (now) => {
        const inertiaActive = this.input?.stepAnimation(now) ?? false;
        const animActive = this.animations.step(now);
        return inertiaActive || animActive;
      },
    );

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !this.renderer) return;
      const { width, height } = entry.contentRect;
      if (width < 2 || height < 2) return;
      this.renderer.resize(width, height);
      if (this.pendingInitialFit && this.store.getNodes().length > 0) {
        this.pendingInitialFit = false;
        this.fitToView();
      }
    });
    this.resizeObserver.observe(wrapper);

    // Refresh palette whenever Obsidian theme or snippets change
    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.renderer?.refreshTheme();
      }),
    );

    // Header actions
    this.addAction("maximize-2", "Fit Canvas to View", () => {
      this.fitToView();
    });

    this.addAction("layout-grid", "Switch to Native Canvas", () => {
      void this.switchToNativeCanvas();
    });
  }

  override async onClose(): Promise<void> {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.input?.destroy();
    this.input = null;
    this.renderer?.destroy();
    this.renderer = null;
    this.canvasEl = null;
    this.containerElRef = null;
    this.contentEl.empty();
  }

  getViewData(): string {
    return this.store.serialize();
  }

  setViewData(data: string, clear: boolean): void {
    this.store = CanvasDataStore.parse(data);
    this.visibility = computeGraphVisibility(this.store.getDocument());
    const ext = this.store.getDocument()["x-canvas-2d"];
    this.inkLayer.setEnabled(this.plugin.settings.enableInkLayer);
    this.inkLayer.setStrokes(ext?.inkStrokes ?? []);

    if (clear) {
      this.animations.clear();
      this.pendingInitialFit = true;
    }

    if (this.containerElRef && this.renderer) {
      const rect = this.containerElRef.getBoundingClientRect();
      if (rect.width > 2 && rect.height > 2) {
        this.renderer.resize(rect.width, rect.height);
        if (this.pendingInitialFit && this.store.getNodes().length > 0) {
          this.pendingInitialFit = false;
          this.fitToView();
          return;
        }
      }
      this.renderer.markDirty();
    }
  }

  clear(): void {
    this.store = new CanvasDataStore();
    this.visibility = computeGraphVisibility(this.store.getDocument());
    this.animations.clear();
    this.pendingInitialFit = true;
    this.renderer?.markDirty();
  }

  private handleToggleGroupCollapse(groupId: string): void {
    const doc = this.store.getDocument();
    const res = toggleGroupCollapse(doc, groupId);
    if (!res) return;

    this.animations.animateGroupHeight(res.groupId, res.fromHeight, res.toHeight);
    if (res.action === "expand" && res.affectedNodes.length > 0) {
      this.animations.animateNodesFadeIn(res.affectedNodes.map((n) => n.id));
    }

    this.visibility = computeGraphVisibility(doc);
    this.renderer?.markDirty();
    this.requestSave();
  }

  private handleToggleMindmapCollapse(nodeId: string, side: EdgeSide): void {
    const doc = this.store.getDocument();
    const res = toggleMindmapCollapse(doc, nodeId, side);
    if (!res) return;

    if (res.action === "expand" && res.subtreeNodeIds.length > 0) {
      this.animations.animateNodesFadeIn(res.subtreeNodeIds);
    }

    this.visibility = computeGraphVisibility(doc);
    this.renderer?.markDirty();
    this.requestSave();
  }

  public fitToView(): void {
    if (!this.renderer) return;
    const bounds = computeDocumentBounds(this.store.getNodes());
    if (!bounds) return;
    const { width, height } = this.renderer.getSize();
    if (width < 2 || height < 2) return;
    this.input?.stopInertia();
    this.viewport.fitToBounds(bounds, width, height, 48);
    this.renderer.markDirty();
  }

  private zoomByStep(multiplier: number): void {
    if (!this.renderer) return;
    const { width, height } = this.renderer.getSize();
    this.input?.stopInertia();
    if (
      this.viewport.zoomAt(
        width / 2,
        height / 2,
        this.viewport.scale * multiplier,
      )
    ) {
      this.renderer.markDirty();
    }
  }

  private buildHudControls(overlay: HTMLDivElement): void {
    const hud = overlay.createDiv({ cls: "canvas-2d-hud" });

    const zoomInBtn = hud.createEl("button", {
      cls: "canvas-2d-hud-btn",
      text: "+",
      attr: { type: "button", "aria-label": "Zoom In" },
    });
    zoomInBtn.addEventListener("click", () => this.zoomByStep(1.25));

    const zoomOutBtn = hud.createEl("button", {
      cls: "canvas-2d-hud-btn",
      text: "−",
      attr: { type: "button", "aria-label": "Zoom Out" },
    });
    zoomOutBtn.addEventListener("click", () => this.zoomByStep(0.8));

    const fitBtn = hud.createEl("button", {
      cls: "canvas-2d-hud-btn",
      text: "⊡",
      attr: { type: "button", "aria-label": "Fit to View" },
    });
    fitBtn.addEventListener("click", () => this.fitToView());
  }

  private async switchToNativeCanvas(): Promise<void> {
    if (!this.file) return;
    this.plugin.markBypassAutoOpen(this.file.path, this.leaf);
    await this.leaf.setViewState({
      type: "canvas",
      state: { file: this.file.path },
    });
  }
}
