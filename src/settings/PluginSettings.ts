import { App, PluginSettingTab, Setting } from "obsidian";
import type Canvas2DPlugin from "../main";

export interface Canvas2DSettings {
  /** Automatically open .canvas files in 2D Engine on tablet/mobile devices. */
  autoOpenOnTablet: boolean;
  /** Reserve and preserve S-Pen InkLayer data in .canvas files. */
  enableInkLayer: boolean;
  /** Render sparse dot grid on background (off by default for max 120Hz speed). */
  showDotGrid: boolean;
  /** Zoom threshold below which cards switch to LOD Overview Mode. */
  lodOverviewThreshold: number;
  /** Zoom threshold above which cards render full body text & inline links. */
  lodDetailThreshold: number;
  /** Open clicked note links in a new tab instead of replacing the Canvas tab. */
  openLinksInNewTab: boolean;
  /** Snap dragged node edges/centers to other visible nodes. */
  snapToObjects: boolean;
}

export const DEFAULT_SETTINGS: Canvas2DSettings = {
  autoOpenOnTablet: true,
  enableInkLayer: true,
  showDotGrid: false,
  lodOverviewThreshold: 0.45,
  lodDetailThreshold: 0.8,
  openLinksInNewTab: false,
  snapToObjects: true,
};

export class Canvas2DSettingTab extends PluginSettingTab {
  plugin: Canvas2DPlugin;

  constructor(app: App, plugin: Canvas2DPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Canvas 2D Pro" });

    new Setting(containerEl)
      .setName("Align while dragging")
      .setDesc("Snap card and group edges or centers within 6 screen pixels. Hold Alt to move freely.")
      .addToggle(toggle => toggle.setValue(this.plugin.settings.snapToObjects).onChange(async value => {
        this.plugin.settings.snapToObjects = value;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName("Auto-open on tablet")
      .setDesc("Open .canvas files with the 2D Engine by default on tablet/mobile (desktop stays native).")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoOpenOnTablet)
          .onChange(async (value) => {
            this.plugin.settings.autoOpenOnTablet = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Reserve S-Pen Ink Layer")
      .setDesc("Preserve and prepare the S-Pen freehand annotation layer for .canvas files.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.enableInkLayer)
          .onChange(async (value) => {
            this.plugin.settings.enableInkLayer = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Show background dot grid")
      .setDesc("Draw a subtle dot grid on the 2D canvas background.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.showDotGrid)
          .onChange(async (value) => {
            this.plugin.settings.showDotGrid = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Open links in new tab")
      .setDesc("When tapping a note link inside a card, open it in a new tab instead of the current tab.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.openLinksInNewTab)
          .onChange(async (value) => {
            this.plugin.settings.openLinksInNewTab = value;
            await this.plugin.saveSettings();
          }),
      );
  }
}
