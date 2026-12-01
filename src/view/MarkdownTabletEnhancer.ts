import { Platform, WorkspaceLeaf } from "obsidian";
import type Canvas2DPlugin from "../main";

const MIN_ZOOM = 1.0;
const MAX_ZOOM = 3.0;
const MIN_FONT_SCALE = 75;
const MAX_FONT_SCALE = 180;

/**
 * Tablet Markdown reading enhancer:
 * 1. Reading-mode pinch-to-zoom (100%–300%) via GPU translate3d + scale camera transform
 *    (avoids Obsidian virtual-scroller DOM unloading & blank background caused by CSS zoom).
 * 2. Blocks horizontal swipe bubbling in note content so Obsidian Mobile side drawers never open accidentally.
 * 3. Instant floating font-size adjuster (Aa -> A- / 100% / A+) with persistent setting.
 */
export class MarkdownTabletEnhancer {
  private attachedLeaves = new WeakSet<HTMLElement>();
  private cleanups: Array<() => void> = [];

  constructor(private plugin: Canvas2DPlugin) {}

  public start(): void {
    this.applyFontScale();
    this.scanAllLeaves();
    this.plugin.registerEvent(
      this.plugin.app.workspace.on("layout-change", () => this.scanAllLeaves()),
    );
    this.plugin.registerEvent(
      this.plugin.app.workspace.on("active-leaf-change", (leaf) => {
        if (leaf) this.attachLeaf(leaf);
        this.applyFontScale();
      }),
    );
  }

  public destroy(): void {
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
    document.body.removeClass("canvas-2d-md-font-scaled");
    document.body.removeClass("canvas-2d-md-wide");
    document.documentElement.style.removeProperty("--canvas-2d-base-font-size");
    document.documentElement.style.removeProperty("--canvas-2d-md-font-scale");
    document.documentElement.style.removeProperty("--canvas-2d-md-width");
  }

  public applyFontScale(): void {
    const width = this.plugin.settings.markdownContentWidth ?? 0;
    if (Platform.isMobile && width >= 56) {
      document.body.addClass("canvas-2d-md-wide");
      document.documentElement.style.setProperty("--canvas-2d-md-width", `${Math.min(100, width)}%`);
    } else {
      document.body.removeClass("canvas-2d-md-wide");
      document.documentElement.style.removeProperty("--canvas-2d-md-width");
    }
    const scale = this.clampFontScale(this.plugin.settings.markdownFontScale ?? 125);
    if (Platform.isMobile && scale !== 100) {
      const basePx = parseFloat(getComputedStyle(document.body).getPropertyValue("--font-text-size")) || 16;
      document.body.addClass("canvas-2d-md-font-scaled");
      document.documentElement.style.setProperty("--canvas-2d-base-font-size", `${basePx}px`);
      document.documentElement.style.setProperty("--canvas-2d-md-font-scale", `${scale / 100}`);
    } else {
      document.body.removeClass("canvas-2d-md-font-scaled");
      document.documentElement.style.removeProperty("--canvas-2d-base-font-size");
      document.documentElement.style.removeProperty("--canvas-2d-md-font-scale");
    }
    document.querySelectorAll<HTMLElement>(".canvas-2d-md-font-val").forEach((el) => {
      el.textContent = `${scale}%`;
    });
  }

  private clampFontScale(val: number): number {
    return Math.max(MIN_FONT_SCALE, Math.min(MAX_FONT_SCALE, Math.round(val)));
  }

  private scanAllLeaves(): void {
    this.plugin.app.workspace.iterateAllLeaves((leaf) => this.attachLeaf(leaf));
  }

  private attachLeaf(leaf: WorkspaceLeaf): void {
    if (!Platform.isMobile) return;
    if (leaf.view.getViewType() !== "markdown") return;
    const contentEl = leaf.view.containerEl.querySelector<HTMLElement>(".view-content");
    if (!contentEl || this.attachedLeaves.has(contentEl)) return;
    this.attachedLeaves.add(contentEl);

    const previewEl = contentEl.querySelector<HTMLElement>(".markdown-preview-view");
    const sizerEl = previewEl?.querySelector<HTMLElement>(".markdown-preview-sizer") ?? null;

    // 1. Block horizontal swipe bubbling to Obsidian Mobile side drawers inside Markdown content
    let touchStartX = 0;
    let touchStartY = 0;
    const onContentTouchStart = (ev: TouchEvent) => {
      if (!this.plugin.settings.markdownBlockSideDrawerSwipe) return;
      if (ev.touches.length === 1) {
        touchStartX = ev.touches[0].clientX;
        touchStartY = ev.touches[0].clientY;
        ev.stopPropagation();
      }
    };
    const onContentTouchMove = (ev: TouchEvent) => {
      if (!this.plugin.settings.markdownBlockSideDrawerSwipe) return;
      if (ev.touches.length === 1) {
        const dx = Math.abs(ev.touches[0].clientX - touchStartX);
        const dy = Math.abs(ev.touches[0].clientY - touchStartY);
        if (dx > 6 && dx > dy * 0.6) {
          ev.stopPropagation();
        }
      }
    };
    const onContentTouchEnd = (ev: TouchEvent) => {
      if (!this.plugin.settings.markdownBlockSideDrawerSwipe) return;
      ev.stopPropagation();
    };
    contentEl.addEventListener("touchstart", onContentTouchStart, { passive: true });
    contentEl.addEventListener("touchmove", onContentTouchMove, { passive: true });
    contentEl.addEventListener("touchend", onContentTouchEnd, { passive: true });

    // 1b. Block double-tap / double-click in Reading View from switching into Edit mode
    let tapStartX = 0;
    let tapStartY = 0;
    let tapMoved = false;
    let lastTapTime = 0;
    const isReadingView = () => !!previewEl && previewEl.offsetParent !== null;

    // Obsidian Mobile toggles to Edit mode from an internal timer (no DOM event), so event
    // cancellation alone cannot stop it. Guard view.toggleMode itself for a short window after a
    // detected double-tap, while still allowing explicit header-button / command toggles.
    let doubleTapGuardUntil = 0;
    type ToggleableView = { toggleMode?: (...args: unknown[]) => unknown; getMode?: () => string };
    const mdView = leaf.view as unknown as ToggleableView;
    const originalToggleMode = typeof mdView.toggleMode === "function" ? mdView.toggleMode : null;
    if (originalToggleMode) {
      mdView.toggleMode = function patchedToggleMode(this: unknown, ...args: unknown[]) {
        const ev = (window as unknown as { event?: Event }).event;
        const fromButton =
          !!ev &&
          (ev.type === "click" || ev.type === "pointerup") &&
          !!(ev.target as HTMLElement | null)?.closest?.(".view-header, .view-actions, .clickable-icon, .menu, .modal");
        const guardActive =
          this_settings().markdownBlockDoubleTapEdit &&
          performance.now() < doubleTapGuardUntil &&
          mdView.getMode?.() === "preview";
        if (guardActive && !fromButton) return undefined;
        return originalToggleMode.apply(this, args);
      };
    }
    const this_settings = () => this.plugin.settings;
    const stampGuard = () => {
      doubleTapGuardUntil = performance.now() + 900;
    };

    const onDblTapStart = (ev: TouchEvent) => {
      if (ev.touches.length === 1) {
        tapStartX = ev.touches[0].clientX;
        tapStartY = ev.touches[0].clientY;
        tapMoved = false;
      } else {
        tapMoved = true;
      }
    };
    const onDblTapMove = (ev: TouchEvent) => {
      if (ev.touches.length === 1 && Math.hypot(ev.touches[0].clientX - tapStartX, ev.touches[0].clientY - tapStartY) > 10) {
        tapMoved = true;
      }
    };
    const onDblTapEnd = (ev: TouchEvent) => {
      if (!this.plugin.settings.markdownBlockDoubleTapEdit || !isReadingView()) return;
      if (tapMoved || ev.touches.length > 0) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest("a, button, input, textarea, .canvas-2d-md-hud")) {
        lastTapTime = 0;
        return;
      }
      const now = performance.now();
      if (now - lastTapTime < 450) {
        // Second tap: cancel synthesized mouse/click/dblclick and arm the toggleMode guard
        stampGuard();
        ev.preventDefault();
        lastTapTime = 0;
      } else {
        lastTapTime = now;
      }
    };
    const onDblClickCapture = (ev: MouseEvent) => {
      if (!this.plugin.settings.markdownBlockDoubleTapEdit || !isReadingView()) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest("a, button, input, textarea, .canvas-2d-md-hud")) return;
      stampGuard();
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ev.stopPropagation();
    };
    contentEl.addEventListener("touchstart", onDblTapStart, { passive: true });
    contentEl.addEventListener("touchmove", onDblTapMove, { passive: true });
    contentEl.addEventListener("touchend", onDblTapEnd, { passive: false });
    contentEl.addEventListener("dblclick", onDblClickCapture, true);

    // 2. Floating Reading HUD (Zoom reset pill + compact Aa font-size adjuster)
    const hud = contentEl.createDiv({ cls: "canvas-2d-md-hud" });
    const zoomResetBtn = hud.createEl("button", {
      cls: "canvas-2d-md-pill canvas-2d-md-zoom-pill",
      text: "100% ↺",
      attr: { type: "button", "aria-label": "Reset reading zoom" },
    });
    zoomResetBtn.hidden = true;

    const fontWrap = hud.createDiv({ cls: "canvas-2d-md-font-wrap" });
    const fontToggleBtn = fontWrap.createEl("button", {
      cls: "canvas-2d-md-pill canvas-2d-md-font-toggle",
      text: "Aa",
      attr: { type: "button", "aria-label": "Adjust reading font size" },
    });
    const fontBar = fontWrap.createDiv({ cls: "canvas-2d-md-font-bar" });
    fontBar.hidden = true;

    const stepFont = async (delta: number) => {
      const next = this.clampFontScale((this.plugin.settings.markdownFontScale ?? 100) + delta);
      this.plugin.settings.markdownFontScale = next;
      this.applyFontScale();
      await this.plugin.saveSettings();
    };
    const resetFont = async () => {
      this.plugin.settings.markdownFontScale = 100;
      this.applyFontScale();
      await this.plugin.saveSettings();
    };

    const minusBtn = fontBar.createEl("button", {
      cls: "canvas-2d-md-step-btn",
      text: "A−",
      attr: { type: "button", "aria-label": "Decrease font size" },
    });
    const valBtn = fontBar.createEl("button", {
      cls: "canvas-2d-md-font-val",
      text: `${this.clampFontScale(this.plugin.settings.markdownFontScale ?? 100)}%`,
      attr: { type: "button", "aria-label": "Reset font size to 100%" },
    });
    const plusBtn = fontBar.createEl("button", {
      cls: "canvas-2d-md-step-btn",
      text: "A+",
      attr: { type: "button", "aria-label": "Increase font size" },
    });

    minusBtn.addEventListener("click", (ev) => { ev.stopPropagation(); void stepFont(-5); });
    valBtn.addEventListener("click", (ev) => { ev.stopPropagation(); void resetFont(); });
    plusBtn.addEventListener("click", (ev) => { ev.stopPropagation(); void stepFont(5); });
    fontToggleBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      fontBar.hidden = !fontBar.hidden;
      fontToggleBtn.toggleClass("is-active", !fontBar.hidden);
    });
    const onOutsideTap = (ev: Event) => {
      if (!fontBar.hidden && !fontWrap.contains(ev.target as Node)) {
        fontBar.hidden = true;
        fontToggleBtn.removeClass("is-active");
      }
    };
    contentEl.addEventListener("pointerdown", onOutsideTap);

    // 3. Reading-mode GPU Pinch-to-Zoom + 120Hz Inertial Pan (keeps Obsidian virtual scroller intact -> zero blank screen)
    let zoom = 1.0;
    let panX = 0;
    let panY = 0;
    let pinchActive = false;
    let panActive = false;
    let prevDist = 0;
    let prevMidX = 0;
    let prevMidY = 0;
    let prevPanX = 0;
    let prevPanY = 0;
    let velX = 0;
    let velY = 0;
    let lastMoveTime = 0;
    let inertiaRaf: number | null = null;
    let lastInertiaTime = 0;

    const stopInertia = () => {
      if (inertiaRaf !== null) {
        window.cancelAnimationFrame(inertiaRaf);
        inertiaRaf = null;
      }
      velX = 0;
      velY = 0;
      lastInertiaTime = 0;
    };

    const clampPan = () => {
      if (!previewEl || !sizerEl) return;
      const viewW = previewEl.clientWidth;
      const viewH = previewEl.clientHeight;
      const minX = Math.min(0, viewW * (1 - zoom));
      panX = Math.max(minX, Math.min(0, panX));
      // Keep vertical pan bounded around the current scroll window so content never drifts off-screen
      const scrollY = previewEl.scrollTop;
      const minY = -scrollY * (zoom - 1) - viewH * (zoom - 1);
      const maxY = -scrollY * (zoom - 1) + 40;
      panY = Math.max(minY, Math.min(maxY, panY));
    };

    const renderTransform = () => {
      if (!previewEl || !sizerEl) return;
      if (zoom <= 1.02) {
        stopInertia();
        zoom = 1.0;
        panX = 0;
        panY = 0;
        sizerEl.style.transform = "";
        sizerEl.style.transformOrigin = "";
        previewEl.removeClass("is-md-zoomed");
        zoomResetBtn.hidden = true;
        return;
      }
      clampPan();
      sizerEl.style.transformOrigin = "0 0";
      sizerEl.style.transform = `translate3d(${panX.toFixed(1)}px, ${panY.toFixed(1)}px, 0) scale(${zoom.toFixed(4)})`;
      previewEl.addClass("is-md-zoomed");
      zoomResetBtn.textContent = `${Math.round(zoom * 100)}% ↺`;
      zoomResetBtn.hidden = false;
    };

    const applyPanDelta = (dx: number, dy: number): { hitX: boolean; hitY: boolean } => {
      if (!previewEl) return { hitX: true, hitY: true };
      const wantedX = panX + dx;
      const prevY = panY;
      panX = wantedX;
      panY += dy;
      clampPan();
      const hitX = Math.abs(panX - wantedX) > 0.5;

      // Delegate vertical motion past pan bounds smoothly to native scrollTop for web-like long fling
      const leftoverDy = (prevY + dy) - panY;
      let hitY = false;
      if (Math.abs(leftoverDy) > 0.5) {
        const beforeScroll = previewEl.scrollTop;
        const maxScroll = Math.max(0, previewEl.scrollHeight - previewEl.clientHeight);
        const nextScroll = Math.max(0, Math.min(maxScroll, beforeScroll - leftoverDy / zoom));
        previewEl.scrollTop = nextScroll;
        hitY = Math.abs(nextScroll - beforeScroll) < 0.2;
      }
      renderTransform();
      return { hitX, hitY };
    };

    const startInertia = () => {
      if (inertiaRaf !== null) return;
      lastInertiaTime = performance.now();
      const tick = (now: number) => {
        if (zoom <= 1.02) {
          stopInertia();
          return;
        }
        const dt = Math.min(32, Math.max(1, now - lastInertiaTime));
        lastInertiaTime = now;
        const { hitX, hitY } = applyPanDelta(velX * dt, velY * dt);
        if (hitX) velX = 0;
        if (hitY) velY = 0;

        // Web-like silky low-friction deceleration (frame-rate independent for 120Hz)
        const decay = Math.pow(0.95, dt / 16.67);
        velX *= decay;
        velY *= decay;

        if (Math.hypot(velX, velY) < 0.025) {
          stopInertia();
          return;
        }
        inertiaRaf = window.requestAnimationFrame(tick);
      };
      inertiaRaf = window.requestAnimationFrame(tick);
    };

    zoomResetBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      stopInertia();
      zoom = 1.0;
      renderTransform();
    });

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onPreviewTouchStart = (ev: TouchEvent) => {
      if (!this.plugin.settings.markdownReadingPinchZoom || !previewEl || !sizerEl) return;
      stopInertia();
      if (ev.touches.length === 2) {
        pinchActive = true;
        panActive = false;
        prevDist = getTouchDist(ev.touches[0], ev.touches[1]);
        prevMidX = (ev.touches[0].clientX + ev.touches[1].clientX) / 2;
        prevMidY = (ev.touches[0].clientY + ev.touches[1].clientY) / 2;
        ev.stopPropagation();
      } else if (ev.touches.length === 1 && zoom > 1.02) {
        panActive = true;
        prevPanX = ev.touches[0].clientX;
        prevPanY = ev.touches[0].clientY;
        lastMoveTime = performance.now();
        ev.stopPropagation();
      }
    };

    const onPreviewTouchMove = (ev: TouchEvent) => {
      if (!previewEl || !sizerEl) return;
      if (pinchActive && ev.touches.length === 2) {
        const dist = getTouchDist(ev.touches[0], ev.touches[1]);
        const midX = (ev.touches[0].clientX + ev.touches[1].clientX) / 2;
        const midY = (ev.touches[0].clientY + ev.touches[1].clientY) / 2;
        if (prevDist > 10 && dist > 10) {
          const rect = previewEl.getBoundingClientRect();
          const localX = prevMidX - rect.left;
          const localY = prevMidY - rect.top + previewEl.scrollTop;
          const contentX = (localX - panX) / zoom;
          const contentY = (localY - panY) / zoom;

          const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * (dist / prevDist)));
          const nextLocalX = midX - rect.left;
          const nextLocalY = midY - rect.top + previewEl.scrollTop;
          zoom = nextZoom;
          panX = nextLocalX - contentX * zoom;
          panY = nextLocalY - contentY * zoom;
          renderTransform();
        }
        prevDist = dist;
        prevMidX = midX;
        prevMidY = midY;
        ev.preventDefault();
        ev.stopPropagation();
      } else if (panActive && ev.touches.length === 1 && zoom > 1.02) {
        const cx = ev.touches[0].clientX;
        const cy = ev.touches[0].clientY;
        const dx = cx - prevPanX;
        const dy = cy - prevPanY;
        prevPanX = cx;
        prevPanY = cy;

        const now = performance.now();
        const dt = Math.max(1, now - lastMoveTime);
        lastMoveTime = now;
        velX = velX * 0.4 + (dx / dt) * 0.6;
        velY = velY * 0.4 + (dy / dt) * 0.6;

        applyPanDelta(dx, dy);
        ev.preventDefault();
        ev.stopPropagation();
      }
    };

    const onPreviewTouchEnd = (ev: TouchEvent) => {
      if (ev.touches.length < 2) pinchActive = false;
      if (ev.touches.length === 1 && zoom > 1.02) {
        panActive = true;
        prevPanX = ev.touches[0].clientX;
        prevPanY = ev.touches[0].clientY;
        velX = 0;
        velY = 0;
        lastMoveTime = performance.now();
      } else if (ev.touches.length === 0) {
        const wasPanning = panActive;
        panActive = false;
        if (zoom <= 1.04) {
          stopInertia();
          zoom = 1.0;
          renderTransform();
        } else if (wasPanning && performance.now() - lastMoveTime <= 80 && Math.hypot(velX, velY) >= 0.04) {
          startInertia();
        }
      }
    };

    if (previewEl) {
      previewEl.addEventListener("touchstart", onPreviewTouchStart, { passive: true });
      previewEl.addEventListener("touchmove", onPreviewTouchMove, { passive: false });
      previewEl.addEventListener("touchend", onPreviewTouchEnd, { passive: true });
      previewEl.addEventListener("touchcancel", onPreviewTouchEnd, { passive: true });
    }

    this.cleanups.push(() => {
      stopInertia();
      contentEl.removeEventListener("touchstart", onContentTouchStart);
      contentEl.removeEventListener("touchmove", onContentTouchMove);
      contentEl.removeEventListener("touchend", onContentTouchEnd);
      contentEl.removeEventListener("touchstart", onDblTapStart);
      contentEl.removeEventListener("touchmove", onDblTapMove);
      contentEl.removeEventListener("touchend", onDblTapEnd);
      contentEl.removeEventListener("dblclick", onDblClickCapture, true);
      if (originalToggleMode) mdView.toggleMode = originalToggleMode;
      contentEl.removeEventListener("pointerdown", onOutsideTap);
      if (previewEl) {
        previewEl.removeEventListener("touchstart", onPreviewTouchStart);
        previewEl.removeEventListener("touchmove", onPreviewTouchMove);
        previewEl.removeEventListener("touchend", onPreviewTouchEnd);
        previewEl.removeEventListener("touchcancel", onPreviewTouchEnd);
        previewEl.removeClass("is-md-zoomed");
      }
      if (sizerEl) {
        sizerEl.style.transform = "";
        sizerEl.style.transformOrigin = "";
      }
      hud.remove();
    });
  }
}
