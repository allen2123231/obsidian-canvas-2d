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
  /** Enable pinch-to-zoom (100%-300%) in Markdown reading mode on tablet/mobile. */
  markdownReadingPinchZoom: boolean;
  /** Block horizontal swipe inside Markdown content from opening mobile side drawers. */
  markdownBlockSideDrawerSwipe: boolean;
  /** Prevent double-tap in Reading View from switching into Edit mode. */
  markdownBlockDoubleTapEdit: boolean;
  /** Markdown display font scale percentage (75-180). */
  markdownFontScale: number;
  /** Markdown content column width as % of the view (60-100); 0 keeps the theme default. */
  markdownContentWidth: number;
}

export const DEFAULT_SETTINGS: Canvas2DSettings = {
  autoOpenOnTablet: true,
  enableInkLayer: true,
  showDotGrid: false,
  lodOverviewThreshold: 0.45,
  lodDetailThreshold: 0.72,
  openLinksInNewTab: false,
  snapToObjects: true,
  markdownReadingPinchZoom: true,
  markdownBlockSideDrawerSwipe: true,
  markdownBlockDoubleTapEdit: true,
  markdownFontScale: 125,
  markdownContentWidth: 96,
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

    containerEl.createEl("h3", { text: "Tablet Markdown Reading" });

    new Setting(containerEl)
      .setName("Reading mode pinch-to-zoom")
      .setDesc("Allow two-finger pinch zoom (100%–300%) when reading Markdown notes on tablet.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.markdownReadingPinchZoom)
          .onChange(async (value) => {
            this.plugin.settings.markdownReadingPinchZoom = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Block side-drawer swipe in notes")
      .setDesc("Prevent horizontal swipes inside Markdown notes from accidentally opening left/right drawers.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.markdownBlockSideDrawerSwipe)
          .onChange(async (value) => {
            this.plugin.settings.markdownBlockSideDrawerSwipe = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Block double-tap to edit in Reading view")
      .setDesc("Prevent double-tapping a note in Reading view from switching into Edit mode.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.markdownBlockDoubleTapEdit)
          .onChange(async (value) => {
            this.plugin.settings.markdownBlockDoubleTapEdit = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Note content width (%)")
      .setDesc("Widen the Markdown text column to reduce side margins on tablet (60%–100%). Set to 55 or lower to use the theme default width.")
      .addSlider((slider) =>
        slider
          .setLimits(55, 100, 1)
          .setValue(this.plugin.settings.markdownContentWidth > 0 ? this.plugin.settings.markdownContentWidth : 55)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.markdownContentWidth = value <= 55 ? 0 : value;
            this.plugin.applyMarkdownFontScale();
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Note display font size (%)")
      .setDesc("Adjust Markdown note text scale (75%–180%). Also adjustable via the floating Aa pill.")
      .addSlider((slider) =>
        slider
          .setLimits(75, 180, 5)
          .setValue(this.plugin.settings.markdownFontScale)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.markdownFontScale = value;
            this.plugin.applyMarkdownFontScale();
            await this.plugin.saveSettings();
          }),
      );
  }
}
