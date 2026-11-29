import { Platform, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import {
  Canvas2DSettingTab,
  Canvas2DSettings,
  DEFAULT_SETTINGS,
} from "./settings/PluginSettings";
import { CANVAS_2D_VIEW_TYPE, Canvas2DView } from "./view/Canvas2DView";

export default class Canvas2DPlugin extends Plugin {
  settings: Canvas2DSettings = { ...DEFAULT_SETTINGS };
  private bypassAutoOpenPaths = new Set<string>();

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

    // Auto-open .canvas files in 2D Engine on tablet/mobile when enabled
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (!leaf) return;
        void this.maybeAutoSwitchTo2D(leaf);
      }),
    );
  }

  markBypassAutoOpen(filePath: string): void {
    this.bypassAutoOpenPaths.add(filePath);
  }

  private async maybeAutoSwitchTo2D(leaf: WorkspaceLeaf): Promise<void> {
    if (!this.settings.autoOpenOnTablet) return;
    if (!Platform.isMobile) return;
    if (leaf.view.getViewType() !== "canvas") return;

    const state = leaf.getViewState().state as { file?: string } | undefined;
    const filePath = state?.file;
    if (!filePath || !filePath.endsWith(".canvas")) return;

    if (this.bypassAutoOpenPaths.has(filePath)) {
      this.bypassAutoOpenPaths.delete(filePath);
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
      this.markBypassAutoOpen(file.path);
      await leaf.setViewState({ type: "canvas", state: { file: file.path } });
    } else {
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
