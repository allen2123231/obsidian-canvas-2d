import { Platform, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import {
  Canvas2DSettingTab,
  Canvas2DSettings,
  DEFAULT_SETTINGS,
} from "./settings/PluginSettings";
import { CANVAS_2D_VIEW_TYPE, Canvas2DView } from "./view/Canvas2DView";
import { MarkdownTabletEnhancer } from "./view/MarkdownTabletEnhancer";

export default class Canvas2DPlugin extends Plugin {
  settings: Canvas2DSettings = { ...DEFAULT_SETTINGS };
  private bypassAutoOpenPaths = new Set<string>();
  private nativePreferredLeaves = new WeakSet<WorkspaceLeaf>();
  private seenLeaves = new WeakSet<WorkspaceLeaf>();
  private mdEnhancer: MarkdownTabletEnhancer | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(CANVAS_2D_VIEW_TYPE, (leaf) => new Canvas2DView(leaf, this));
    this.addSettingTab(new Canvas2DSettingTab(this.app, this));

    this.addCommand({
      id: "toggle-canvas-2d-engine",
      name: "Toggle Native Canvas / 2D Engine",
      checkCallback: (checking) => {
        const leaf = this.app.workspace.getMostRecentLeaf();
        if (!leaf) return false;
        const viewType = leaf.view.getViewType();
        if (viewType !== "canvas" && viewType !== CANVAS_2D_VIEW_TYPE) return false;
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
