import { FuzzySuggestModal, Modal, Notice, Platform, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { BOARD_EXTENSION, PrimaryBoard } from "./core/PrimaryBoard";
import type { OpenBoardSessions } from "./core/BoardDocumentSession";
import {
  Canvas2DSettingTab,
  Canvas2DSettings,
  DEFAULT_SETTINGS,
} from "./settings/PluginSettings";
import { CANVAS_2D_VIEW_TYPE, Canvas2DView } from "./view/Canvas2DView";
import { MarkdownTabletEnhancer } from "./view/MarkdownTabletEnhancer";
import { installBoardEmbeds } from "./view/BoardEmbed";

export default class Canvas2DPlugin extends Plugin {
  settings: Canvas2DSettings = { ...DEFAULT_SETTINGS };
  private bypassAutoOpenPaths = new Set<string>();
  private nativePreferredLeaves = new WeakSet<WorkspaceLeaf>();
  private seenLeaves = new WeakSet<WorkspaceLeaf>();
  private mdEnhancer: MarkdownTabletEnhancer | null = null;
  private boardOpening: Promise<void> = Promise.resolve();
  readonly boardSessions: OpenBoardSessions = new WeakMap();

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(CANVAS_2D_VIEW_TYPE, (leaf) => new Canvas2DView(leaf, this));
    this.registerExtensions([BOARD_EXTENSION], CANVAS_2D_VIEW_TYPE);
    installBoardEmbeds(this);
    this.registerEvent(this.app.vault.on("modify", file => {
      if (!(file instanceof TFile)) return;
      const session = this.boardSessions.get(file);
      if (session) void session.refresh(() => this.app.vault.read(file))
        .catch(error => new Notice(String(error), 10000));
    }));
    this.addCommand({ id: "new-board", name: "New Canvas 2D board", callback: () => {
      this.runBoardAction(async () => {
        const active = this.app.workspace.getActiveFile();
        const file = await this.createBoardCopy(active?.parent?.path, "Untitled board", BOARD_EXTENSION,
          PrimaryBoard.create(crypto.randomUUID()).serialize());
        await this.openBoard(file);
      });
    } });
    this.addCommand({ id: "open-board", name: "Open Canvas 2D board", callback: () => {
      this.pickBoardFile(BOARD_EXTENSION, file => this.openBoard(file));
    } });
    this.addCommand({ id: "import-json-canvas", name: "Import .canvas as Canvas 2D board", callback: () => {
      this.pickBoardFile("canvas", file => this.importCanvas(file));
    } });
    this.addCommand({ id: "export-json-canvas", name: "Export board as .canvas copy", checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(Canvas2DView);
      if (!view?.primaryBoard) return false;
      if (!checking) this.runBoardAction(() => this.exportCanvas(view));
      return true;
    } });
    this.addCommand({ id: "save-board-copy", name: "Save Canvas 2D recovery copy", checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(Canvas2DView);
      if (!view?.primaryBoard || !view.file) return false;
      if (!checking) this.runBoardAction(() => view.saveRecoveryCopy());
      return true;
    } });
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (!(file instanceof TFile) || file.extension !== "canvas") return;
      menu.addItem(item => item.setTitle("Import as Canvas 2D board").setIcon("import")
        .onClick(() => this.runBoardAction(() => this.importCanvas(file))));
    }));
    this.addSettingTab(new Canvas2DSettingTab(this.app, this));

    this.addCommand({
      id: "toggle-canvas-2d-engine",
      name: "Toggle Native Canvas / 2D Engine",
      checkCallback: (checking) => {
        const leaf = this.app.workspace.getMostRecentLeaf();
        if (!leaf) return false;
        const viewType = leaf.view.getViewType();
        if (viewType !== "canvas" && viewType !== CANVAS_2D_VIEW_TYPE) return false;
        if (!String(leaf.getViewState().state?.file ?? "").endsWith(".canvas")) return false;
        if (viewType === CANVAS_2D_VIEW_TYPE && !this.hasNativeCanvas()) return false;
        if (!checking) {
          void this.toggleLeafView(leaf);
        }
        return true;
      },
    });

    // Respect leaves already restored as Native Canvas on startup so users can
    // keep a Native Canvas tab alongside a 2D Engine tab for side-by-side comparison.
    this.app.workspace.onLayoutReady(() => {
      this.app.workspace.iterateAllLeaves((leaf) => {
        if (leaf.view.getViewType() === "canvas") {
          this.seenLeaves.add(leaf);
        }
      });
    });

    // Auto-open newly opened .canvas files in 2D Engine on tablet/mobile when enabled
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (!leaf) return;
        void this.maybeAutoSwitchTo2D(leaf);
      }),
    );

    // Tablet Markdown reading pinch-zoom, drawer-swipe shield & font-size control
    this.mdEnhancer = new MarkdownTabletEnhancer(this);
    this.app.workspace.onLayoutReady(() => {
      this.mdEnhancer?.start();
    });
  }

  onunload(): void {
    this.mdEnhancer?.destroy();
    this.mdEnhancer = null;
  }

  applyMarkdownFontScale(): void {
    this.mdEnhancer?.applyFontScale();
  }

  hasNativeCanvas(): boolean {
    const host = this.app as typeof this.app & {
      internalPlugins?: { getEnabledPluginById?: (id: string) => unknown };
    };
    return !!host.internalPlugins?.getEnabledPluginById?.("canvas") ||
      this.app.workspace.getLeavesOfType("canvas").length > 0;
  }

  private runBoardAction(action: () => Promise<void>): void {
    void action().catch(error => new Notice(String(error), 10000));
  }

  private pickBoardFile(extension: string, choose: (file: TFile) => Promise<void>): void {
    const plugin = this;
    new class extends FuzzySuggestModal<TFile> {
      getItems() { return plugin.app.vault.getFiles().filter(file => file.extension === extension); }
      getItemText(file: TFile) { return file.path; }
      onChooseItem(file: TFile) { plugin.runBoardAction(() => choose(file)); }
    }(this.app).open();
  }

  async createBoardCopy(folder: string | undefined, basename: string, extension: string, data: string): Promise<TFile> {
    const prefix = folder && folder !== "/" ? `${folder}/` : "";
    for (let index = 0; ; index++) {
      const path = `${prefix}${basename}${index ? ` ${index}` : ""}.${extension}`;
      if (this.app.vault.getAbstractFileByPath(path)) continue;
      try {
        return await this.app.vault.create(path, data);
      } catch (error) {
        if (!this.app.vault.getAbstractFileByPath(path)) throw error;
      }
    }
  }

  openBoard(file: TFile, returnToArticle?: () => Promise<void>): Promise<void> {
    const opening = this.boardOpening.then(async () => {
      const existing = this.app.workspace.getLeavesOfType(CANVAS_2D_VIEW_TYPE)
        .find(leaf => leaf.getViewState().state?.file === file.path);
      const leaf = existing ?? this.app.workspace.getLeaf("tab");
      if (!existing) await leaf.openFile(file);
      await leaf.loadIfDeferred?.();
      if (leaf.view instanceof Canvas2DView) leaf.view.setArticleReturn(returnToArticle);
      await this.app.workspace.revealLeaf(leaf);
      this.app.workspace.setActiveLeaf(leaf, { focus: true });
    });
    this.boardOpening = opening.catch(() => {});
    return opening;
  }

  private async importCanvas(file: TFile): Promise<void> {
    const board = PrimaryBoard.create(crypto.randomUUID(), await this.app.vault.read(file));
    const copy = await this.createBoardCopy(file.parent?.path, file.basename, BOARD_EXTENSION, board.serialize());
    await this.openBoard(copy);
    const graph = board.store.getDocument();
    new Notice(`Imported ${copy.path} (${graph.nodes.length} visible nodes, ${graph.edges.length} visible edges). Source retained.`);
  }

  private async exportCanvas(view: Canvas2DView): Promise<void> {
    const source = view.file;
    if (!source || !view.primaryBoard) return;
    const { data, warnings, assets } = view.primaryBoard.exchangeCopy();
    const copy = await this.createBoardCopy(source.parent?.path, `${source.basename} (export)`, "canvas", data);
    const modal = new Modal(this.app);
    modal.setTitle("Canvas export");
    modal.contentEl.createEl("p", { text: `Created ${copy.path}.` });
    for (const warning of warnings) modal.contentEl.createEl("p", { text: warning });
    if (assets.length) {
      modal.contentEl.createEl("p", { text: "Referenced files remain in this vault. Include them when moving the copy:" });
      const list = modal.contentEl.createEl("ul");
      for (const path of assets) list.createEl("li", {
        text: this.app.vault.getAbstractFileByPath(path) ? path : `${path} (missing)`,
      });
      const bundle = modal.contentEl.createEl("button", { text: "Collect linked files for another vault" });
      bundle.addEventListener("click", () => {
        bundle.disabled = true;
        this.runBoardAction(async () => {
          try {
            await this.createExchangeBundle(copy, data, assets);
          } finally {
            bundle.disabled = false;
          }
        });
      });
    }
    modal.open();
  }

  private async createExchangeBundle(copy: TFile, data: string, assets: string[]): Promise<void> {
    const vault = this.app.vault;
    const files = assets.map(path => vault.getFileByPath(path));
    const prefix = copy.parent?.path && copy.parent.path !== "/" ? `${copy.parent.path}/` : "";
    const root = `${prefix}${copy.basename} bundle ${crypto.randomUUID().slice(0, 8)}`;
    await vault.createFolder(root);
    try {
      for (const file of files) {
        if (!file) continue;
        let folder = root;
        for (const component of file.path.split("/").slice(0, -1)) {
          folder += `/${component}`;
          if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
        }
        await vault.createBinary(`${root}/${file.path}`, await vault.readBinary(file));
      }
      const board = await this.createBoardCopy(root, copy.basename, "canvas", data);
      new Notice(`Collected ${board.path} and ${files.filter(Boolean).length} linked files. Transfer the folder contents to the destination vault root. Missing files: ${files.filter(file => !file).length}.`, 12000);
    } catch (error) {
      throw new Error(`Could not finish collecting assets in ${root}: ${String(error)}`);
    }
  }

  markBypassAutoOpen(filePath: string, leaf?: WorkspaceLeaf): void {
    this.bypassAutoOpenPaths.add(filePath);
    if (leaf) {
      this.nativePreferredLeaves.add(leaf);
    }
  }

  private async maybeAutoSwitchTo2D(leaf: WorkspaceLeaf): Promise<void> {
    if (!this.settings.autoOpenOnTablet) return;
    if (!Platform.isMobile) return;
    if (leaf.view.getViewType() !== "canvas") return;
    if (this.nativePreferredLeaves.has(leaf) || this.seenLeaves.has(leaf)) return;

    const state = leaf.getViewState().state as { file?: string } | undefined;
    const filePath = state?.file;
    if (!filePath || !filePath.endsWith(".canvas")) return;

    if (this.bypassAutoOpenPaths.has(filePath)) {
      this.bypassAutoOpenPaths.delete(filePath);
      this.nativePreferredLeaves.add(leaf);
      return;
    }

    await leaf.setViewState({
      type: CANVAS_2D_VIEW_TYPE,
      state: { file: filePath },
    });
  }

  private async toggleLeafView(leaf: WorkspaceLeaf): Promise<void> {
    const viewType = leaf.view.getViewType();
    const state = leaf.getViewState().state as { file?: string } | undefined;
    const filePath = state?.file;
    if (!filePath) return;

    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) return;

    if (viewType === CANVAS_2D_VIEW_TYPE) {
      this.markBypassAutoOpen(file.path, leaf);
      await leaf.setViewState({ type: "canvas", state: { file: file.path } });
    } else {
      this.nativePreferredLeaves.delete(leaf);
      this.seenLeaves.delete(leaf);
      await leaf.setViewState({ type: CANVAS_2D_VIEW_TYPE, state: { file: file.path } });
    }
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
