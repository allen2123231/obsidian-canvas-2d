import type { GraphVisibilityState } from "../core/GraphEngine";
import type { EdgeSide, JsonCanvasDocument, ResizeCorner } from "../core/types";
import { rectsIntersect, type Viewport } from "../core/Viewport";
import type {
  Canvas2DRenderer,
  RenderInteractionState,
} from "../render/Canvas2DRenderer";
import type { IInkLayer } from "../render/InkLayer";
import { editingHandles } from "./editingHandles";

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
  onBeforeGesture: () => boolean | void;
  onBeginEdit: (id: string, mode: "move" | "resize") => void;
  onEditDelta: (id: string, mode: "move" | "resize", dx: number, dy: number, bypassSnap?: boolean, corner?: ResizeCorner) => void;
  onEndEdit: (cancel: boolean) => void;
  onEditText: (id: string) => void;
  onConnect: (fromId: string, toId: string, fromSide?: EdgeSide) => void;
  onQuickBranch?: (fromId: string, side: EdgeSide, targetCenter?: { x: number; y: number }) => void;
  onReconnectEdge?: (edgeId: string, end: "from" | "to", targetNodeId: string) => void;
  onPenContext: (id: string | null, x: number, y: number) => void;
  onMarqueeComplete?: (selectedIds: string[]) => void;
}

const TAP_MAX_DIST_PX = 10;
const TAP_MAX_DURATION_MS = 450;
const DOUBLE_TAP_WINDOW_MS = 300;
const LONG_PRESS_DRAG_MS = 180;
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
  private lastBgTapTime = -Infinity;
  private lastNodeTap: { id: string; time: number } | null = null;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  public marqueeMode = false;
  private marqueeOriginWorld: { x: number; y: number } | null = null;
  private gesture: {
    id: string;
    mode: "move" | "resize" | "connect" | "reconnect" | "marquee";
    begun: boolean;
    corner?: ResizeCorner;
    side?: EdgeSide;
    edgeEnd?: "from" | "to";
  } | null = null;

  public interaction: RenderInteractionState = {
    selectedNodeId: null,
    selectedNodeIds: [],
    selectedEdgeId: null,
    hoveredNodeId: null,
    hoveredWikilink: null,
    hoveredGroupToggleId: null,
    hoveredMindmapHandle: null,
    isTransforming: false,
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
    this.cancelGesture();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("lostpointercapture", this.onPointerCancel);
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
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

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  public cancelGesture(): void {
    this.clearLongPress();
    if (this.gesture?.begun && this.gesture.mode !== "connect" && this.gesture.mode !== "marquee") {
      this.callbacks.onEndEdit(true);
    }
    this.gesture = null;
    this.marqueeOriginWorld = null;
    this.interaction.marqueeRect = null;
    this.interaction.connectionPreview = null;
    this.interaction.alignmentGuides = [];
    this.interaction.isTransforming = false;
    this.stopInertia();
    this.renderer.markDirty();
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
    this.canvas.addEventListener("lostpointercapture", this.onPointerCancel);
    this.canvas.addEventListener("contextmenu", this.onContextMenu);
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
    // Reject palm contacts throughout stylus editing.
    if (ev.pointerType === "touch" && (this.activePenPointerId !== null ||
        Array.from(this.pointers.values()).some(p => p.pointerType === "pen"))) return;
    if (this.callbacks.onBeforeGesture() === true) {
      return;
    }
    if (ev.pointerType === "pen" && (ev.button === 2 || (ev.buttons & 2) !== 0)) {
      const pt = this.toLocalCoords(ev);
      const hit = this.hitAt(pt.x, pt.y);
      const id = "node" in hit ? hit.node.id : null;
      this.interaction.selectedNodeId = id;
      this.callbacks.onPenContext(id, ev.clientX, ev.clientY);
      this.renderer.markDirty();
      return;
    }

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

    // A palm may land before the stylus. Hand the interaction to the pen alone.
    if (ev.pointerType === "pen" && Array.from(this.pointers.values()).some(p => p.pointerType === "touch")) {
      this.cancelGesture();
      this.pointers.clear();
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
      this.clearLongPress();
      const world = this.viewport.screenToWorld(pt.x, pt.y);
      if (this.marqueeMode) {
        this.marqueeOriginWorld = world;
        this.gesture = { id: "__marquee__", mode: "marquee", begun: false };
        this.isDragging = false;
        this.didPinch = false;
        this.lastMoveTime = now;
        return;
      }
      const multiIds = this.interaction.selectedNodeIds ?? [];
      const selected = multiIds.length <= 1
        ? this.callbacks.getDocument().nodes.find(n => n.id === this.interaction.selectedNodeId)
        : undefined;
      const handle = selected && editingHandles(selected, this.viewport.scale).find(h =>
        Math.hypot(h.x - world.x, h.y - world.y) <= 22 / this.viewport.scale);
      const hit = this.hitAt(pt.x, pt.y);
      if (selected && handle) {
        this.gesture = handle.kind === "resize"
          ? { id: selected.id, mode: "resize", corner: handle.corner, begun: false }
          : { id: selected.id, mode: "connect", side: handle.side, begun: false };
      } else if (hit.type === "edge-endpoint") {
        this.gesture = { id: hit.edge.id, mode: "reconnect", edgeEnd: hit.end, begun: false };
      } else if ("node" in hit) {
        const isAlreadySelected =
          hit.node.id === this.interaction.selectedNodeId || multiIds.includes(hit.node.id);
        const isPrecisionPointer = ev.pointerType === "pen" || ev.pointerType === "mouse";
        if (isAlreadySelected || isPrecisionPointer) {
          this.gesture = { id: hit.node.id, mode: "move", begun: false };
        } else {
          // UX-001 #1: Touch sliding on an unselected card/group pans the canvas safely.
          // Holding still for 180ms arms direct drag without lifting the finger.
          this.gesture = null;
          const targetId = hit.node.id;
          const pointerId = ev.pointerId;
          this.longPressTimer = setTimeout(() => {
            this.longPressTimer = null;
            if (this.pointers.size === 1 && this.pointers.has(pointerId) && !this.isDragging && !this.didPinch) {
              this.interaction.selectedNodeId = targetId;
              this.interaction.selectedNodeIds = [];
              this.interaction.selectedEdgeId = null;
              this.gesture = { id: targetId, mode: "move", begun: false };
              this.renderer.markDirty();
            }
          }, LONG_PRESS_DRAG_MS);
        }
      } else this.gesture = null;
      this.isDragging = false;
      this.didPinch = false;
      this.lastMoveTime = now;
    } else if (this.pointers.size === 2) {
      this.cancelGesture();
      this.didPinch = true;
      this.isDragging = true;
      this.interaction.isTransforming = true;
      this.velX = 0;
      this.velY = 0;
      const [p1, p2] = Array.from(this.pointers.values());
      this.prevPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      this.prevPinchMidX = (p1.x + p2.x) / 2;
      this.prevPinchMidY = (p1.y + p2.y) / 2;
      this.renderer.markDirty();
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
        this.clearLongPress();
        this.isDragging = true;
      }

      if (this.isDragging) {
        if (this.gesture && !this.didPinch) {
          const gesture = this.gesture;
          const first = !gesture.begun;
          if (first) {
            gesture.begun = true;
            this.interaction.isTransforming = true;
            if (gesture.mode === "marquee") {
              this.interaction.selectedNodeId = null;
              this.interaction.selectedNodeIds = [];
              this.interaction.selectedEdgeId = null;
            } else if (gesture.mode !== "reconnect") {
              const multi = this.interaction.selectedNodeIds ?? [];
              if (!(gesture.mode === "move" && multi.length > 1 && multi.includes(gesture.id))) {
                this.interaction.selectedNodeId = gesture.id;
                this.interaction.selectedNodeIds = [];
              }
              this.interaction.selectedEdgeId = null;
            }
            this.lastNodeTap = null;
            if (gesture.mode === "move" || gesture.mode === "resize") {
              this.callbacks.onBeginEdit(gesture.id, gesture.mode);
            }
          }
          if (gesture.mode === "marquee" && this.marqueeOriginWorld) {
            const cur = this.viewport.screenToWorld(pt.x, pt.y);
            this.interaction.marqueeRect = {
              x: Math.min(this.marqueeOriginWorld.x, cur.x),
              y: Math.min(this.marqueeOriginWorld.y, cur.y),
              width: Math.abs(cur.x - this.marqueeOriginWorld.x),
              height: Math.abs(cur.y - this.marqueeOriginWorld.y),
            };
          } else if (gesture.mode === "connect") {
            const world = this.viewport.screenToWorld(pt.x, pt.y);
            this.interaction.connectionPreview = { fromId: gesture.id, fromSide: gesture.side, ...world };
          } else if (gesture.mode === "reconnect") {
            const world = this.viewport.screenToWorld(pt.x, pt.y);
            const edge = this.callbacks.getDocument().edges.find(e => e.id === gesture.id);
            if (edge) {
              const anchorNodeId = gesture.edgeEnd === "from" ? edge.toNode : edge.fromNode;
              const anchorSide = gesture.edgeEnd === "from" ? edge.toSide : edge.fromSide;
              this.interaction.connectionPreview = { fromId: anchorNodeId, fromSide: anchorSide, ...world };
            }
          } else if (gesture.mode === "move" || gesture.mode === "resize") {
            this.callbacks.onEditDelta(gesture.id, gesture.mode,
              (first ? pt.x - active.startX : dx) / this.viewport.scale,
              (first ? pt.y - active.startY : dy) / this.viewport.scale, ev.altKey, gesture.corner);
          }
          this.stopInertia();
          this.renderer.markDirty();
          return;
        }
        this.interaction.isTransforming = true;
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

    this.clearLongPress();
    const pt = this.toLocalCoords(ev);
    const elapsed = performance.now() - active.downTime;
    const totalDist = Math.hypot(pt.x - active.startX, pt.y - active.startY);

    this.pointers.delete(ev.pointerId);

    if (this.gesture?.begun) {
      const gesture = this.gesture;
      if (gesture.mode === "marquee") {
        const rect = this.interaction.marqueeRect;
        let selectedIds: string[] = [];
        if (ev.type === "pointerup" && rect && (rect.width > 4 || rect.height > 4)) {
          const hidden = this.callbacks.getVisibility().hiddenNodeIds;
          const visible = this.callbacks.getDocument().nodes.filter(n => !hidden.has(n.id) && rectsIntersect(n, rect));
          const cards = visible.filter(n => n.type !== "group");
          const chosen = cards.length > 0 ? cards : visible;
          selectedIds = chosen.map(n => n.id);
          if (selectedIds.length === 1) {
            this.interaction.selectedNodeId = selectedIds[0];
            this.interaction.selectedNodeIds = [];
          } else if (selectedIds.length > 1) {
            this.interaction.selectedNodeId = null;
            this.interaction.selectedNodeIds = selectedIds;
          }
        }
        this.marqueeOriginWorld = null;
        this.interaction.marqueeRect = null;
        this.marqueeMode = false;
        this.gesture = null;
        this.interaction.isTransforming = false;
        this.stopInertia();
        this.callbacks.onMarqueeComplete?.(selectedIds);
        this.renderer.markDirty();
        return;
      }
      if (gesture.mode === "connect" || gesture.mode === "reconnect") {
        const world = this.viewport.screenToWorld(pt.x, pt.y);
        const nodes = this.callbacks.getDocument().nodes;
        const excludeId = gesture.mode === "connect" ? gesture.id : "";
        const target = [...nodes].reverse().filter(n => n.type !== "group")
          .concat([...nodes].reverse().filter(n => n.type === "group"))
          .find(n => n.id !== excludeId && !this.callbacks.getVisibility().hiddenNodeIds.has(n.id) &&
            world.x >= n.x && world.x <= n.x + n.width && world.y >= n.y && world.y <= n.y + n.height);
        if (ev.type === "pointerup") {
          if (gesture.mode === "connect") {
            if (target) {
              this.callbacks.onConnect(gesture.id, target.id, gesture.side);
            } else if (gesture.side) {
              this.callbacks.onQuickBranch?.(gesture.id, gesture.side, world);
            }
          } else if (gesture.mode === "reconnect" && target && gesture.edgeEnd) {
            this.callbacks.onReconnectEdge?.(gesture.id, gesture.edgeEnd, target.id);
          }
        }
      } else this.callbacks.onEndEdit(ev.type !== "pointerup");
      this.gesture = null;
      this.interaction.connectionPreview = null;
      this.interaction.alignmentGuides = [];
      this.interaction.isTransforming = false;
      this.stopInertia();
      this.renderer.markDirty();
      return;
    }
    const tapConnect =
      this.gesture?.mode === "connect" && this.gesture.side
        ? { id: this.gesture.id, side: this.gesture.side }
        : null;
    const wasHandle = this.gesture?.mode === "resize" || this.gesture?.mode === "connect" || this.gesture?.mode === "reconnect";
    this.gesture = null;
    if (ev.type !== "pointerup") {
      this.stopInertia();
      return;
    }
    if (tapConnect && !this.didPinch && totalDist < TAP_MAX_DIST_PX && elapsed <= TAP_MAX_DURATION_MS) {
      this.stopInertia();
      this.callbacks.onQuickBranch?.(tapConnect.id, tapConnect.side);
      return;
    }
    if (wasHandle) return;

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
      this.interaction.isTransforming = false;
      // If pointer paused > 80ms before lifting, cancel inertia
      if (performance.now() - this.lastMoveTime > 80) {
        this.stopInertia();
        this.renderer.markDirty();
      } else if (Math.hypot(this.velX, this.velY) >= INERTIA_STOP_SPEED) {
        this.lastAnimTime = performance.now();
        this.renderer.markDirty();
      } else {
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

  private onPointerCancel = (ev: PointerEvent): void => {
    if (this.pointers.has(ev.pointerId)) {
      this.pointers.delete(ev.pointerId);
      this.cancelGesture();
      this.didPinch = true;
    }
  };

  private onContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
    // Pen side-button already opens its menu on pointerdown.
    if ((ev as PointerEvent).pointerType === "pen") return;
    if (this.callbacks.onBeforeGesture() === true) {
      return;
    }
    const pt = this.toLocalCoords(ev);
    const hit = this.hitAt(pt.x, pt.y);
    const id = "node" in hit ? hit.node.id : null;
    this.interaction.selectedNodeId = id;
    this.callbacks.onPenContext(id, ev.clientX, ev.clientY);
    this.renderer.markDirty();
  };

  private onWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    if (this.pointers.size > 0) return;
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
      hit.type === "file-open" ||
      hit.type === "link-open" ||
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
        hit.type === "file-open" ||
        hit.type === "link-open" ||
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

    const nowTap = performance.now();
    if (hit.type !== "background") this.lastBgTapTime = -Infinity;

    // Close-zoom LOD open badge on File / Link cards: single tap opens immediately
    if (hit.type === "file-open") {
      this.lastNodeTap = null;
      this.interaction.selectedNodeId = hit.node.id;
      this.interaction.selectedEdgeId = null;
      this.renderer.markDirty();
      this.callbacks.onOpenFile(hit.file, hit.subpath);
      return;
    }
    if (hit.type === "link-open") {
      this.lastNodeTap = null;
      this.interaction.selectedNodeId = hit.node.id;
      this.interaction.selectedEdgeId = null;
      this.renderer.markDirty();
      this.callbacks.onOpenExternalUrl(hit.url);
      return;
    }

    // Close-zoom LOD wikilink inside Text card (Option 4B): single tap opens directly
    if (hit.type === "wikilink") {
      this.lastNodeTap = null;
      this.interaction.selectedNodeId = hit.node.id;
      this.interaction.selectedEdgeId = null;
      this.renderer.markDirty();
      this.callbacks.onOpenWikilink(hit.target);
      return;
    }

    // Double-tap primary action symmetry: Text -> inline edit, Group -> inline label edit, File/Link -> open
    if ("node" in hit) {
      if (this.lastNodeTap?.id === hit.node.id && nowTap - this.lastNodeTap.time <= DOUBLE_TAP_WINDOW_MS) {
        this.lastNodeTap = null;
        if (hit.node.type === "text" || hit.node.type === "group") {
          this.callbacks.onEditText(hit.node.id);
          return;
        }
        if (hit.type === "file") {
          this.callbacks.onOpenFile(hit.file, hit.subpath);
          return;
        }
        if (hit.type === "link") {
          this.callbacks.onOpenExternalUrl(hit.url);
          return;
        }
      }
      this.lastNodeTap = { id: hit.node.id, time: nowTap };
    } else {
      this.lastNodeTap = null;
    }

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

    // Single tap on File / Link / Text / Group body: always selects safely (never accidentally navigates)
    if (hit.type === "file" || hit.type === "link" || hit.type === "node" || hit.type === "group") {
      this.interaction.selectedNodeId = hit.node.id;
      this.interaction.selectedNodeIds = [];
      this.interaction.selectedEdgeId = null;
      this.renderer.markDirty();
      return;
    }

    if (hit.type === "edge") {
      this.interaction.selectedNodeId = null;
      this.interaction.selectedNodeIds = [];
      this.interaction.selectedEdgeId = hit.edge.id;
      this.renderer.markDirty();
      return;
    }

    // Background tap: clear selection; double-tap fits entire canvas to view
    const now = performance.now();
    this.interaction.selectedNodeId = null;
    this.interaction.selectedNodeIds = [];
    this.interaction.selectedEdgeId = null;
    if (now - this.lastBgTapTime <= DOUBLE_TAP_WINDOW_MS) {
      this.lastBgTapTime = -Infinity;
      this.callbacks.onFitToView();
    } else {
      this.lastBgTapTime = now;
      this.renderer.markDirty();
    }
  }

  private hitAt(sx: number, sy: number) {
    const world = this.viewport.screenToWorld(sx, sy);
    return this.renderer.hitTest(world.x, world.y, this.callbacks.getDocument(),
      this.callbacks.getVisibility(), this.viewport.scale,
      this.callbacks.getLodOverviewThreshold(), this.interaction);
  }
}
