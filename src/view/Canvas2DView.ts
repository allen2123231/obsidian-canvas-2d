import { Menu, Notice, setIcon, SuggestModal, TextFileView, TFile, WorkspaceLeaf } from "obsidian";
import { EditingSession } from "../core/EditingSession";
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
import { CardPropertiesModal } from "./CardPropertiesModal";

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
  private overlay: HTMLDivElement | null = null;
  private editor: { id: string; el: HTMLTextAreaElement } | null = null;
  private undoButton: HTMLButtonElement | null = null;
  private redoButton: HTMLButtonElement | null = null;
  private selectionToolbar: HTMLDivElement | null = null;
  private edits = new EditingSession(() => this.store.getDocument(), () => this.documentChanged());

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
    this.overlay = overlay;

    this.buildHudControls(overlay);
    this.buildCreationDock(overlay);
    this.buildSelectionToolbar(overlay);
    wrapper.tabIndex = 0;
    this.registerDomEvent(wrapper, "keydown", (ev: KeyboardEvent) => {
      if (ev.target === this.editor?.el) return;
      if (ev.key === "Escape" && this.input) {
        this.input.cancelGesture();
        this.input.interaction.selectedNodeId = null;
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
        onBeforeGesture: () => { this.finishEditor(); wrapper.focus({ preventScroll: true }); },
        onBeginEdit: (id, mode) => {
          this.animations.clear();
          if (mode === "move") {
            const size = this.renderer?.getSize();
            this.edits.beginMove(id, this.visibility.hiddenNodeIds,
              size ? this.viewport.getVisibleWorldRect(size.width, size.height) : undefined);
          }
          else this.edits.begin();
        },
        onEditDelta: (id, mode, dx, dy, bypassSnap) => {
          if (mode === "move") {
            const guides = this.edits.move(dx, dy, this.viewport.scale,
              bypassSnap || this.plugin.settings.snapToObjects === false);
            if (this.input) this.input.interaction.alignmentGuides = guides;
          }
          else this.edits.resize(id, dx, dy);
          this.visibility = computeGraphVisibility(this.store.getDocument());
        },
        onEndEdit: (cancel) => cancel ? this.edits.cancel() : this.edits.commit(),
        onEditText: (id) => this.openEditor(id),
        onConnect: (from, to) => this.edits.connect(from, to),
        onPenContext: (id, x, y) => this.showPenMenu(id, x, y),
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

    // Header actions
    this.addAction("maximize-2", "Fit Canvas to View", () => {
      this.fitToView();
    });

    this.addAction("layout-grid", "Switch to Native Canvas", () => {
      void this.switchToNativeCanvas();
    });
  }

  override async onClose(): Promise<void> {
    this.finishEditor();
    this.input?.cancelGesture();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.input?.destroy();
    this.input = null;
    this.renderer?.destroy();
    this.renderer = null;
    this.canvasEl = null;
    this.containerElRef = null;
    this.overlay = null;
    this.undoButton = null;
    this.redoButton = null;
    this.selectionToolbar = null;
    this.contentEl.empty();
  }

  getViewData(): string {
    return this.store.serialize();
  }

  override async onUnloadFile(file: TFile): Promise<void> {
    this.finishEditor();
    this.input?.cancelGesture();
    await super.onUnloadFile(file);
  }

  setViewData(data: string, clear: boolean): void {
    // File reloads replace the history boundary; never apply old snapshots to a new file.
    this.input?.cancelGesture();
    this.finishEditor(true);
    this.edits.reset();
    this.store = CanvasDataStore.parse(data);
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
    this.edits.reset();
    this.store = new CanvasDataStore();
    if (this.input) this.input.interaction.selectedNodeId = null;
    this.updateHistoryButtons();
    this.visibility = computeGraphVisibility(this.store.getDocument());
    this.animations.clear();
    this.pendingInitialFit = true;
    this.renderer?.markDirty();
  }

  private handleToggleGroupCollapse(groupId: string): void {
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
    if (!this.file) return;
    this.finishEditor();
    this.input?.cancelGesture();
    await this.save();
    this.plugin.markBypassAutoOpen(this.file.path, this.leaf);
    await this.leaf.setViewState({
      type: "canvas",
      state: { file: this.file.path },
    });
  }

  private documentChanged(): void {
    this.visibility = computeGraphVisibility(this.store.getDocument());
    const ext = this.store.getDocument()["x-canvas-2d"];
    this.inkLayer.setStrokes(ext?.inkStrokes ?? []);
    this.renderer?.markDirty();
    this.updateHistoryButtons();
    this.requestSave(); // Use Obsidian's built-in debounced file save.
  }

  private updateHistoryButtons(): void {
    if (this.undoButton) this.undoButton.disabled = !this.edits.canUndo;
    if (this.redoButton) this.redoButton.disabled = !this.edits.canRedo;
  }

  private runHistory(action: "undo" | "redo"): void {
    this.input?.cancelGesture();
    this.finishEditor();
    this.animations.clear();
    this.edits[action]();
    if (this.input && !this.store.getNodes().some(n => n.id === this.input?.interaction.selectedNodeId)) {
      this.input.interaction.selectedNodeId = null;
    }
    this.updateHistoryButtons();
  }

  private openEditor(id: string): void {
    this.finishEditor();
    const node = this.store.getNodes().find(n => n.id === id && n.type === "text");
    if (!node || !this.overlay) return;
    this.edits.begin();
    const el = this.overlay.createEl("textarea", {
      cls: "canvas-2d-text-editor", attr: { "aria-label": "Edit card text", spellcheck: "false" },
    });
    el.value = String(node.text ?? "");
    this.editor = { id, el };
    el.addEventListener("input", () => {
      node.text = el.value;
      this.renderer?.markDirty();
      this.requestSave();
    });
    el.addEventListener("keydown", ev => {
      ev.stopPropagation();
      if (ev.isComposing) return;
      if (ev.key === "Escape") { ev.preventDefault(); this.finishEditor(true); }
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") { ev.preventDefault(); this.finishEditor(); }
    });
    el.addEventListener("blur", () => this.finishEditor());
    this.positionEditor();
    this.updateSelectionToolbar();
    el.focus();
  }

  private positionEditor(): void {
    if (!this.editor) return;
    const node = this.store.getNodes().find(n => n.id === this.editor?.id);
    if (!node) return;
    const point = this.viewport.worldToScreen(node.x, node.y);
    Object.assign(this.editor.el.style, {
      left: `${point.x}px`, top: `${point.y}px`, width: `${node.width}px`, height: `${node.height}px`,
      transform: `scale(${this.viewport.scale})`,
    });
  }

  private finishEditor(cancel = false): void {
    if (!this.editor) return;
    const { el } = this.editor;
    this.editor = null;
    el.remove();
    if (cancel) this.edits.cancel(); else this.edits.commit();
    this.updateSelectionToolbar();
  }

  private createCard(type: "text" | "file" | "group", file?: string): void {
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
    const button = (label: string, icon: string, action: () => void) => {
      const el = dock.createEl("button", { cls: "canvas-2d-hud-btn", attr: { type: "button", "aria-label": label, title: label } });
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
    this.undoButton = button("Undo", "undo-2", () => this.runHistory("undo"));
    this.redoButton = button("Redo", "redo-2", () => this.runHistory("redo"));
    this.updateHistoryButtons();
  }

  private showPenMenu(id: string | null, x: number, y: number): void {
    const menu = new Menu();
    const node = this.store.getNodes().find(n => n.id === id);
    if (node) {
      menu.addItem(item => item.setTitle("Edit card").setIcon("pencil").onClick(() => this.editCard(node.id)));
      menu.addItem(item => item.setTitle("Card color").setIcon("palette").onClick(() => this.showColorMenu(node.id, x, y)));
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
    if (node.type === "text") { this.openEditor(id); return; }
    const field = node.type === "group" ? "label" : node.type === "file" ? "file" : node.type === "link" ? "url" : null;
    if (!field) return;
    const originalFile = this.file?.path;
    const label = field === "label" ? "Group name" : field === "file" ? "File path" : "Link URL";
    new CardPropertiesModal(this.app, label, String(node[field] ?? ""), value => {
      // The view can navigate to another file while a native dialog is open.
      if (this.file?.path !== originalFile) return;
      this.finishEditor();
      this.input?.cancelGesture();
      this.edits.updateNode(id, { [field]: field === "label" ? value : value.trim() });
    }, field === "label").open();
  }

  private deleteCard(id: string): void {
    this.finishEditor();
    this.input?.cancelGesture();
    this.animations.clear();
    this.edits.removeNode(id);
    if (this.input) this.input.interaction.selectedNodeId = null;
    this.updateSelectionToolbar();
  }

  private showColorMenu(id: string, x: number, y: number): void {
    this.finishEditor();
    this.input?.cancelGesture();
    const originalFile = this.file?.path;
    const menu = new Menu();
    const colors = [null, "1", "2", "3", "4", "5", "6"];
    for (const color of colors) {
      menu.addItem(item => item.setTitle(color === null ? "Default color" : `Canvas color ${color}`)
        .setChecked((this.store.getNodes().find(n => n.id === id)?.color ?? null) === color)
        .onClick(() => {
          if (this.file?.path === originalFile) this.edits.updateNode(id, { color });
        }));
    }
    menu.showAtPosition({ x, y });
  }

  private buildSelectionToolbar(overlay: HTMLDivElement): void {
    const toolbar = overlay.createDiv({ cls: "canvas-2d-selection-toolbar", attr: { role: "toolbar", "aria-label": "Selected card actions" } });
    this.selectionToolbar = toolbar;
    toolbar.hidden = true;
    const add = (label: string, icon: string, action: (id: string, button: HTMLButtonElement) => void) => {
      const button = toolbar.createEl("button", { cls: "canvas-2d-hud-btn", attr: { type: "button", title: label, "aria-label": label } });
      setIcon(button, icon);
      // Keep an open textarea focused until the requested action can commit it explicitly.
      button.addEventListener("pointerdown", event => event.preventDefault());
      button.addEventListener("click", () => {
        const id = this.input?.interaction.selectedNodeId;
        if (id) action(id, button);
      });
    };
    add("Edit card", "pencil", id => this.editCard(id));
    add("Card color", "palette", (id, button) => {
      const rect = button.getBoundingClientRect();
      this.showColorMenu(id, rect.left, rect.top);
    });
    add("Delete card or remove group frame", "trash-2", id => this.deleteCard(id));
  }

  private updateSelectionToolbar(): void {
    if (!this.selectionToolbar) return;
    const id = this.input?.interaction.selectedNodeId;
    this.selectionToolbar.hidden = !id || !!this.editor ||
      !this.store.getNodes().some(n => n.id === id && !this.visibility.hiddenNodeIds.has(id));
  }
}
