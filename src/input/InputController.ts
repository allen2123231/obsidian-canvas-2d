import type { GraphVisibilityState } from "../core/GraphEngine";
import type { EdgeSide, JsonCanvasDocument } from "../core/types";
import type { Viewport } from "../core/Viewport";
import type {
  Canvas2DRenderer,
  RenderInteractionState,
} from "../render/Canvas2DRenderer";
import type { IInkLayer } from "../render/InkLayer";

interface ActivePointer {
  id: number;
  pointerType: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  downTime: number;
}

export interface InputCallbacks {
  getDocument: () => JsonCanvasDocument;
  getVisibility: () => GraphVisibilityState;
  getLodOverviewThreshold: () => number;
  isInkDrawingMode: () => boolean;
  onToggleGroupCollapse: (groupId: string) => void;
  onToggleMindmapCollapse: (nodeId: string, side: EdgeSide) => void;
  onOpenWikilink: (target: string) => void;
  onOpenFile: (filePath: string, subpath?: string) => void;
  onOpenExternalUrl: (url: string) => void;
  onFitToView: () => void;
}

const TAP_MAX_DIST_PX = 10;
const TAP_MAX_DURATION_MS = 450;
const DOUBLE_TAP_WINDOW_MS = 300;
const INERTIA_STOP_SPEED = 0.03; // px/ms

export class InputController {
  private canvas: HTMLCanvasElement;
  private viewport: Viewport;
  private renderer: Canvas2DRenderer;
  private inkLayer: IInkLayer;
  private callbacks: InputCallbacks;

  private pointers = new Map<number, ActivePointer>();
  private activePenPointerId: number | null = null;
  private isDragging = false;
  private didPinch = false;

  // Pinch tracking
  private prevPinchDist = 0;
  private prevPinchMidX = 0;
  private prevPinchMidY = 0;

  // Inertial pan velocity (CSS px / ms)
  private velX = 0;
  private velY = 0;
  private lastMoveTime = 0;
  private lastAnimTime = 0;

  // Double-tap tracking
  private lastBgTapTime = 0;

  public interaction: RenderInteractionState = {
    selectedNodeId: null,
    hoveredNodeId: null,
    hoveredWikilink: null,
    hoveredGroupToggleId: null,
    hoveredMindmapHandle: null,
  };

  constructor(
    canvas: HTMLCanvasElement,
    viewport: Viewport,
    renderer: Canvas2DRenderer,
    inkLayer: IInkLayer,
    callbacks: InputCallbacks,
  ) {
    this.canvas = canvas;
    this.viewport = viewport;
    this.renderer = renderer;
    this.inkLayer = inkLayer;
    this.callbacks = callbacks;
    this.attach();
  }

  public destroy(): void {
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.pointers.clear();
    this.velX = 0;
    this.velY = 0;
  }

  public stopInertia(): void {
    this.velX = 0;
    this.velY = 0;
    this.lastAnimTime = 0;
  }

  /**
   * Called inside Canvas2DRenderer's RAF loop. Returns true while inertia is still active.
   */
  public stepAnimation = (now: number): boolean => {
    if (this.pointers.size > 0) {
      this.lastAnimTime = 0;
      return false;
    }

    const speed = Math.hypot(this.velX, this.velY);
    if (speed < INERTIA_STOP_SPEED) {
      this.velX = 0;
      this.velY = 0;
      this.lastAnimTime = 0;
      return false;
    }

    const dt =
      this.lastAnimTime > 0 ? Math.min(32, Math.max(1, now - this.lastAnimTime)) : 8.33;
    this.lastAnimTime = now;

    this.viewport.panBy(this.velX * dt, this.velY * dt);

    // Frame-rate independent friction (tuned for 120Hz smooth glide)
    const decay = Math.pow(0.92, dt / 16.67);
    this.velX *= decay;
    this.velY *= decay;

    if (Math.hypot(this.velX, this.velY) < INERTIA_STOP_SPEED) {
      this.velX = 0;
      this.velY = 0;
      this.lastAnimTime = 0;
      return false;
    }

    return true;
  };

  private attach(): void {
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private toLocalCoords(ev: { clientX: number; clientY: number }): {
    x: number;
    y: number;
  } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  private onPointerDown = (ev: PointerEvent): void => {
    // Only handle primary button for mouse; touch/pen are always accepted
    if (ev.pointerType === "mouse" && ev.button !== 0) return;

    // Hardware palm rejection when S-Pen Ink Drawing Mode is explicitly active
    if (this.inkLayer.enabled && this.callbacks.isInkDrawingMode()) {
      if (ev.pointerType === "pen") {
        this.activePenPointerId = ev.pointerId;
        this.stopInertia();
        return;
      }
      if (ev.pointerType === "touch" && this.activePenPointerId !== null) {
        return;
      }
    }

    this.stopInertia();
    try {
      this.canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore synthetic events where pointer capture is unavailable
    }

    const pt = this.toLocalCoords(ev);
    const now = performance.now();

    this.pointers.set(ev.pointerId, {
      id: ev.pointerId,
      pointerType: ev.pointerType,
      startX: pt.x,
      startY: pt.y,
      x: pt.x,
      y: pt.y,
      downTime: now,
    });

    if (this.pointers.size === 1) {
      this.isDragging = false;
      this.didPinch = false;
      this.lastMoveTime = now;
    } else if (this.pointers.size === 2) {
      this.didPinch = true;
      this.isDragging = true;
      this.velX = 0;
      this.velY = 0;
      const [p1, p2] = Array.from(this.pointers.values());
      this.prevPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      this.prevPinchMidX = (p1.x + p2.x) / 2;
      this.prevPinchMidY = (p1.y + p2.y) / 2;
    }
  };

  private onPointerMove = (ev: PointerEvent): void => {
    const pt = this.toLocalCoords(ev);

    // S-Pen & Mouse hover highlight (buttons === 0)
    if (
      !this.pointers.has(ev.pointerId) &&
      (ev.pointerType === "pen" || ev.pointerType === "mouse") &&
      ev.buttons === 0
    ) {
      this.updateHover(pt.x, pt.y);
      return;
    }

    const active = this.pointers.get(ev.pointerId);
    if (!active) return;

    const prevX = active.x;
    const prevY = active.y;
    active.x = pt.x;
    active.y = pt.y;

    if (this.pointers.size === 1) {
      const dx = pt.x - prevX;
      const dy = pt.y - prevY;
      const totalDist = Math.hypot(pt.x - active.startX, pt.y - active.startY);

      if (!this.isDragging && totalDist >= TAP_MAX_DIST_PX) {
        this.isDragging = true;
      }

      if (this.isDragging) {
        this.viewport.panBy(dx, dy);
        const now = performance.now();
        const dt = Math.max(1, now - this.lastMoveTime);
        this.lastMoveTime = now;

        // Smoothed instantaneous velocity for natural inertial release
        const instVx = dx / dt;
        const instVy = dy / dt;
        this.velX = this.velX * 0.45 + instVx * 0.55;
        this.velY = this.velY * 0.45 + instVy * 0.55;

        this.renderer.markDirty();
      }
    } else if (this.pointers.size >= 2) {
      const [p1, p2] = Array.from(this.pointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      const midDx = midX - this.prevPinchMidX;
      const midDy = midY - this.prevPinchMidY;
      this.viewport.panBy(midDx, midDy);

      if (this.prevPinchDist > 4 && dist > 4) {
        const zoomFactor = dist / this.prevPinchDist;
        this.viewport.zoomAt(midX, midY, this.viewport.scale * zoomFactor);
      }

      this.prevPinchDist = dist;
      this.prevPinchMidX = midX;
      this.prevPinchMidY = midY;
      this.renderer.markDirty();
    }
  };

  private onPointerUp = (ev: PointerEvent): void => {
    if (ev.pointerId === this.activePenPointerId) {
      this.activePenPointerId = null;
      return;
    }

    const active = this.pointers.get(ev.pointerId);
    if (!active) return;

    const pt = this.toLocalCoords(ev);
    const elapsed = performance.now() - active.downTime;
    const totalDist = Math.hypot(pt.x - active.startX, pt.y - active.startY);

    this.pointers.delete(ev.pointerId);

    if (
      ev.type === "pointerup" &&
      !this.didPinch &&
      !this.isDragging &&
      totalDist < TAP_MAX_DIST_PX &&
      elapsed <= TAP_MAX_DURATION_MS
    ) {
      this.stopInertia();
      this.handleTap(pt.x, pt.y);
      return;
    }

    if (this.pointers.size === 1) {
      // Transitioning from 2 fingers back to 1: reset velocity so lifting 1 finger never flings
      this.stopInertia();
      const remaining = Array.from(this.pointers.values())[0];
      remaining.startX = remaining.x;
      remaining.startY = remaining.y;
    } else if (this.pointers.size === 0) {
      // If pointer paused > 80ms before lifting, cancel inertia
      if (performance.now() - this.lastMoveTime > 80) {
        this.stopInertia();
      } else if (Math.hypot(this.velX, this.velY) >= INERTIA_STOP_SPEED) {
        this.lastAnimTime = performance.now();
        this.renderer.markDirty();
      }
    }
  };

  private onPointerLeave = (): void => {
    if (
      this.interaction.hoveredNodeId !== null ||
      this.interaction.hoveredWikilink !== null ||
      this.interaction.hoveredGroupToggleId !== null ||
      this.interaction.hoveredMindmapHandle !== null
    ) {
      this.interaction.hoveredNodeId = null;
      this.interaction.hoveredWikilink = null;
      this.interaction.hoveredGroupToggleId = null;
      this.interaction.hoveredMindmapHandle = null;
      this.canvas.style.cursor = "default";
      this.renderer.markDirty();
    }
  };

  private onWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    this.stopInertia();
    const pt = this.toLocalCoords(ev);

    if (ev.ctrlKey || ev.metaKey || Math.abs(ev.deltaY) > 0) {
      // Smooth exponential wheel zoom around pointer
      const zoomIntensity = ev.ctrlKey ? 0.008 : 0.0018;
      const factor = Math.exp(-ev.deltaY * zoomIntensity);
      if (this.viewport.zoomAt(pt.x, pt.y, this.viewport.scale * factor)) {
        this.renderer.markDirty();
      }
    }
  };

  private updateHover(sx: number, sy: number): void {
    const world = this.viewport.screenToWorld(sx, sy);
    const hit = this.renderer.hitTest(
      world.x,
      world.y,
      this.callbacks.getDocument(),
      this.callbacks.getVisibility(),
      this.viewport.scale,
      this.callbacks.getLodOverviewThreshold(),
      this.interaction,
    );

    const nextNodeId =
      hit.type === "wikilink" ||
      hit.type === "file" ||
      hit.type === "link" ||
      hit.type === "node" ||
      hit.type === "group"
        ? hit.node.id
        : hit.type === "group-toggle"
          ? hit.groupId
          : hit.type === "mindmap-toggle"
            ? hit.nodeId
            : null;

    const nextLink =
      hit.type === "wikilink"
        ? {
            nodeId: hit.node.id,
            target: hit.target,
            x: hit.box.x,
            y: hit.box.y,
            width: hit.box.width,
            height: hit.box.height,
          }
        : null;

    const nextGroupToggleId = hit.type === "group-toggle" ? hit.groupId : null;
    const nextMindmapHandle =
      hit.type === "mindmap-toggle"
        ? { nodeId: hit.nodeId, side: hit.side }
        : null;

    const changed =
      this.interaction.hoveredNodeId !== nextNodeId ||
      this.interaction.hoveredWikilink?.nodeId !== nextLink?.nodeId ||
      this.interaction.hoveredWikilink?.target !== nextLink?.target ||
      this.interaction.hoveredGroupToggleId !== nextGroupToggleId ||
      this.interaction.hoveredMindmapHandle?.nodeId !== nextMindmapHandle?.nodeId ||
      this.interaction.hoveredMindmapHandle?.side !== nextMindmapHandle?.side;

    if (changed) {
      this.interaction.hoveredNodeId = nextNodeId;
      this.interaction.hoveredWikilink = nextLink;
      this.interaction.hoveredGroupToggleId = nextGroupToggleId;
      this.interaction.hoveredMindmapHandle = nextMindmapHandle;
      this.canvas.style.cursor =
        hit.type === "wikilink" ||
        hit.type === "file" ||
        hit.type === "link" ||
        hit.type === "group-toggle" ||
        hit.type === "mindmap-toggle"
          ? "pointer"
          : "default";
      this.renderer.markDirty();
    }
  }

  private handleTap(sx: number, sy: number): void {
    const world = this.viewport.screenToWorld(sx, sy);
    const hit = this.renderer.hitTest(
      world.x,
      world.y,
      this.callbacks.getDocument(),
      this.callbacks.getVisibility(),
      this.viewport.scale,
      this.callbacks.getLodOverviewThreshold(),
      this.interaction,
    );

    if (hit.type === "group-toggle") {
      this.interaction.selectedNodeId = null;
      this.callbacks.onToggleGroupCollapse(hit.groupId);
      return;
    }

    if (hit.type === "mindmap-toggle") {
      this.interaction.selectedNodeId = null;
      this.callbacks.onToggleMindmapCollapse(hit.nodeId, hit.side);
      return;
    }

    if (hit.type === "wikilink") {
      this.interaction.selectedNodeId = hit.node.id;
      this.renderer.markDirty();
      this.callbacks.onOpenWikilink(hit.target);
      return;
    }

    if (hit.type === "file") {
      this.interaction.selectedNodeId = hit.node.id;
      this.renderer.markDirty();
      this.callbacks.onOpenFile(hit.file, hit.subpath);
      return;
    }

    if (hit.type === "link") {
      this.interaction.selectedNodeId = hit.node.id;
      this.renderer.markDirty();
      this.callbacks.onOpenExternalUrl(hit.url);
      return;
    }

    if (hit.type === "node" || hit.type === "group") {
      this.interaction.selectedNodeId = hit.node.id;
      this.renderer.markDirty();
      return;
    }

    // Background tap: clear selection; double-tap fits entire canvas to view
    const now = performance.now();
    this.interaction.selectedNodeId = null;
    if (now - this.lastBgTapTime <= DOUBLE_TAP_WINDOW_MS) {
      this.lastBgTapTime = 0;
      this.callbacks.onFitToView();
    } else {
      this.lastBgTapTime = now;
      this.renderer.markDirty();
    }
  }
}
