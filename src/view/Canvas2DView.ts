import { Menu, Notice, setIcon, SuggestModal, TextFileView, TFile, WorkspaceLeaf } from "obsidian";
import { BoardDocumentSession } from "../core/BoardDocumentSession";
import { EditingSession } from "../core/EditingSession";
import { CanvasDataStore } from "../core/CanvasDataStore";
import { BOARD_EXTENSION, PrimaryBoard } from "../core/PrimaryBoard";
import {
  computeGraphVisibility,
  toggleGroupCollapse,
  toggleMindmapCollapse,
  type GraphVisibilityState,
} from "../core/GraphEngine";
import type { CanvasNode, CardShapeType, EdgeSide } from "../core/types";
import { computeDocumentBounds, Viewport } from "../core/Viewport";
import { getNodeShape } from "../input/editingHandles";
import { InputController } from "../input/InputController";
import { AnimationEngine } from "../render/AnimationEngine";
import { Canvas2DRenderer, getEdgeMidpoint } from "../render/Canvas2DRenderer";
import { ReservedInkLayer } from "../render/InkLayer";
import type Canvas2DPlugin from "../main";
import { CardPropertiesModal } from "./CardPropertiesModal";

export const CANVAS_2D_VIEW_TYPE = "canvas-2d-view";

/**
 * Custom Obsidian FileView powered by HTML5 2D Canvas.
 * Targets 120Hz smooth pan/zoom on high-DPI Android tablets (e.g. Samsung Galaxy Tab S11).
 */
export class Canvas2DView extends TextFileView {
  private plugin: Canvas2DPlugin;
  private legacyStore = new CanvasDataStore();
  private session: BoardDocumentSession | null = null;
  private sessionFile: TFile | null = null;
  private unsubscribeBoard: (() => void) | null = null;
  private editingGesture = false;
  private get store(): CanvasDataStore { return this.session?.board.store ?? this.legacyStore; }
  private get board(): PrimaryBoard | null { return this.session?.board ?? null; }
  private get edits(): EditingSession { return this.session?.edits ?? this.legacyEdits; }
  private nativeActionEl: HTMLElement | null = null;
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
  private overlay: HTMLDivElement | null = null;
  private editor: {
    id: string;
    field: "text" | "label";
    el: HTMLTextAreaElement | HTMLInputElement;
    doneBtn: HTMLButtonElement | null;
    isFixed: boolean;
    pinnedTop: number;
    fullHeight: number;
    cleanupViewport?: () => void;
  } | null = null;
  private lastKeyboardHeight = 0;
  private cameraAnimRaf: number | null = null;
  private exitUnpinTimer: number | null = null;
  private toolbarRevealTimer: number | null = null;
  private undoActionEl: HTMLElement | null = null;
  private redoActionEl: HTMLElement | null = null;
  private creationDock: HTMLDivElement | null = null;
  private marqueeButton: HTMLButtonElement | null = null;
  private selectionToolbar: HTMLDivElement | null = null;
  private selectionActionsRow: HTMLDivElement | null = null;
  private selectionColorStrip: HTMLDivElement | null = null;
  private multiBadgeEl: HTMLSpanElement | null = null;
  private singleOnlyEls: HTMLElement[] = [];
  private openLinkButton: HTMLButtonElement | null = null;
  private linkPopover: HTMLDivElement | null = null;
  private shapeButton: HTMLButtonElement | null = null;
  private shapePopover: HTMLDivElement | null = null;
  private edgeToolbar: HTMLDivElement | null = null;
  private edgeActionsRow: HTMLDivElement | null = null;
  private edgeColorStrip: HTMLDivElement | null = null;
  private lastToolbarTargetKey = "";
  private undoToast: HTMLDivElement | null = null;
  private undoToastTimer: number | null = null;
  private legacyEdits = new EditingSession(() => this.legacyStore.getDocument(), () => {
    this.documentChanged();
    this.requestSave();
  });

  constructor(leaf: WorkspaceLeaf, plugin: Canvas2DPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return CANVAS_2D_VIEW_TYPE;
  }

  override canAcceptExtension(extension: string): boolean {
    return extension === BOARD_EXTENSION || extension === "canvas";
  }

  getDisplayText(): string {
    return this.file ? `${this.file.basename} (2D)` : "Canvas 2D";
  }

  getIcon(): string {
    return "layout-dashboard";
  }

  get primaryBoard(): PrimaryBoard | null {
    return this.board;
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    const wrapper = this.contentEl.createDiv({ cls: "canvas-2d-container" });
    this.containerElRef = wrapper;
    this.canvasEl = wrapper.createEl("canvas", { cls: "canvas-2d-surface" });
    const overlay = wrapper.createDiv({ cls: "canvas-2d-overlay-layer" });
    this.overlay = overlay;
    // Block horizontal swipe gestures on floating toolbars/swatches from opening Obsidian Mobile's side drawers
    const blockDrawerSwipe = (ev: Event) => { ev.stopPropagation(); };
    const blockDrawerMove = (ev: Event) => {
      ev.stopPropagation();
      // Keep vertical scroll working inside the link list popover while blocking horizontal drawer swipes elsewhere
      const target = ev.target as HTMLElement | null;
      if (!target?.closest?.(".canvas-2d-link-popover")) {
        ev.preventDefault();
      }
    };
    overlay.addEventListener("touchstart", blockDrawerSwipe, { passive: true });
    overlay.addEventListener("touchmove", blockDrawerMove, { passive: false });
    overlay.addEventListener("touchend", blockDrawerSwipe, { passive: true });

    this.buildHudControls(overlay);
    this.buildCreationDock(overlay);
    this.buildSelectionToolbar(overlay);
    this.buildShapePopover(overlay);
    this.buildLinkPopover(overlay);
    this.buildEdgeToolbar(overlay);
    this.buildUndoToast(overlay);
    wrapper.tabIndex = 0;
    this.registerDomEvent(wrapper, "keydown", (ev: KeyboardEvent) => {
      if (ev.target === this.editor?.el) return;
      if (ev.key === "Escape" && this.input) {
        this.input.cancelGesture();
        this.input.interaction.selectedNodeId = null;
        this.input.interaction.selectedEdgeId = null;
        this.closeShapePopover();
        this.renderer?.markDirty();
      }
      if ((ev.ctrlKey || ev.metaKey) && (ev.key.toLowerCase() === "z" || ev.key.toLowerCase() === "y")) {
        ev.preventDefault();
        this.runHistory(ev.shiftKey || ev.key.toLowerCase() === "y" ? "redo" : "undo");
      }
    });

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
        onBeforeGesture: () => {
          this.cancelCameraAnim();
          if (this.editor) {
            this.finishEditor();
            return true; // UX-001 #2: consume tap-outside strictly to finish editing
          }
          this.closeShapePopover();
          this.closeLinkPopover();
          wrapper.focus({ preventScroll: true });
          return false;
        },
        onBeginEdit: (id, mode) => {
          if (!this.claimEdit()) return;
          this.editingGesture = true;
          this.animations.clear();
          const size = this.renderer?.getSize();
          const bounds = size ? this.viewport.getVisibleWorldRect(size.width, size.height) : undefined;
          if (mode === "move") {
            const multiIds = this.input?.interaction.selectedNodeIds ?? [];
            if (multiIds.length > 1 && multiIds.includes(id)) {
              this.edits.beginMoveMany(multiIds, this.visibility.hiddenNodeIds, bounds);
            } else {
              this.edits.beginMove(id, this.visibility.hiddenNodeIds, bounds);
            }
          } else {
            this.edits.beginResize(id, this.visibility.hiddenNodeIds, bounds);
          }
        },
        onEditDelta: (id, mode, dx, dy, bypassSnap, corner) => {
          if (!this.editingGesture) return;
          const skipSnap = bypassSnap || this.plugin.settings.snapToObjects === false;
          if (mode === "move") {
            const guides = this.edits.move(dx, dy, this.viewport.scale, skipSnap);
            if (this.input) this.input.interaction.alignmentGuides = guides;
          } else {
            const guides = this.edits.resizeCorner(id, corner ?? "se", dx, dy, this.viewport.scale, skipSnap);
            if (this.input) this.input.interaction.alignmentGuides = guides;
          }
          this.visibility = computeGraphVisibility(this.store.getDocument());
        },
        onEndEdit: (cancel) => {
          if (!this.editingGesture) return;
          this.editingGesture = false;
          this.releaseEdit();
          if (cancel) this.edits.cancel(); else this.edits.commit();
        },
        onEditText: (id) => this.openEditor(id),
        onConnect: (from, to, fromSide) => { if (this.canEdit()) this.edits.connect(from, to, fromSide); },
        onQuickBranch: (from, side, targetCenter) => {
          if (!this.canEdit()) return;
          const newId = this.edits.quickBranch(from, side, targetCenter);
          if (newId && this.input) {
            this.input.interaction.selectedNodeId = newId;
            this.input.interaction.selectedEdgeId = null;
            this.openEditor(newId);
            this.renderer?.markDirty();
          }
        },
        onReconnectEdge: (edgeId, end, targetNodeId) => {
          if (!this.canEdit()) return;
          this.edits.reconnectEdge(edgeId, end, targetNodeId);
        },
        onPenContext: (id, x, y) => this.showPenMenu(id, x, y),
        onMarqueeComplete: () => {
          this.marqueeButton?.removeClass("is-active");
          this.updateSelectionToolbar();
        },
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
        this.positionEditor();
        this.updateSelectionToolbar();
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

    // Header actions (V2: persistent Undo / Redo in top header bar so they never hide with bottom dock)
    this.undoActionEl = this.addAction("undo-2", "Undo", () => {
      this.runHistory("undo");
    });
    this.redoActionEl = this.addAction("redo-2", "Redo", () => {
      this.runHistory("redo");
    });
    this.updateHistoryButtons();

    this.addAction("maximize-2", "Fit Canvas to View", () => {
      this.fitToView();
    });

    this.nativeActionEl = this.addAction("layout-grid", "Switch to Native Canvas", () => {
      void this.switchToNativeCanvas().catch(error => new Notice(String(error), 10000));
    });
    this.updateNativeAction();
  }

  override async onClose(): Promise<void> {
    this.cancelCameraAnim();
    this.clearExitTimers();
    this.finishEditor(false, true);
    this.restorePinnedContainer();
    this.input?.cancelGesture();
    if (this.session && this.sessionFile) {
      try {
        await this.detachBoard(true);
      } catch (error) {
        new Notice(`Could not save board or recovery copy: ${String(error)}`, 10000);
      }
    }
    if (this.undoToastTimer !== null) {
      window.clearTimeout(this.undoToastTimer);
      this.undoToastTimer = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.input?.destroy();
    this.input = null;
    this.renderer?.destroy();
    this.renderer = null;
    this.canvasEl = null;
    this.containerElRef = null;
    this.overlay = null;
    this.undoActionEl = null;
    this.redoActionEl = null;
    this.creationDock = null;
    this.selectionToolbar = null;
    this.shapeButton = null;
    this.shapePopover = null;
    this.edgeToolbar = null;
    this.undoToast = null;
    this.contentEl.empty();
  }

  getViewData(): string {
    return this.board?.serialize() ?? this.store.serialize();
  }

  override async onUnloadFile(file: TFile): Promise<void> {
    this.finishEditor();
    this.input?.cancelGesture();
    if (this.sessionFile === file) {
      await this.detachBoard(true);
      this.clear();
    } else {
      await super.onUnloadFile(file);
    }
  }

  private async detachBoard(flush: boolean): Promise<void> {
    const session = this.session;
    const file = this.sessionFile;
    if (!session || !file) return;
    // Detach synchronously so concurrent onUnloadFile/onClose only release once.
    this.unsubscribeBoard?.();
    this.unsubscribeBoard = null;
    this.session = null;
    this.sessionFile = null;
    if (session.owner === this) session.owner = null;
    if (session.clientCount !== 0) return;
    if (flush) {
      try {
        await session.save();
      } catch {
        await this.writeRecoveryCopy(file, session.board);
      }
    }
    if (session.clientCount === 0 && this.plugin.boardSessions.get(file) === session) {
      this.plugin.boardSessions.delete(file);
    }
  }

  override save(clear?: boolean): Promise<void> {
    if (this.file && !this.canAcceptExtension(this.file.extension)) return Promise.resolve();
    if (this.file?.extension !== BOARD_EXTENSION) return super.save(clear);
    return (this.session?.save() ?? Promise.resolve()).then(() => {
      if (clear) this.clear();
    });
  }

  async saveRecoveryCopy(source = this.file): Promise<void> {
    if (this.board && source) await this.writeRecoveryCopy(source, this.board);
  }

  private async writeRecoveryCopy(source: TFile, board: PrimaryBoard): Promise<void> {
    const file = await this.plugin.createBoardCopy(source.parent?.path, `${source.basename} (recovery)`,
      BOARD_EXTENSION, board.recoveryCopy(crypto.randomUUID()));
    new Notice(`Saved recovery copy: ${file.path}`, 10000);
  }

  private canEdit(): boolean {
    return !this.session?.owner || this.session.owner === this;
  }

  private claimEdit(): boolean {
    if (!this.canEdit()) return false;
    if (this.session) this.session.owner = this;
    return true;
  }

  private releaseEdit(): void {
    if (this.session?.owner === this) this.session.owner = null;
  }

  private updateNativeAction(): void {
    if (this.nativeActionEl) {
      this.nativeActionEl.hidden = this.file?.extension !== "canvas" || !this.plugin.hasNativeCanvas();
    }
  }

  setViewData(data: string, clear: boolean): void {
    if (this.file && !this.canAcceptExtension(this.file.extension)) {
      throw new Error(`Unsupported board extension. Rename primary board files to .${BOARD_EXTENSION}.`);
    }
    if (this.file?.extension === BOARD_EXTENSION) {
      const file = this.file;
      if (this.sessionFile === file && this.session) {
        this.session.receive(data);
        return;
      }
      const sessions = this.plugin.boardSessions;
      let session = sessions.get(file);
      if (session) session.receive(data);
      else {
        session = new BoardDocumentSession(PrimaryBoard.parse(data), data,
          replace => this.app.vault.process(file, replace), error => new Notice(String(error), 10000));
        sessions.set(file, session);
      }
      this.input?.cancelGesture();
      this.finishEditor(true);
      this.session = session;
      this.sessionFile = file;
      this.unsubscribeBoard = session.subscribe(this.documentChanged);
    } else {
      this.input?.cancelGesture();
      this.finishEditor(true);
      this.legacyEdits.reset();
      this.legacyStore = CanvasDataStore.parse(data);
    }
    this.updateNativeAction();
    if (this.input) this.input.interaction.selectedNodeId = null;
    this.updateHistoryButtons();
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
    this.input?.cancelGesture();
    this.finishEditor(true);
    void this.detachBoard(true).catch(error => new Notice(String(error), 10000));
    this.legacyEdits.reset();
    this.legacyStore = new CanvasDataStore();
    if (this.input) this.input.interaction.selectedNodeId = null;
    this.updateHistoryButtons();
    this.visibility = computeGraphVisibility(this.store.getDocument());
    this.animations.clear();
    this.pendingInitialFit = true;
    this.renderer?.markDirty();
  }

  private handleToggleGroupCollapse(groupId: string): void {
    if (!this.canEdit()) return;
    this.edits.begin();
    const doc = this.store.getDocument();
    const res = toggleGroupCollapse(doc, groupId);
    if (!res) { this.edits.cancel(); return; }

    this.animations.animateGroupHeight(res.groupId, res.fromHeight, res.toHeight);
    if (res.action === "expand" && res.affectedNodes.length > 0) {
      this.animations.animateNodesFadeIn(res.affectedNodes.map((n) => n.id));
    }

    this.visibility = computeGraphVisibility(doc);
    this.renderer?.markDirty();
    this.edits.commit();
  }

  private handleToggleMindmapCollapse(nodeId: string, side: EdgeSide): void {
    if (!this.canEdit()) return;
    this.edits.begin();
    const doc = this.store.getDocument();
    const res = toggleMindmapCollapse(doc, nodeId, side);
    if (!res) { this.edits.cancel(); return; }

    if (res.action === "expand" && res.subtreeNodeIds.length > 0) {
      this.animations.animateNodesFadeIn(res.subtreeNodeIds);
    }

    this.visibility = computeGraphVisibility(doc);
    this.renderer?.markDirty();
    this.edits.commit();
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
    if (!this.file || !this.file.path.endsWith(".canvas") ||
      this.plugin.hasNativeCanvas?.() === false) return;
    this.cancelCameraAnim();
    this.clearExitTimers();
    this.finishEditor(false, true);
    this.restorePinnedContainer();
    this.input?.cancelGesture();
    await this.save();
    this.plugin.markBypassAutoOpen(this.file.path, this.leaf);
    await this.leaf.setViewState({
      type: "canvas",
      state: { file: this.file.path },
    });
  }

  private documentChanged = (): void => {
    this.visibility = computeGraphVisibility(this.store.getDocument());
    const ext = this.store.getDocument()["x-canvas-2d"];
    this.inkLayer.setStrokes(ext?.inkStrokes ?? []);
    this.renderer?.markDirty();
    this.updateHistoryButtons();
    this.updateSelectionToolbar();
  };

  private updateHistoryButtons(): void {
    if (this.undoActionEl) {
      this.undoActionEl.toggleClass("is-disabled", !this.edits.canUndo);
      this.undoActionEl.style.opacity = this.edits.canUndo ? "1" : "0.35";
    }
    if (this.redoActionEl) {
      this.redoActionEl.toggleClass("is-disabled", !this.edits.canRedo);
      this.redoActionEl.style.opacity = this.edits.canRedo ? "1" : "0.35";
    }
  }

  private runHistory(action: "undo" | "redo"): void {
    if (!this.canEdit()) return;
    this.input?.cancelGesture();
    this.finishEditor();
    this.closeShapePopover();
    this.hideUndoToast();
    this.animations.clear();
    this.edits[action]();
    if (this.input) {
      if (!this.store.getNodes().some(n => n.id === this.input?.interaction.selectedNodeId)) {
        this.input.interaction.selectedNodeId = null;
      }
      if (!this.store.getDocument().edges.some(e => e.id === this.input?.interaction.selectedEdgeId)) {
        this.input.interaction.selectedEdgeId = null;
      }
    }
    this.updateHistoryButtons();
    this.updateSelectionToolbar();
  }

  private cancelCameraAnim(): void {
    if (this.cameraAnimRaf !== null) {
      window.cancelAnimationFrame(this.cameraAnimRaf);
      this.cameraAnimRaf = null;
    }
  }

  private clearExitTimers(): void {
    if (this.exitUnpinTimer !== null) {
      window.clearTimeout(this.exitUnpinTimer);
      this.exitUnpinTimer = null;
    }
    if (this.toolbarRevealTimer !== null) {
      window.clearTimeout(this.toolbarRevealTimer);
      this.toolbarRevealTimer = null;
    }
  }

  private restorePinnedContainer(): void {
    if (!this.containerElRef) return;
    this.containerElRef.removeClass("is-editing-pinned");
    this.containerElRef.style.removeProperty("--canvas-2d-edit-top");
    this.containerElRef.style.removeProperty("--canvas-2d-edit-height");
    this.containerElRef.style.top = "";
    this.containerElRef.style.height = "";
    if (this.containerElRef.parentElement !== this.contentEl) {
      this.contentEl.appendChild(this.containerElRef);
    }
    const rect = this.containerElRef.getBoundingClientRect();
    if (rect.width > 2 && rect.height > 2) {
      this.renderer?.resize(rect.width, rect.height);
    }
  }

  /**
   * Unified dolly-in / pan camera animation using Apple-style easeOutQuint with distance-aware duration.
   * Interpolates the anchor's screen position and scale jointly so the card glides in a true straight line.
   */
  private animateCameraToAnchor(
    anchorWorld: { x: number; y: number },
    targetLocalX: number,
    targetLocalY: number,
    targetScale: number,
    durationMs?: number,
    onTick?: () => void,
    onDone?: () => void,
  ): void {
    this.cancelCameraAnim();
    const clampedTargetScale = this.viewport.clampScale(targetScale);
    const startScale = this.viewport.scale;
    const startScreen = this.viewport.worldToScreen(anchorWorld.x, anchorWorld.y);
    const dx = targetLocalX - startScreen.x;
    const dy = targetLocalY - startScreen.y;
    const dScale = clampedTargetScale - startScale;

    if (Math.abs(dx) <= 1.5 && Math.abs(dy) <= 1.5 && Math.abs(dScale) <= 0.002) {
      onTick?.();
      onDone?.();
      return;
    }

    const dist = Math.hypot(dx, dy);
    const computedDuration = durationMs ?? Math.max(280, Math.min(480, Math.round(240 + dist * 0.28 + Math.abs(dScale) * 260)));
    if (computedDuration <= 0 || typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
      this.viewport.scale = clampedTargetScale;
      this.viewport.offsetX = targetLocalX - anchorWorld.x * clampedTargetScale;
      this.viewport.offsetY = targetLocalY - anchorWorld.y * clampedTargetScale;
      this.renderer?.markDirty();
      onTick?.();
      onDone?.();
      return;
    }

    const startTime = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / computedDuration);
      const eased = 1 - Math.pow(1 - t, 5); // easeOutQuint: crisp launch, silky cushioned settle
      const curScale = startScale + dScale * eased;
      const curScreenX = startScreen.x + dx * eased;
      const curScreenY = startScreen.y + dy * eased;
      this.viewport.scale = curScale;
      this.viewport.offsetX = curScreenX - anchorWorld.x * curScale;
      this.viewport.offsetY = curScreenY - anchorWorld.y * curScale;
      this.renderer?.markDirty();
      onTick?.();
      if (t < 1) {
        this.cameraAnimRaf = window.requestAnimationFrame(step);
      } else {
        this.cameraAnimRaf = null;
        onDone?.();
      }
    };
    this.cameraAnimRaf = window.requestAnimationFrame(step);
  }

  private openEditor(id: string): void {
    this.cancelCameraAnim();
    this.clearExitTimers();
    this.finishEditor(false, true);
    this.restorePinnedContainer();
    this.closeShapePopover();
    const node = this.store.getNodes().find(n => n.id === id && (n.type === "text" || n.type === "group"));
    if (!node || !this.overlay || !this.claimEdit()) return;
    const isGroup = node.type === "group";
    const field: "text" | "label" = isGroup ? "label" : "text";

    this.edits.begin();

    // True Lark-style inline node editing when mounted in real DOM:
    // Mount fixed on document.body with real scaled dimensions (ZERO CSS transform:scale)
    // and dolly-in smoothly to the net visible viewport center (below header, above soft keyboard).
    const canMountFixed = !!this.canvasEl && typeof document !== "undefined" && !!document.body;
    let el: HTMLTextAreaElement | HTMLInputElement;
    let doneBtn: HTMLButtonElement | null = null;
    let cleanupViewport: (() => void) | undefined;
    let startInitialCenter: (() => void) | null = null;
    let pinnedTop = 0;
    let fullHeight = typeof window !== "undefined" ? window.innerHeight : 0;

    if (canMountFixed) {
      // Measure true top below Obsidian view header BEFORE reparenting so we never cover status/tab/header bars
      const headerRect = this.containerEl?.querySelector(".view-header")?.getBoundingClientRect();
      const contentRect = this.contentEl?.getBoundingClientRect();
      pinnedTop = Math.max(
        0,
        Math.round(
          (headerRect && headerRect.bottom > 0 ? headerRect.bottom : 0) ||
          (contentRect && contentRect.top > 0 ? contentRect.top : 0),
        ),
      );
      fullHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
      const estimatedKb = this.lastKeyboardHeight > 120 ? this.lastKeyboardHeight : Math.round(fullHeight * 0.37);
      // Unified target scale: dolly-in smoothly if currently zoomed far out in Overview
      const targetScale = this.viewport.scale < 0.75 ? 0.85 : this.viewport.scale;

      // Escape Obsidian Mobile's compressed/overflow-hidden workspace ancestors (contain/transform)
      // by temporarily reparenting the canvas container directly onto document.body while editing.
      if (this.containerElRef) {
        document.body.appendChild(this.containerElRef);
        this.containerElRef.addClass("is-editing-pinned");
        this.containerElRef.style.setProperty("--canvas-2d-edit-top", `${pinnedTop}px`);
      }

      if (isGroup) {
        el = document.body.createEl("input", {
          cls: "canvas-2d-inline-editor is-group-label",
          attr: { type: "text", "aria-label": "Edit group name", spellcheck: "false", placeholder: "輸入群組名稱..." },
        });
      } else {
        el = document.body.createEl("textarea", {
          cls: "canvas-2d-inline-editor",
          attr: { "aria-label": "Edit card text", spellcheck: "false", placeholder: "輸入內容..." },
        });
      }
      doneBtn = document.body.createEl("button", {
        cls: "canvas-2d-inline-done",
        text: "完成 ✓",
        attr: { type: "button", "aria-label": "Finish editing" },
      });
      doneBtn.addEventListener("pointerdown", ev => { ev.preventDefault(); this.finishEditor(); });

      // Measure net visible viewport bottom (strictly above Android soft keyboard).
      const getVisibleViewportMetrics = () => {
        const vv = window.visualViewport;
        const candidates: number[] = [];
        if (vv && vv.height > 100) candidates.push(vv.offsetTop + vv.height);
        if (window.innerHeight > 100) candidates.push(window.innerHeight);
        if (document.documentElement?.clientHeight > 100) candidates.push(document.documentElement.clientHeight);
        const appBottom = document.querySelector(".app-container")?.getBoundingClientRect().bottom;
        if (appBottom && appBottom > pinnedTop + 140) candidates.push(appBottom);
        const measuredBottom = candidates.length > 0 ? Math.min(...candidates) : fullHeight;
        const kbDelta = fullHeight - measuredBottom;
        const keyboardOpen = kbDelta > 120;
        if (keyboardOpen) {
          this.lastKeyboardHeight = Math.round(kbDelta);
        }
        const effectiveBottom = keyboardOpen ? measuredBottom : Math.max(pinnedTop + 200, fullHeight - estimatedKb);
        const containerBottom = keyboardOpen ? measuredBottom : fullHeight;
        const visibleLeft = vv ? vv.offsetLeft : 0;
        const visibleWidth = vv ? vv.width : window.innerWidth;
        return { visibleTop: pinnedTop, visibleBottom: effectiveBottom, containerBottom, visibleLeft, visibleWidth };
      };

      const centerInVisibleViewport = (overrideDurationMs?: number) => {
        if (!this.canvasEl || !this.editor) return;
        const { visibleTop, visibleBottom, containerBottom, visibleLeft, visibleWidth } = getVisibleViewportMetrics();
        const containerH = Math.max(180, Math.round(containerBottom - visibleTop));
        const availH = Math.max(180, Math.round(visibleBottom - visibleTop));

        if (this.containerElRef) {
          this.containerElRef.style.setProperty("--canvas-2d-edit-top", `${visibleTop}px`);
          this.containerElRef.style.setProperty("--canvas-2d-edit-height", `${containerH}px`);
          this.renderer?.resize(Math.round(visibleWidth), containerH);
        }

        const canvasRect = this.canvasEl.getBoundingClientRect();
        const anchor = this.getEditorWorldAnchor(node);
        const targetLocalX = visibleLeft + visibleWidth / 2 - canvasRect.left;
        const targetLocalY = visibleTop + availH / 2 + 12 - canvasRect.top;

        this.animateCameraToAnchor(
          anchor,
          targetLocalX,
          targetLocalY,
          targetScale,
          overrideDurationMs,
          () => this.positionEditor(),
        );
      };

      const onViewportChange = () => centerInVisibleViewport(180);
      startInitialCenter = () => centerInVisibleViewport();

      const vv = window.visualViewport;
      const settleTimer = window.setTimeout(() => centerInVisibleViewport(180), 460);
      vv?.addEventListener("resize", onViewportChange);
      vv?.addEventListener("scroll", onViewportChange);
      window.addEventListener("resize", onViewportChange);
      cleanupViewport = () => {
        window.clearTimeout(settleTimer);
        vv?.removeEventListener("resize", onViewportChange);
        vv?.removeEventListener("scroll", onViewportChange);
        window.removeEventListener("resize", onViewportChange);
      };
    } else {
      // Unit-test fallback when only overlay stub exists
      el = this.overlay.createEl("textarea", {
        cls: "canvas-2d-text-editor",
        attr: { "aria-label": isGroup ? "Edit group name" : "Edit card text", spellcheck: "false" },
      });
    }

    el.value = String(isGroup ? (node.label ?? "") : (node.text ?? ""));
    this.editor = { id, field, el, doneBtn, isFixed: canMountFixed, pinnedTop, fullHeight, cleanupViewport };
    el.addEventListener("input", () => {
      if (isGroup) node.label = el.value;
      else node.text = el.value;
      this.renderer?.markDirty();
      if (!this.board) this.requestSave();
    });
    (el as HTMLElement).addEventListener("keydown", (ev: KeyboardEvent) => {
      ev.stopPropagation();
      if (ev.isComposing) return;
      if (ev.key === "Escape") { ev.preventDefault(); this.finishEditor(true); }
      if (isGroup && ev.key === "Enter") { ev.preventDefault(); this.finishEditor(); }
      if (!isGroup && (ev.ctrlKey || ev.metaKey) && ev.key === "Enter") { ev.preventDefault(); this.finishEditor(); }
    });
    if (!canMountFixed) {
      el.addEventListener("blur", () => this.finishEditor());
    }
    this.positionEditor();
    this.updateSelectionToolbar();
    el.focus({ preventScroll: true });
    // Launch unified distance-aware dolly-in immediately alongside the keyboard animation
    startInitialCenter?.();
  }

  private getEditorWorldAnchor(node: CanvasNode): { x: number; y: number } {
    if (node.type === "group") {
      if (node.collapsed) {
        return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
      }
      const titleW = Math.min(node.width, 320);
      return { x: node.x + titleW / 2, y: node.y - 16 };
    }
    return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
  }

  private positionEditor(): void {
    if (!this.editor) return;
    const node = this.store.getNodes().find(n => n.id === this.editor?.id);
    if (!node) return;
    const point = this.viewport.worldToScreen(node.x, node.y);

    if (this.editor.isFixed && this.canvasEl) {
      const rect = this.canvasEl.getBoundingClientRect();
      const s = this.viewport.scale;
      if (this.editor.field === "label") {
        const w = Math.max(220, Math.min(440, Math.round(node.width * s)));
        const h = 44;
        const left = Math.round(rect.left + point.x);
        const top = node.collapsed
          ? Math.round(rect.top + point.y + Math.max(6, (node.height * s - h) / 2))
          : Math.round(rect.top + point.y - h - 6);
        Object.assign(this.editor.el.style, {
          left: `${left}px`,
          top: `${top}px`,
          width: `${w}px`,
          height: `${h}px`,
          fontSize: `${Math.max(14, Math.min(18, Math.round(15 * s)))}px`,
          lineHeight: "24px",
          padding: "8px 14px",
        });
        if (this.editor.doneBtn) {
          Object.assign(this.editor.doneBtn.style, {
            left: `${Math.round(left + w + 8)}px`,
            top: `${Math.round(top + 5)}px`,
          });
        }
        return;
      }

      const w = Math.max(140, Math.round(node.width * s));
      const h = Math.max(72, Math.round(node.height * s));
      const left = Math.round(rect.left + point.x);
      const top = Math.round(rect.top + point.y);
      const fontSize = Math.max(13, Math.min(20, Math.round(14 * s)));
      const pad = Math.max(10, Math.min(18, Math.round(14 * s)));
      Object.assign(this.editor.el.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${w}px`,
        height: `${h}px`,
        fontSize: `${fontSize}px`,
        lineHeight: `${Math.round(fontSize * 1.48)}px`,
        padding: `${pad}px`,
      });
      if (this.editor.doneBtn) {
        Object.assign(this.editor.doneBtn.style, {
          left: `${Math.max(12, left + w - 76)}px`,
          top: `${Math.max(12, top - 42)}px`,
        });
      }
      return;
    }

    Object.assign(this.editor.el.style, {
      left: `${point.x}px`, top: `${point.y}px`, width: `${node.width}px`, height: `${node.height}px`,
      transform: `scale(${this.viewport.scale})`,
    });
  }

  private finishEditor(cancel = false, immediate = false): void {
    if (!this.editor) return;
    const { id, el, doneBtn, isFixed, pinnedTop, fullHeight, cleanupViewport } = this.editor;
    this.editor = null;
    cleanupViewport?.();
    this.cancelCameraAnim();
    this.clearExitTimers();

    this.releaseEdit();
    if (cancel) this.edits.cancel(); else this.edits.commit();

    if (!isFixed || immediate) {
      this.restorePinnedContainer();
      el.remove();
      doneBtn?.remove();
      this.updateSelectionToolbar();
      return;
    }

    // 3-step graceful exit (Option B: keep current zoom, smoothly recenter into full-screen viewport)
    // Step 1: Dismiss soft keyboard and softly fade out inline input + Done button (140ms)
    el.blur();
    el.addClass("is-exiting");
    doneBtn?.addClass("is-exiting");
    window.setTimeout(() => {
      el.remove();
      doneBtn?.remove();
    }, 150);

    // Hide toolbar briefly so it doesn't collide with the fading editor; reveal after fade completes
    if (this.selectionToolbar) this.selectionToolbar.hidden = true;

    // Step 2: Expand pinned canvas to full viewport immediately (no bottom flash as keyboard drops)
    // and smoothly glide the edited card/group into full-screen visual center at current scale
    const targetH = Math.max(200, Math.round(fullHeight - pinnedTop));
    const targetW = Math.round(window.visualViewport?.width ?? window.innerWidth);
    if (this.containerElRef) {
      this.containerElRef.style.setProperty("--canvas-2d-edit-top", `${pinnedTop}px`);
      this.containerElRef.style.setProperty("--canvas-2d-edit-height", `${targetH}px`);
      this.renderer?.resize(targetW, targetH);
    }

    const node = this.store.getNodes().find(n => n.id === id);
    const finishUnpin = () => {
      this.exitUnpinTimer = window.setTimeout(() => {
        this.exitUnpinTimer = null;
        if (!this.editor) {
          this.restorePinnedContainer();
          this.updateSelectionToolbar();
        }
      }, 60);
    };

    if (node && this.canvasEl) {
      const anchor = this.getEditorWorldAnchor(node);
      this.animateCameraToAnchor(
        anchor,
        targetW / 2,
        targetH / 2,
        this.viewport.scale,
        360,
        () => {
          if (this.selectionToolbar && !this.selectionToolbar.hidden) {
            this.updateSelectionToolbar();
          }
        },
        finishUnpin,
      );
    } else {
      finishUnpin();
    }

    // Step 3: Reveal above-card floating toolbar gently once editor fade-out completes
    this.toolbarRevealTimer = window.setTimeout(() => {
      this.toolbarRevealTimer = null;
      if (!this.editor) this.updateSelectionToolbar();
    }, 150);
  }

  private createCard(type: "text" | "file" | "group", file?: string): void {
    if (!this.canEdit()) return;
    this.input?.cancelGesture();
    this.finishEditor();
    if (!this.renderer) return;
    const size = this.renderer.getSize();
    const center = this.viewport.screenToWorld(size.width / 2, size.height / 2);
    const id = this.edits.add(type, center.x - (type === "group" ? 300 : 160),
      center.y - (type === "group" ? 200 : 100), file);
    if (this.input) this.input.interaction.selectedNodeId = id;
    if (type === "text") this.openEditor(id);
    this.renderer.markDirty();
  }

  private buildCreationDock(overlay: HTMLDivElement): void {
    const dock = overlay.createDiv({ cls: "canvas-2d-creation-dock", attr: { role: "toolbar", "aria-label": "Canvas editing" } });
    this.creationDock = dock;
    const button = (label: string, icon: string, action: () => void) => {
      const el = dock.createEl("button", { cls: "canvas-2d-bar-btn", attr: { type: "button", "aria-label": label, title: label } });
      setIcon(el, icon);
      el.addEventListener("click", action);
      return el;
    };
    button("Add text card", "type", () => this.createCard("text"));
    button("Add file card", "file-plus", () => {
      const view = this;
      new class extends SuggestModal<TFile> {
        getSuggestions(query: string): TFile[] {
          return view.app.vault.getFiles().filter(file => file.path.toLowerCase().includes(query.toLowerCase()));
        }
        renderSuggestion(file: TFile, el: HTMLElement): void { el.setText(file.path); }
        onChooseSuggestion(file: TFile): void { view.createCard("file", file.path); }
      }(this.app).open();
    });
    button("Add group", "group", () => this.createCard("group"));
    this.marqueeButton = button("Marquee multi-select", "box-select", () => {
      if (!this.input) return;
      this.input.marqueeMode = !this.input.marqueeMode;
      this.marqueeButton?.toggleClass("is-active", this.input.marqueeMode);
      if (this.input.marqueeMode) {
        this.input.interaction.selectedNodeId = null;
        this.input.interaction.selectedNodeIds = [];
        this.input.interaction.selectedEdgeId = null;
        this.renderer?.markDirty();
        this.updateSelectionToolbar();
      }
    });
    this.updateHistoryButtons();
  }

  private showPenMenu(id: string | null, x: number, y: number): void {
    const menu = new Menu();
    const node = this.store.getNodes().find(n => n.id === id);
    if (node) {
      menu.addItem(item => item.setTitle("Edit card").setIcon("pencil").onClick(() => this.editCard(node.id)));
      menu.addItem(item => item.setTitle("Card color").setIcon("palette").onClick(() => this.showColorMenu(node.id, x, y)));
      if (node.type !== "group") {
        menu.addItem(item => item.setTitle("Duplicate card").setIcon("copy").onClick(() => this.duplicateCard(node.id)));
        const outgoingSides = this.visibility.mindmapHandles.filter(h => h.nodeId === node.id);
        for (const h of outgoingSides) {
          menu.addItem(item =>
            item.setTitle(h.collapsed ? `Expand ${h.side} subtree (${h.subtreeCount})` : `Collapse ${h.side} subtree`)
              .setIcon(h.collapsed ? "chevron-right" : "minus")
              .onClick(() => this.handleToggleMindmapCollapse(node.id, h.side)),
          );
        }
      }
      menu.addItem(item => item.setTitle(node.type === "group" ? "Remove group frame" : "Delete card").setIcon("trash-2").onClick(() => this.deleteCard(node.id)));
    }
    menu.addItem(item => item.setTitle("Align while dragging").setIcon("align-center")
      .setChecked(this.plugin.settings.snapToObjects !== false).onClick(() => {
        this.plugin.settings.snapToObjects = this.plugin.settings.snapToObjects === false;
        void this.plugin.saveSettings();
      }));
    menu.addItem(item => item.setTitle("Undo").setIcon("undo-2").setDisabled(!this.edits.canUndo).onClick(() => this.runHistory("undo")));
    menu.addItem(item => item.setTitle("Redo").setIcon("redo-2").setDisabled(!this.edits.canRedo).onClick(() => this.runHistory("redo")));
    menu.addItem(item => item.setTitle("Ink layer (reserved)").setIcon("pen-tool").setChecked(this.inkLayer.enabled).onClick(() => {
      this.inkLayer.setEnabled(!this.inkLayer.enabled);
      this.renderer?.markDirty();
      new Notice("Ink layer visibility toggled. Freehand drawing is planned for a future milestone.");
    }));
    menu.showAtPosition({ x, y });
  }

  private editCard(id: string): void {
    this.input?.cancelGesture();
    this.finishEditor();
    const node = this.store.getNodes().find(n => n.id === id);
    if (!node) return;
    if (node.type === "text" || node.type === "group") { this.openEditor(id); return; }
    const field = node.type === "group" ? "label" : node.type === "file" ? "file" : node.type === "link" ? "url" : null;
    if (!field) return;
    const originalFile = this.file?.path;
    const label = field === "label" ? "Group name" : field === "file" ? "File path" : "Link URL";
    new CardPropertiesModal(this.app, label, String(node[field] ?? ""), value => {
      // The view can navigate to another file while a native dialog is open.
      if (this.file?.path !== originalFile || !this.canEdit()) return;
      this.finishEditor();
      this.input?.cancelGesture();
      this.edits.updateNode(id, { [field]: field === "label" ? value : value.trim() });
    }, field === "label").open();
  }

  private deleteCard(id: string): void {
    if (!this.canEdit()) return;
    this.finishEditor();
    this.closeShapePopover();
    this.input?.cancelGesture();
    this.animations.clear();
    const isGroup = this.store.getNodes().find(n => n.id === id)?.type === "group";
    this.edits.removeNode(id);
    if (this.input) this.input.interaction.selectedNodeId = null;
    this.updateSelectionToolbar();
    this.showUndoToast(isGroup ? "已移除群組框" : "已刪除卡片");
  }

  private duplicateCard(id: string): void {
    if (!this.canEdit()) return;
    this.finishEditor();
    this.closeShapePopover();
    this.input?.cancelGesture();
    const newId = this.edits.duplicateNode(id);
    if (newId && this.input) {
      this.input.interaction.selectedNodeId = newId;
      this.input.interaction.selectedEdgeId = null;
      this.renderer?.markDirty();
      this.updateSelectionToolbar();
    }
  }

  private deleteEdge(id: string): void {
    if (!this.canEdit()) return;
    this.input?.cancelGesture();
    this.edits.removeEdge(id);
    if (this.input) this.input.interaction.selectedEdgeId = null;
    this.updateSelectionToolbar();
    this.showUndoToast("已刪除連線");
  }

  private editEdgeLabel(id: string): void {
    const edge = this.store.getDocument().edges.find(e => e.id === id);
    if (!edge) return;
    const originalFile = this.file?.path;
    new CardPropertiesModal(this.app, "Edge label", String(edge.label ?? ""), value => {
      if (this.file?.path !== originalFile || !this.canEdit()) return;
      this.edits.updateEdge(id, { label: value.trim() });
    }, true).open();
  }

  private cycleEdgeArrowStyle(id: string): void {
    if (!this.canEdit()) return;
    const edge = this.store.getDocument().edges.find(e => e.id === id);
    if (!edge) return;
    const hasFrom = edge.fromEnd === "arrow";
    const hasTo = edge.toEnd !== "none";
    if (!hasFrom && hasTo) this.edits.updateEdge(id, { fromEnd: "arrow", toEnd: "arrow" });
    else if (hasFrom && hasTo) this.edits.updateEdge(id, { fromEnd: "none", toEnd: "none" });
    else this.edits.updateEdge(id, { fromEnd: "none", toEnd: "arrow" });
  }

  private showEdgeColorMenu(id: string, x: number, y: number): void {
    const originalFile = this.file?.path;
    const menu = new Menu();
    const colors = [null, "1", "2", "3", "4", "5", "6"];
    for (const color of colors) {
      menu.addItem(item => item.setTitle(color === null ? "Default color" : `Canvas color ${color}`)
        .setChecked((this.store.getDocument().edges.find(e => e.id === id)?.color ?? null) === color)
        .onClick(() => {
          if (this.file?.path === originalFile && this.canEdit()) this.edits.updateEdge(id, { color });
        }));
    }
    menu.showAtPosition({ x, y });
  }

  private showColorMenu(id: string, x: number, y: number): void {
    this.finishEditor();
    this.closeShapePopover();
    this.input?.cancelGesture();
    const originalFile = this.file?.path;
    const menu = new Menu();
    const colors = [null, "1", "2", "3", "4", "5", "6"];
    for (const color of colors) {
      menu.addItem(item => item.setTitle(color === null ? "Default color" : `Canvas color ${color}`)
        .setChecked((this.store.getNodes().find(n => n.id === id)?.color ?? null) === color)
        .onClick(() => {
          if (this.file?.path === originalFile && this.canEdit()) this.edits.updateNode(id, { color });
        }));
    }
    menu.showAtPosition({ x, y });
  }

  private getActiveNodeIds(): string[] {
    const multi = this.input?.interaction.selectedNodeIds ?? [];
    if (multi.length > 1) return multi;
    const single = this.input?.interaction.selectedNodeId;
    return single ? [single] : [];
  }

  private extractCardLinks(node: CanvasNode): Array<{ label: string; kind: "file" | "wikilink" | "url"; target: string; subpath?: string }> {
    if (node.type === "file") {
      const filePath = String(node.file ?? "");
      const subpath = typeof node.subpath === "string" ? node.subpath : undefined;
      if (!filePath) return [];
      const base = (filePath.split("/").pop() ?? filePath).replace(/\.md$/i, "");
      return [{ label: base, kind: "file", target: filePath, subpath }];
    }
    if (node.type === "link") {
      const url = String(node.url ?? "");
      return url ? [{ label: url, kind: "url", target: url }] : [];
    }
    if (node.type === "text") {
      const text = String(node.text ?? "");
      const links: Array<{ label: string; kind: "file" | "wikilink" | "url"; target: string }> = [];
      const seen = new Set<string>();
      const wikiRe = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
      let m: RegExpExecArray | null;
      while ((m = wikiRe.exec(text)) !== null) {
        const target = m[1].trim();
        const label = (m[2] ?? m[1]).trim();
        const key = `w:${target}`;
        if (target && !seen.has(key)) {
          seen.add(key);
          links.push({ label, kind: "wikilink", target });
        }
      }
      const urlRe = /https?:\/\/[^\s)>"']+/g;
      while ((m = urlRe.exec(text)) !== null) {
        const target = m[0];
        const key = `u:${target}`;
        if (!seen.has(key)) {
          seen.add(key);
          links.push({ label: target.replace(/^https?:\/\//, ""), kind: "url", target });
        }
      }
      return links;
    }
    return [];
  }

  private openCardLinkEntry(entry: { kind: "file" | "wikilink" | "url"; target: string; subpath?: string }): void {
    if (entry.kind === "url") {
      window.open(entry.target, "_blank", "noopener,noreferrer");
      return;
    }
    const linkText = entry.subpath ? `${entry.target}${entry.subpath}` : entry.target;
    void this.app.workspace.openLinkText(
      linkText,
      this.file?.path ?? "",
      this.plugin.settings.openLinksInNewTab,
    );
  }

  private buildColorStrip(
    parent: HTMLElement,
    onPick: (color: string | null) => void,
    onBack: () => void,
  ): HTMLDivElement {
    const strip = parent.createDiv({ cls: "canvas-2d-color-strip" });
    strip.hidden = true;
    const backBtn = strip.createEl("button", {
      cls: "canvas-2d-bar-btn",
      attr: { type: "button", title: "Back", "aria-label": "Back" },
    });
    setIcon(backBtn, "chevron-left");
    backBtn.addEventListener("pointerdown", ev => ev.preventDefault());
    backBtn.addEventListener("click", onBack);

    const palette: Array<{ id: string | null; label: string; hex: string | null }> = [
      { id: null, label: "預設", hex: null },
      { id: "1", label: "紅", hex: "#BF616A" },
      { id: "2", label: "橘", hex: "#D08770" },
      { id: "3", label: "黃", hex: "#EBCB8B" },
      { id: "4", label: "綠", hex: "#A3BE8C" },
      { id: "5", label: "冰藍", hex: "#88C0D0" },
      { id: "6", label: "紫", hex: "#B48EAD" },
    ];

    for (const c of palette) {
      const swatch = strip.createEl("button", {
        cls: "canvas-2d-color-swatch",
        attr: {
          type: "button",
          title: c.label,
          "aria-label": c.label,
          "data-color": c.id ?? "",
        },
      });
      if (c.hex) {
        swatch.style.setProperty("background", c.hex, "important");
        swatch.style.setProperty("border-color", "rgba(255,255,255,0.22)", "important");
      }
      swatch.addEventListener("pointerdown", ev => ev.preventDefault());
      swatch.addEventListener("click", () => {
        onPick(c.id);
        strip.querySelectorAll<HTMLButtonElement>(".canvas-2d-color-swatch").forEach(btn => {
          btn.toggleClass("is-active", (btn.dataset.color || null) === c.id);
        });
      });
    }
    return strip;
  }

  private setSelectionColorMode(open: boolean): void {
    if (!this.selectionActionsRow || !this.selectionColorStrip) return;
    if (open) {
      this.closeShapePopover();
      this.closeLinkPopover();
      const ids = this.getActiveNodeIds();
      const firstColor = ids.length === 1
        ? (this.store.getNodes().find(n => n.id === ids[0])?.color ?? null)
        : null;
      this.selectionColorStrip.querySelectorAll<HTMLButtonElement>(".canvas-2d-color-swatch").forEach(btn => {
        btn.toggleClass("is-active", (btn.dataset.color || null) === firstColor);
      });
    }
    this.selectionActionsRow.hidden = open;
    this.selectionColorStrip.hidden = !open;
  }

  private setEdgeColorMode(open: boolean): void {
    if (!this.edgeActionsRow || !this.edgeColorStrip) return;
    if (open) {
      const edgeId = this.input?.interaction.selectedEdgeId;
      const curColor = edgeId
        ? (this.store.getDocument().edges.find(e => e.id === edgeId)?.color ?? null)
        : null;
      this.edgeColorStrip.querySelectorAll<HTMLButtonElement>(".canvas-2d-color-swatch").forEach(btn => {
        btn.toggleClass("is-active", (btn.dataset.color || null) === curColor);
      });
    }
    this.edgeActionsRow.hidden = open;
    this.edgeColorStrip.hidden = !open;
  }

  private buildSelectionToolbar(overlay: HTMLDivElement): void {
    const toolbar = overlay.createDiv({ cls: "canvas-2d-selection-toolbar", attr: { role: "toolbar", "aria-label": "Selected card actions" } });
    this.selectionToolbar = toolbar;
    toolbar.hidden = true;
    const row = toolbar.createDiv({ cls: "canvas-2d-toolbar-row" });
    this.selectionActionsRow = row;
    this.singleOnlyEls = [];

    this.multiBadgeEl = row.createSpan({ cls: "canvas-2d-multi-badge", text: "" });
    this.multiBadgeEl.hidden = true;

    const add = (label: string, icon: string, action: (ids: string[], button: HTMLButtonElement) => void, extraCls = "", singleOnly = true) => {
      const button = row.createEl("button", { cls: `canvas-2d-bar-btn ${extraCls}`.trim(), attr: { type: "button", title: label, "aria-label": label } });
      setIcon(button, icon);
      button.addEventListener("pointerdown", event => event.preventDefault());
      button.addEventListener("click", () => {
        const ids = this.getActiveNodeIds();
        if (ids.length > 0) action(ids, button);
      });
      if (singleOnly) this.singleOnlyEls.push(button);
      return button;
    };

    this.openLinkButton = add("Open note or links", "external-link", (ids, button) => {
      const target = this.store.getNodes().find(n => n.id === ids[0]);
      if (!target) return;
      const links = this.extractCardLinks(target);
      if (links.length === 1) {
        this.openCardLinkEntry(links[0]);
      } else if (links.length >= 2) {
        this.toggleLinkPopover(links, button);
      }
    });
    this.shapeButton = add("Card shape", "shapes", (ids, button) => this.toggleShapePopover(ids[0], button));
    const div1 = row.createDiv({ cls: "canvas-2d-bar-divider" });
    this.singleOnlyEls.push(div1);

    add("Edit card", "pencil", ids => this.editCard(ids[0]));
    // Band 08 Scheme 1: In-place color swatch strip inside the toolbar
    add("Card color", "palette", () => this.setSelectionColorMode(true), "", false);
    add("Duplicate card", "copy", ids => this.duplicateCard(ids[0]));

    const div2 = row.createDiv({ cls: "canvas-2d-bar-divider" });
    this.singleOnlyEls.push(div2);

    add("Delete selected", "trash-2", ids => {
      if (ids.length > 1) {
        this.deleteNodes(ids);
      } else {
        this.deleteCard(ids[0]);
      }
    }, "is-danger", false);
    add("More actions", "more-horizontal", (ids, button) => {
      const rect = button.getBoundingClientRect();
      this.showPenMenu(ids[0], rect.left, rect.bottom + 6);
    });

    // Scheme 1 in-place 7-swatch color strip
    this.selectionColorStrip = this.buildColorStrip(
      toolbar,
      color => {
        if (!this.canEdit()) return;
        const ids = this.getActiveNodeIds();
        if (ids.length > 1) {
          this.edits.updateNodesColor(ids, color);
        } else if (ids.length === 1) {
          this.edits.updateNode(ids[0], { color });
        }
      },
      () => this.setSelectionColorMode(false),
    );
  }

  private deleteNodes(ids: string[]): void {
    if (!this.canEdit()) return;
    this.finishEditor();
    this.closeShapePopover();
    this.closeLinkPopover();
    this.input?.cancelGesture();
    this.animations.clear();
    const count = ids.length;
    this.edits.removeNodes(ids);
    if (this.input) {
      this.input.interaction.selectedNodeId = null;
      this.input.interaction.selectedNodeIds = [];
    }
    this.updateSelectionToolbar();
    this.showUndoToast(`已刪除 ${count} 張卡片`);
  }

  private buildLinkPopover(overlay: HTMLDivElement): void {
    const pop = overlay.createDiv({ cls: "canvas-2d-link-popover", attr: { role: "menu", "aria-label": "Card links" } });
    this.linkPopover = pop;
    pop.hidden = true;
  }

  private toggleLinkPopover(
    links: Array<{ label: string; kind: "file" | "wikilink" | "url"; target: string; subpath?: string }>,
    anchorBtn: HTMLButtonElement,
  ): void {
    if (!this.linkPopover || !this.overlay) return;
    if (!this.linkPopover.hidden) {
      this.closeLinkPopover();
      return;
    }
    this.closeShapePopover();
    this.linkPopover.empty();
    for (const entry of links) {
      const item = this.linkPopover.createEl("button", {
        cls: "canvas-2d-link-item",
        attr: { type: "button", title: entry.target },
      });
      item.createSpan({ cls: "canvas-2d-link-item-label", text: entry.label });
      item.createSpan({ cls: "canvas-2d-link-item-arrow", text: "↗" });
      item.addEventListener("pointerdown", ev => ev.preventDefault());
      item.addEventListener("click", () => {
        this.closeLinkPopover();
        this.openCardLinkEntry(entry);
      });
    }
    const overlayRect = this.overlay.getBoundingClientRect();
    const btnRect = anchorBtn.getBoundingClientRect();
    this.linkPopover.hidden = false;
    this.openLinkButton?.addClass("is-active");
    const popW = 240;
    const left = Math.max(12, Math.min(overlayRect.width - popW - 12, btnRect.left - overlayRect.left));
    const top = Math.min(overlayRect.height - 200, btnRect.bottom - overlayRect.top + 8);
    this.linkPopover.style.left = `${left}px`;
    this.linkPopover.style.top = `${top}px`;
  }

  private closeLinkPopover(): void {
    if (this.linkPopover) this.linkPopover.hidden = true;
    this.openLinkButton?.removeClass("is-active");
  }

  private buildShapePopover(overlay: HTMLDivElement): void {
    const pop = overlay.createDiv({ cls: "canvas-2d-shape-popover", attr: { role: "menu", "aria-label": "Card shape picker" } });
    this.shapePopover = pop;
    pop.hidden = true;
    const shapes: Array<{ id: CardShapeType; label: string; icon: string }> = [
      { id: "default", label: "矩形", icon: "square" },
      { id: "pill", label: "膠囊", icon: "rectangle-horizontal" },
      { id: "diamond", label: "菱形", icon: "diamond" },
      { id: "parallelogram", label: "平行四邊", icon: "slash" },
      { id: "database", label: "資料庫", icon: "database" },
      { id: "circle", label: "圓形", icon: "circle" },
    ];
    for (const s of shapes) {
      const btn = pop.createEl("button", { cls: "canvas-2d-shape-option", attr: { type: "button", "data-shape": s.id } });
      const ic = btn.createSpan();
      setIcon(ic, s.icon);
      btn.createSpan({ text: s.label });
      btn.addEventListener("pointerdown", ev => ev.preventDefault());
      btn.addEventListener("click", () => {
        const nodeId = this.input?.interaction.selectedNodeId;
        if (nodeId && this.canEdit()) this.edits.updateNode(nodeId, { shape: s.id });
        this.closeShapePopover();
      });
    }
  }

  private toggleShapePopover(nodeId: string, anchorBtn: HTMLButtonElement): void {
    if (!this.shapePopover || !this.overlay) return;
    if (!this.shapePopover.hidden) {
      this.closeShapePopover();
      return;
    }
    const node = this.store.getNodes().find(n => n.id === nodeId);
    if (!node || node.type !== "text") return;
    const current = getNodeShape(node);
    this.shapePopover.querySelectorAll<HTMLButtonElement>(".canvas-2d-shape-option").forEach(btn => {
      btn.toggleClass("is-active", btn.dataset.shape === current);
    });
    const overlayRect = this.overlay.getBoundingClientRect();
    const btnRect = anchorBtn.getBoundingClientRect();
    this.shapePopover.hidden = false;
    this.shapeButton?.addClass("is-active");
    const popW = 208;
    const left = Math.max(12, Math.min(overlayRect.width - popW - 12, btnRect.left - overlayRect.left));
    const top = Math.min(overlayRect.height - 130, btnRect.bottom - overlayRect.top + 8);
    this.shapePopover.style.left = `${left}px`;
    this.shapePopover.style.top = `${top}px`;
  }

  private closeShapePopover(): void {
    if (this.shapePopover) this.shapePopover.hidden = true;
    this.shapeButton?.removeClass("is-active");
  }

  private buildEdgeToolbar(overlay: HTMLDivElement): void {
    const bar = overlay.createDiv({ cls: "canvas-2d-edge-toolbar", attr: { role: "toolbar", "aria-label": "Selected edge actions" } });
    this.edgeToolbar = bar;
    bar.hidden = true;
    const row = bar.createDiv({ cls: "canvas-2d-toolbar-row" });
    this.edgeActionsRow = row;
    const add = (label: string, icon: string, action: (id: string, btn: HTMLButtonElement) => void, extraCls = "") => {
      const btn = row.createEl("button", { cls: `canvas-2d-bar-btn ${extraCls}`.trim(), attr: { type: "button", title: label, "aria-label": label } });
      setIcon(btn, icon);
      btn.addEventListener("pointerdown", ev => ev.preventDefault());
      btn.addEventListener("click", () => {
        const edgeId = this.input?.interaction.selectedEdgeId;
        if (edgeId) action(edgeId, btn);
      });
    };
    add("Edit edge label", "type", id => this.editEdgeLabel(id));
    add("Cycle arrow style", "arrow-left-right", id => this.cycleEdgeArrowStyle(id));
    add("Edge color", "palette", () => this.setEdgeColorMode(true));
    add("Delete edge", "trash-2", id => this.deleteEdge(id), "is-danger");

    this.edgeColorStrip = this.buildColorStrip(
      bar,
      color => {
        const edgeId = this.input?.interaction.selectedEdgeId;
        if (edgeId && this.canEdit()) this.edits.updateEdge(edgeId, { color });
      },
      () => this.setEdgeColorMode(false),
    );
  }

  private buildUndoToast(overlay: HTMLDivElement): void {
    const toast = overlay.createDiv({ cls: "canvas-2d-undo-toast", attr: { role: "status" } });
    this.undoToast = toast;
    toast.hidden = true;
    toast.createSpan({ cls: "canvas-2d-undo-toast-msg", text: "已刪除" });
    const btn = toast.createEl("button", { cls: "canvas-2d-undo-toast-btn", text: "復原 Undo", attr: { type: "button" } });
    btn.addEventListener("click", () => this.runHistory("undo"));
  }

  private showUndoToast(message: string): void {
    if (!this.undoToast) return;
    const msgEl = this.undoToast.querySelector(".canvas-2d-undo-toast-msg");
    if (msgEl) msgEl.textContent = message;
    this.undoToast.hidden = false;
    if (this.undoToastTimer !== null) window.clearTimeout(this.undoToastTimer);
    this.undoToastTimer = window.setTimeout(() => this.hideUndoToast(), 4000);
  }

  private hideUndoToast(): void {
    if (this.undoToast) this.undoToast.hidden = true;
    if (this.undoToastTimer !== null) {
      window.clearTimeout(this.undoToastTimer);
      this.undoToastTimer = null;
    }
  }

  private updateSelectionToolbar(): void {
    const multiIds = (this.input?.interaction.selectedNodeIds ?? [])
      .filter(id => !this.visibility.hiddenNodeIds.has(id));
    const singleNodeId = multiIds.length > 1 ? null : (this.input?.interaction.selectedNodeId ?? null);
    const edgeId = this.input?.interaction.selectedEdgeId ?? null;
    const isTransforming = !!this.input?.interaction.isTransforming;

    const multiNodes = multiIds.length > 1
      ? this.store.getNodes().filter(n => multiIds.includes(n.id))
      : [];
    const singleNode = singleNodeId
      ? this.store.getNodes().find(n => n.id === singleNodeId && !this.visibility.hiddenNodeIds.has(singleNodeId))
      : null;
    const edge = edgeId
      ? this.store.getDocument().edges.find(e => e.id === edgeId && !this.visibility.hiddenEdgeIds.has(edgeId))
      : null;

    const isMulti = multiNodes.length > 1;
    const showNodeBar = (isMulti || !!singleNode) && !this.editor;
    const showEdgeBar = !showNodeBar && !!edge && !this.editor;

    // Reset in-place color strip whenever the selection target changes
    const targetKey = isMulti ? `m:${multiNodes.map(n => n.id).join(",")}` : singleNode ? `n:${singleNode.id}` : edge ? `e:${edge.id}` : "";
    if (targetKey !== this.lastToolbarTargetKey) {
      this.lastToolbarTargetKey = targetKey;
      this.setSelectionColorMode(false);
      this.setEdgeColorMode(false);
      this.closeShapePopover();
      this.closeLinkPopover();
    }

    // Single-focus mode: fade bottom creation dock whenever a node, multi-selection, or edge is active
    this.creationDock?.toggleClass("is-faded", showNodeBar || showEdgeBar || !!this.editor);

    if (this.selectionToolbar) {
      this.selectionToolbar.hidden = !showNodeBar;
      this.selectionToolbar.toggleClass("is-transforming", isTransforming);
      if (isTransforming) {
        this.closeShapePopover();
        this.closeLinkPopover();
      }
      if (showNodeBar && this.renderer) {
        for (const el of this.singleOnlyEls) el.hidden = isMulti;
        if (this.multiBadgeEl) {
          this.multiBadgeEl.hidden = !isMulti;
          if (isMulti) this.multiBadgeEl.textContent = `已選 ${multiNodes.length} 項`;
        }
        if (!isMulti && singleNode) {
          const links = this.extractCardLinks(singleNode);
          if (this.openLinkButton) {
            this.openLinkButton.hidden = links.length === 0;
            if (links.length > 0) {
              setIcon(this.openLinkButton, links.length > 1 ? "link-2" : "external-link");
              this.openLinkButton.title = links.length > 1 ? `開啟連結 (${links.length})` : `開啟 ${links[0].label}`;
            }
          }
          if (this.shapeButton) this.shapeButton.hidden = singleNode.type !== "text";
        } else {
          if (this.openLinkButton) this.openLinkButton.hidden = true;
          if (this.shapeButton) this.shapeButton.hidden = true;
        }

        const anchorNodes = isMulti ? multiNodes : singleNode ? [singleNode] : [];
        const minX = Math.min(...anchorNodes.map(n => n.x));
        const minY = Math.min(...anchorNodes.map(n => n.y));
        const maxX = Math.max(...anchorNodes.map(n => n.x + n.width));
        const maxY = Math.max(...anchorNodes.map(n => n.y + n.height));

        const size = this.renderer.getSize();
        const topCenter = this.viewport.worldToScreen((minX + maxX) / 2, minY);
        const bottomCenter = this.viewport.worldToScreen((minX + maxX) / 2, maxY);
        const barW = this.selectionToolbar.offsetWidth || (isMulti ? 220 : 320);
        const barH = this.selectionToolbar.offsetHeight || 56;
        const left = Math.max(12, Math.min(size.width - barW - 12, topCenter.x - barW / 2));
        // Position ABOVE card / multi-box (clearing top blue dot by 34px); flip below only if too close to top edge
        const aboveY = topCenter.y - barH - 34;
        const top = aboveY >= 12 ? aboveY : Math.min(size.height - barH - 16, bottomCenter.y + 34);
        this.selectionToolbar.style.left = `${left}px`;
        this.selectionToolbar.style.top = `${top}px`;
      } else {
        this.closeShapePopover();
        this.closeLinkPopover();
      }
    }

    if (this.edgeToolbar) {
      this.edgeToolbar.hidden = !showEdgeBar;
      this.edgeToolbar.toggleClass("is-transforming", isTransforming);
      if (showEdgeBar && edge && this.renderer) {
        const midWorld = getEdgeMidpoint(edge, this.store.getDocument());
        if (midWorld) {
          const size = this.renderer.getSize();
          const midScreen = this.viewport.worldToScreen(midWorld.x, midWorld.y);
          const barW = this.edgeToolbar.offsetWidth || 198;
          const barH = this.edgeToolbar.offsetHeight || 56;
          const left = Math.max(12, Math.min(size.width - barW - 12, midScreen.x - barW / 2));
          const top = Math.max(12, midScreen.y - barH - 20);
          this.edgeToolbar.style.left = `${left}px`;
          this.edgeToolbar.style.top = `${top}px`;
        }
      }
    }
  }
}
