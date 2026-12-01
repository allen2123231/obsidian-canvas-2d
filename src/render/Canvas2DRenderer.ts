import {
  getCollapsedGroupChildCount,
  isGroupCollapsed,
  type GraphVisibilityState,
  type MindmapHandle,
} from "../core/GraphEngine";
import type {
  CanvasEdge,
  CanvasFileNode,
  CanvasGroupNode,
  CanvasLinkNode,
  CanvasNode,
  CanvasTextNode,
  EdgeSide,
  JsonCanvasDocument,
} from "../core/types";
import {
  rectsIntersect,
  Viewport,
  type WorldPoint,
  type WorldRect,
} from "../core/Viewport";
import type { AnimationEngine } from "./AnimationEngine";
import { editingHandles, getNodeShape } from "../input/editingHandles";
import type { CardShapeType } from "../core/types";
import type { AlignmentGuide } from "../core/AlignmentEngine";
import type { IInkLayer } from "./InkLayer";
import { TextLayoutCache, type WikilinkHitBox } from "./TextLayoutCache";
import {
  DEFAULT_NORD_PALETTE,
  resolveCanvasColor,
  resolveThemePalette,
  withAlpha,
  type ThemePalette,
} from "./ThemePalette";

export const LINK_INTERACTION_MIN_SCALE = 0.72;

export type HitTarget =
  | { type: "group-toggle"; groupId: string }
  | { type: "mindmap-toggle"; nodeId: string; side: EdgeSide }
  | {
      type: "wikilink";
      node: CanvasTextNode;
      target: string;
      display: string;
      box: WikilinkHitBox;
    }
  | { type: "file-open"; node: CanvasFileNode; file: string; subpath?: string }
  | { type: "link-open"; node: CanvasLinkNode; url: string }
  | { type: "file"; node: CanvasFileNode; file: string; subpath?: string }
  | { type: "link"; node: CanvasLinkNode; url: string }
  | { type: "node"; node: CanvasNode }
  | { type: "group"; node: CanvasGroupNode }
  | { type: "edge-endpoint"; edge: CanvasEdge; end: "from" | "to" }
  | { type: "edge"; edge: CanvasEdge; mid: WorldPoint }
  | { type: "background" };

export interface RenderInteractionState {
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  selectedEdgeId?: string | null;
  hoveredNodeId: string | null;
  hoveredWikilink: { nodeId: string; target: string; x: number; y: number; width: number; height: number } | null;
  hoveredGroupToggleId: string | null;
  hoveredMindmapHandle: { nodeId: string; side: EdgeSide } | null;
  connectionPreview?: { fromId: string; fromSide?: EdgeSide; x: number; y: number } | null;
  alignmentGuides?: AlignmentGuide[];
  marqueeRect?: WorldRect | null;
  isTransforming?: boolean;
}

export interface FrameStats {
  lastFrameMs: number;
  visibleNodes: number;
  visibleEdges: number;
}

const OVERVIEW_THRESHOLD = 0.45;
const COMPACT_THRESHOLD = 0.72;
const CULL_MARGIN_WORLD = 140;

export class Canvas2DRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private palette: ThemePalette = DEFAULT_NORD_PALETTE;
  private textCache = new TextLayoutCache(512);
  /** Exact rendered world-space hit rects for group collapse toggles & headers (zero drift). */
  private groupToggleRects = new Map<string, WorldRect>();
  private groupHeaderRects = new Map<string, WorldRect>();
  private cssWidth = 1;
  private cssHeight = 1;
  private dpr = 1;

  private dirty = false;
  private rafId: number | null = null;
  private onBeforeRender: ((now: number) => boolean) | null = null;
  private getRenderInputs: (() => {
    doc: JsonCanvasDocument;
    viewport: Viewport;
    inkLayer: IInkLayer;
    visibility: GraphVisibilityState;
    animations: AnimationEngine;
    interaction: RenderInteractionState;
    showDotGrid: boolean;
    lodOverviewThreshold: number;
    lodDetailThreshold: number;
  }) | null = null;

  public stats: FrameStats = {
    lastFrameMs: 0,
    visibleNodes: 0,
    visibleEdges: 0,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", {
      desynchronized: true,
      alpha: false,
    });
    this.refreshTheme();
  }

  public bindDataSource(
    getter: () => {
      doc: JsonCanvasDocument;
      viewport: Viewport;
      inkLayer: IInkLayer;
      visibility: GraphVisibilityState;
      animations: AnimationEngine;
      interaction: RenderInteractionState;
      showDotGrid: boolean;
      lodOverviewThreshold: number;
      lodDetailThreshold: number;
    },
    onBeforeRender?: (now: number) => boolean,
  ): void {
    this.getRenderInputs = getter;
    this.onBeforeRender = onBeforeRender ?? null;
  }

  public refreshTheme(): void {
    this.palette = resolveThemePalette(this.canvas.parentElement ?? this.canvas);
    this.textCache.clear();
    this.markDirty();
  }

  public getSize(): { width: number; height: number; dpr: number } {
    return { width: this.cssWidth, height: this.cssHeight, dpr: this.dpr };
  }

  public resize(cssWidth: number, cssHeight: number): boolean {
    const w = Math.max(1, Math.floor(cssWidth));
    const h = Math.max(1, Math.floor(cssHeight));
    const dpr = Math.min(3, window.devicePixelRatio || 1);

    if (w === this.cssWidth && h === this.cssHeight && dpr === this.dpr) {
      return false;
    }

    this.cssWidth = w;
    this.cssHeight = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.markDirty();
    return true;
  }

  public markDirty(): void {
    this.dirty = true;
    if (this.rafId === null) {
      this.rafId = window.requestAnimationFrame(this.frameLoop);
    }
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.textCache.clear();
    this.getRenderInputs = null;
    this.onBeforeRender = null;
  }

  private frameLoop = (now: number): void => {
    this.rafId = null;
    const stillAnimating = this.onBeforeRender ? this.onBeforeRender(now) : false;

    if (this.dirty || stillAnimating) {
      this.dirty = false;
      this.renderNow();
    }

    if (stillAnimating || this.dirty) {
      this.rafId = window.requestAnimationFrame(this.frameLoop);
    }
  };

  public renderNow(): void {
    if (!this.ctx || !this.getRenderInputs) return;
    const startMs = performance.now();

    const {
      doc,
      viewport,
      inkLayer,
      visibility,
      animations,
      interaction,
      showDotGrid,
      lodOverviewThreshold,
      lodDetailThreshold,
    } = this.getRenderInputs();
    const ctx = this.ctx;
    const dpr = this.dpr;
    const width = this.cssWidth;
    const height = this.cssHeight;

    // 1. Reset transform & fill background
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.palette.background;
    ctx.fillRect(0, 0, width, height);

    // 2. Sparse dot grid in screen space (only when enabled & not zoomed way out)
    if (showDotGrid && viewport.scale >= 0.35) {
      this.drawDotGrid(ctx, viewport, width, height);
    }

    // 3. Apply world transform
    ctx.save();
    ctx.translate(viewport.offsetX, viewport.offsetY);
    ctx.scale(viewport.scale, viewport.scale);

    const visibleRect = viewport.getVisibleWorldRect(
      width,
      height,
      CULL_MARGIN_WORLD,
    );

    const nodeById = new Map<string, CanvasNode>();
    const groups: CanvasGroupNode[] = [];
    const cards: CanvasNode[] = [];

    for (const node of doc.nodes) {
      nodeById.set(node.id, node);
      if (visibility.hiddenNodeIds.has(node.id)) continue;
      if (node.type === "group") {
        groups.push(node as CanvasGroupNode);
      } else {
        cards.push(node);
      }
    }

    let visibleNodes = 0;
    let visibleEdges = 0;
    this.groupToggleRects.clear();
    this.groupHeaderRects.clear();

    const multiSet = new Set(interaction.selectedNodeIds ?? []);
    const isNodeSelected = (id: string) => interaction.selectedNodeId === id || multiSet.has(id);

    // Layer 2: Groups (with animated height & contextual collapse toggle)
    for (const group of groups) {
      const renderH = animations.getAnimatedGroupHeight(group.id, group.height);
      const groupRect: WorldRect = {
        x: group.x,
        y: group.y - 64,
        width: group.width,
        height: renderH + 74,
      };
      if (!rectsIntersect(visibleRect, groupRect)) continue;
      visibleNodes++;
      const showGroupToggle =
        isNodeSelected(group.id) ||
        interaction.hoveredNodeId === group.id ||
        interaction.hoveredGroupToggleId === group.id;
      this.drawGroup(
        ctx,
        group,
        renderH,
        viewport.scale,
        isNodeSelected(group.id),
        showGroupToggle,
        interaction.hoveredGroupToggleId === group.id,
      );
    }

    // Layer 3: Edges (skipping hidden mindmap edges, routing collapsed-group children to group)
    for (const edge of doc.edges) {
      if (visibility.hiddenEdgeIds.has(edge.id)) continue;

      const resolvedFromId =
        visibility.collapsedChildToGroupId.get(edge.fromNode) ?? edge.fromNode;
      const resolvedToId =
        visibility.collapsedChildToGroupId.get(edge.toNode) ?? edge.toNode;
      if (resolvedFromId === resolvedToId) continue;

      const fromNode = nodeById.get(resolvedFromId);
      const toNode = nodeById.get(resolvedToId);
      if (!fromNode || !toNode) continue;

      const edgeBounds = computeEdgeRoughBounds(fromNode, toNode);
      if (!rectsIntersect(visibleRect, edgeBounds)) continue;

      visibleEdges++;
      this.drawEdge(ctx, edge, fromNode, toNode, viewport.scale, interaction.selectedEdgeId === edge.id);
    }

    // Layer 4: Cards (3-tier Zoom LOD + smooth expand fade-in)
    const lodTier =
      viewport.scale < lodOverviewThreshold
        ? "overview"
        : viewport.scale < lodDetailThreshold
          ? "compact"
          : "detail";

    for (const card of cards) {
      if (!rectsIntersect(visibleRect, card)) continue;
      visibleNodes++;
      const alpha = animations.getNodeAlpha(card.id);
      if (alpha < 0.99) {
        ctx.save();
        ctx.globalAlpha = alpha;
      }
      this.drawCard(
        ctx,
        card,
        lodTier,
        isNodeSelected(card.id),
        interaction.hoveredNodeId === card.id,
        interaction.hoveredWikilink?.nodeId === card.id
          ? interaction.hoveredWikilink
          : null,
        viewport.scale >= LINK_INTERACTION_MIN_SCALE,
      );
      if (alpha < 0.99) {
        ctx.restore();
      }
    }

    // Layer 5: Mindmap collapsed `+N` count orbs only (V2 spec: expanded `−` moved into `⋯` menu so card edges stay clean for Lark 4-way dots)
    for (const handle of visibility.mindmapHandles) {
      if (!handle.collapsed) continue;
      const isHovered =
        interaction.hoveredMindmapHandle?.nodeId === handle.nodeId &&
        interaction.hoveredMindmapHandle?.side === handle.side;

      if (
        handle.x < visibleRect.x ||
        handle.x > visibleRect.x + visibleRect.width ||
        handle.y < visibleRect.y ||
        handle.y > visibleRect.y + visibleRect.height
      ) {
        continue;
      }
      this.drawMindmapHandle(ctx, handle, viewport.scale, isHovered);
    }

    if (interaction.alignmentGuides?.length) {
      this.drawAlignmentGuides(ctx, interaction.alignmentGuides, viewport.scale);
    }
    const selected = nodeById.get(interaction.selectedNodeId ?? "");
    if (selected && !visibility.hiddenNodeIds.has(selected.id)) {
      const unit = 1 / Math.max(0.05, viewport.scale);
      ctx.save();
      ctx.strokeStyle = this.palette.accent;
      ctx.lineWidth = 1.6 * unit;
      ctx.strokeRect(selected.x, selected.y, selected.width, selected.height);
      for (const handle of editingHandles(selected, viewport.scale)) {
        if (handle.kind === "resize") {
          // V2 Lark-style 4-corner white square handle with Ice Cyan rim
          const sz = 9 * unit;
          drawRoundedRectPath(ctx, handle.x - sz / 2, handle.y - sz / 2, sz, sz, 2 * unit);
          ctx.fillStyle = "#ECEFF4";
          ctx.fill();
          ctx.lineWidth = 1.5 * unit;
          ctx.strokeStyle = this.palette.accent;
          ctx.stroke();
        } else {
          // V2 Lark-style 4-way quick-branch/connect Ice Cyan dot
          const r = 5.5 * unit;
          ctx.beginPath();
          ctx.arc(handle.x, handle.y, r, 0, Math.PI * 2);
          ctx.fillStyle = this.palette.accent;
          ctx.fill();
        }
      }
      ctx.restore();
    }
    const preview = interaction.connectionPreview;
    if (preview) {
      const from = nodeById.get(preview.fromId);
      if (from) {
        const startPt = getNodeAnchor(from, preview.fromSide ?? "bottom");
        const unit = 1 / Math.max(0.05, viewport.scale);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(startPt.x, startPt.y);
        ctx.lineTo(preview.x, preview.y);
        ctx.strokeStyle = this.palette.accent;
        ctx.lineWidth = 2 * unit;
        ctx.setLineDash([6 * unit, 4 * unit]);
        ctx.stroke();
        const angle = Math.atan2(preview.y - startPt.y, preview.x - startPt.x);
        drawArrowhead(ctx, preview.x, preview.y, angle, 9 * unit, this.palette.accent);
        ctx.restore();
      }
    }
    if (multiSet.size >= 2) {
      const selectedNodes = doc.nodes.filter(n => multiSet.has(n.id) && !visibility.hiddenNodeIds.has(n.id));
      if (selectedNodes.length >= 2) {
        const pad = 10 / Math.max(0.2, viewport.scale);
        const minX = Math.min(...selectedNodes.map(n => n.x)) - pad;
        const minY = Math.min(...selectedNodes.map(n => n.y)) - pad;
        const maxX = Math.max(...selectedNodes.map(n => n.x + n.width)) + pad;
        const maxY = Math.max(...selectedNodes.map(n => n.y + n.height)) + pad;
        const unit = 1 / Math.max(0.05, viewport.scale);
        ctx.save();
        drawRoundedRectPath(ctx, minX, minY, maxX - minX, maxY - minY, 12 * unit);
        ctx.fillStyle = withAlpha(this.palette.accent, 0.04);
        ctx.fill();
        ctx.strokeStyle = withAlpha(this.palette.accent, 0.55);
        ctx.lineWidth = 1.2 * unit;
        ctx.setLineDash([6 * unit, 4 * unit]);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (interaction.marqueeRect) {
      const m = interaction.marqueeRect;
      const unit = 1 / Math.max(0.05, viewport.scale);
      ctx.save();
      drawRoundedRectPath(ctx, m.x, m.y, m.width, m.height, 8 * unit);
      ctx.fillStyle = withAlpha(this.palette.accent, 0.09);
      ctx.fill();
      ctx.strokeStyle = withAlpha(this.palette.accent, 0.85);
      ctx.lineWidth = 1.4 * unit;
      ctx.setLineDash([6 * unit, 4 * unit]);
      ctx.stroke();
      ctx.restore();
    }

    // Layer 6: Reserved S-Pen InkLayer
    if (inkLayer.enabled) {
      inkLayer.render(ctx, {
        offsetX: viewport.offsetX,
        offsetY: viewport.offsetY,
        scale: viewport.scale,
      });
    }

    ctx.restore();

    this.stats.lastFrameMs = performance.now() - startMs;
    this.stats.visibleNodes = visibleNodes;
    this.stats.visibleEdges = visibleEdges;
  }

  /**
   * Accurate world-space hit testing (visible toggles -> top-most card -> wikilink/file/link -> group header/body -> background).
   */
  public hitTest(
    worldX: number,
    worldY: number,
    doc: JsonCanvasDocument,
    visibility: GraphVisibilityState,
    scale: number,
    lodOverviewThreshold = OVERVIEW_THRESHOLD,
    interaction?: RenderInteractionState,
  ): HitTarget {
    // Selected endpoint handles sit on top of their cards, including the half
    // inside each card. Resolve them before card/group bodies consume the touch.
    const nodeById = new Map<string, CanvasNode>();
    for (const n of doc.nodes) nodeById.set(n.id, n);
    const epHitDist = 16 / Math.max(0.2, scale);
    if (interaction?.selectedEdgeId) {
      const selEdge = doc.edges.find(e => e.id === interaction.selectedEdgeId);
      if (selEdge && !visibility.hiddenEdgeIds.has(selEdge.id)) {
        const fromNode = nodeById.get(selEdge.fromNode);
        const toNode = nodeById.get(selEdge.toNode);
        if (fromNode && toNode) {
          const sides = resolveEdgeSides(selEdge, fromNode, toNode);
          const start = getNodeAnchor(fromNode, sides.fromSide);
          const end = getNodeAnchor(toNode, sides.toSide);
          if (Math.hypot(worldX - start.x, worldY - start.y) <= epHitDist) {
            return { type: "edge-endpoint", edge: selEdge, end: "from" };
          }
          if (Math.hypot(worldX - end.x, worldY - end.y) <= epHitDist) {
            return { type: "edge-endpoint", edge: selEdge, end: "to" };
          }
        }
      }
    }

    // 1. Check collapsed Mindmap `+N` orbs only (V2: expanded `−` moved into `⋯` menu)
    const handleHitRadius = Math.max(20, 24 / Math.max(0.25, scale));
    for (let i = visibility.mindmapHandles.length - 1; i >= 0; i--) {
      const h = visibility.mindmapHandles[i];
      if (!h.collapsed) continue;
      if (Math.hypot(worldX - h.x, worldY - h.y) <= handleHitRadius) {
        return { type: "mindmap-toggle", nodeId: h.nodeId, side: h.side };
      }
    }

    // 2. Check Group collapse toggles (collapsed stack always active;
    // expanded `⌃` button only active when that group is selected or hovered)
    const padWorld = Math.max(10, 14 / Math.max(0.25, scale));
    for (let i = doc.nodes.length - 1; i >= 0; i--) {
      const node = doc.nodes[i];
      if (node.type !== "group" || visibility.hiddenNodeIds.has(node.id)) continue;
      const group = node as CanvasGroupNode;
      const collapsed = isGroupCollapsed(group);
      const isGroupRevealed =
        collapsed ||
        interaction?.selectedNodeId === group.id ||
        interaction?.hoveredNodeId === group.id ||
        interaction?.hoveredGroupToggleId === group.id;

      if (isGroupRevealed) {
        const toggleRect =
          this.groupToggleRects.get(group.id) ??
          getGroupToggleHitRect(group, scale);
        if (
          worldX >= toggleRect.x - padWorld &&
          worldX <= toggleRect.x + toggleRect.width + padWorld &&
          worldY >= toggleRect.y - padWorld &&
          worldY <= toggleRect.y + toggleRect.height + padWorld
        ) {
          return { type: "group-toggle", groupId: group.id };
        }
      }
    }

    // 3. Check visible non-group cards top-down
    for (let i = doc.nodes.length - 1; i >= 0; i--) {
      const node = doc.nodes[i];
      if (node.type === "group" || visibility.hiddenNodeIds.has(node.id)) continue;
      if (!pointInRect(worldX, worldY, node)) continue;

      if (node.type === "file") {
        const fileNode = node as CanvasFileNode;
        if (scale >= LINK_INTERACTION_MIN_SCALE) {
          const badge = getCardOpenBadgeRect(fileNode);
          if (
            worldX >= badge.x - 6 &&
            worldX <= badge.x + badge.width + 6 &&
            worldY >= badge.y - 6 &&
            worldY <= badge.y + badge.height + 6
          ) {
            return {
              type: "file-open",
              node: fileNode,
              file: fileNode.file,
              subpath: fileNode.subpath,
            };
          }
        }
        return {
          type: "file",
          node: fileNode,
          file: fileNode.file,
          subpath: fileNode.subpath,
        };
      }

      if (node.type === "link") {
        const linkNode = node as CanvasLinkNode;
        if (scale >= LINK_INTERACTION_MIN_SCALE) {
          const badge = getCardOpenBadgeRect(linkNode);
          if (
            worldX >= badge.x - 6 &&
            worldX <= badge.x + badge.width + 6 &&
            worldY >= badge.y - 6 &&
            worldY <= badge.y + badge.height + 6
          ) {
            return {
              type: "link-open",
              node: linkNode,
              url: linkNode.url,
            };
          }
        }
        return {
          type: "link",
          node: linkNode,
          url: linkNode.url,
        };
      }

      if (node.type === "text") {
        const textNode = node as CanvasTextNode;
        // Option 4B: Text card links are only interactive at close-zoom LOD (>= 0.85)
        const canHitWikilink = scale >= LINK_INTERACTION_MIN_SCALE;
        if (canHitWikilink) {
          const layout = this.getTextLayout(textNode);
          const localX = worldX - textNode.x;
          const localY = worldY - textNode.y;
          // Generous vertical touch tolerance (+4 world px) for comfortable tablet tapping
          for (const link of layout.wikilinks) {
            if (
              localX >= link.x - 4 &&
              localX <= link.x + link.width + 4 &&
              localY >= link.y - 4 &&
              localY <= link.y + link.height + 4
            ) {
              return {
                type: "wikilink",
                node: textNode,
                target: link.target,
                display: link.display,
                box: link,
              };
            }
          }
        }
      }

      return { type: "node", node };
    }

    // 4. Check groups top-down (both header label area and body frame so tapping/hovering
    // the group header cleanly selects/reveals its `⌃` collapse button)
    const headerPadY = Math.max(8, 12 / Math.max(0.25, scale));
    for (let i = doc.nodes.length - 1; i >= 0; i--) {
      const node = doc.nodes[i];
      if (node.type !== "group" || visibility.hiddenNodeIds.has(node.id)) continue;
      const group = node as CanvasGroupNode;
      const headerRect =
        this.groupHeaderRects.get(group.id) ??
        getGroupHeaderHitRect(group, scale);
      const hitHeader =
        worldX >= headerRect.x - 8 &&
        worldX <= headerRect.x + headerRect.width + 8 &&
        worldY >= headerRect.y - headerPadY &&
        worldY <= headerRect.y + headerRect.height + headerPadY;
      if (pointInRect(worldX, worldY, group) || hitHeader) {
        return { type: "group", node: group };
      }
    }

    // 5. Check unoccluded Bezier curve proximity.
    const curveHitDist = 14 / Math.max(0.2, scale);

    for (let i = doc.edges.length - 1; i >= 0; i--) {
      const edge = doc.edges[i];
      if (visibility.hiddenEdgeIds.has(edge.id)) continue;
      const fromNode = nodeById.get(edge.fromNode);
      const toNode = nodeById.get(edge.toNode);
      if (!fromNode || !toNode) continue;
      const sides = resolveEdgeSides(edge, fromNode, toNode);
      const start = getNodeAnchor(fromNode, sides.fromSide);
      const end = getNodeAnchor(toNode, sides.toSide);
      const handleLen = Math.min(180, Math.max(40, Math.hypot(end.x - start.x, end.y - start.y) * 0.38));
      const c1 = offsetBySide(start, sides.fromSide, handleLen);
      const c2 = offsetBySide(end, sides.toSide, handleLen);
      for (let step = 0; step <= 16; step++) {
        const pt = evalCubicBezier(start, c1, c2, end, step / 16);
        if (Math.hypot(worldX - pt.x, worldY - pt.y) <= curveHitDist) {
          return { type: "edge", edge, mid: evalCubicBezier(start, c1, c2, end, 0.5) };
        }
      }
    }

    return { type: "background" };
  }

  private drawAlignmentGuides(ctx: CanvasRenderingContext2D, guides: readonly AlignmentGuide[], scale: number): void {
    const unit = 1 / Math.max(0.05, scale);
    ctx.save();
    ctx.strokeStyle = this.palette.accent;
    ctx.lineWidth = unit;
    for (const guide of guides) {
      if (guide.kind && guide.match) {
        ctx.setLineDash([]);
        const horizontal = guide.kind === "equal-width";
        const label = String(Number((guide.to - guide.from).toFixed(1)));
        for (const bracket of [guide, guide.match]) {
          const position = bracket.position + 30 * unit;
          ctx.beginPath();
          if (horizontal) {
            ctx.moveTo(bracket.from, position);ctx.lineTo(bracket.to, position);
            ctx.moveTo(bracket.from, position - 4 * unit);ctx.lineTo(bracket.from, position + 4 * unit);
            ctx.moveTo(bracket.to, position - 4 * unit);ctx.lineTo(bracket.to, position + 4 * unit);
          } else {
            ctx.moveTo(position, bracket.from);ctx.lineTo(position, bracket.to);
            ctx.moveTo(position - 4 * unit, bracket.from);ctx.lineTo(position + 4 * unit, bracket.from);
            ctx.moveTo(position - 4 * unit, bracket.to);ctx.lineTo(position + 4 * unit, bracket.to);
          }
          ctx.stroke();
          ctx.font = `600 ${11 * unit}px ${this.palette.fontSans}`;
          const labelWidth = ctx.measureText(label).width + 10 * unit;
          const midpoint = (bracket.from + bracket.to) / 2;
          const labelX = horizontal ? midpoint - labelWidth / 2 : position + 7 * unit;
          const labelY = horizontal ? position + 7 * unit : midpoint - 10 * unit;
          drawRoundedRectPath(ctx, labelX, labelY, labelWidth, 20 * unit, 6 * unit);
          ctx.fillStyle = this.palette.cardBg;ctx.fill();
          ctx.fillStyle = this.palette.accent;
          ctx.textBaseline = "middle";
          ctx.fillText(label, labelX + 5 * unit, labelY + 10 * unit);
        }
      } else {
        ctx.setLineDash([4 * unit, 4 * unit]);
        ctx.beginPath();
        if (guide.axis === "x") { ctx.moveTo(guide.position, guide.from);ctx.lineTo(guide.position, guide.to); }
        else { ctx.moveTo(guide.from, guide.position);ctx.lineTo(guide.to, guide.position); }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private measureText = (text: string, font: string): number => {
    if (!this.ctx) return text.length * 8;
    if (this.ctx.font !== font) {
      this.ctx.font = font;
    }
    return this.ctx.measureText(text).width;
  };

  private getTextLayout(node: CanvasTextNode) {
    return this.textCache.getOrCompute(
      node.id,
      node.text ?? "",
      node.width,
      this.palette.fontSans,
      this.palette.fontMono,
      this.measureText,
    );
  }

  private drawDotGrid(
    ctx: CanvasRenderingContext2D,
    viewport: Viewport,
    width: number,
    height: number,
  ): void {
    const baseStep = viewport.scale < 0.65 ? 48 : 24;
    const screenStep = baseStep * viewport.scale;
    if (screenStep < 14) return;

    const startX = ((viewport.offsetX % screenStep) + screenStep) % screenStep;
    const startY = ((viewport.offsetY % screenStep) + screenStep) % screenStep;
    const dotSize = Math.max(1, Math.min(2, viewport.scale * 1.4));

    ctx.fillStyle = this.palette.dotColor;
    for (let x = startX; x < width; x += screenStep) {
      for (let y = startY; y < height; y += screenStep) {
        ctx.fillRect(x, y, dotSize, dotSize);
      }
    }
  }

  private drawGroup(
    ctx: CanvasRenderingContext2D,
    group: CanvasGroupNode,
    renderHeight: number,
    scale: number,
    isSelected: boolean,
    showCollapseToggle: boolean,
    isToggleHovered: boolean,
  ): void {
    const collapsed = isGroupCollapsed(group);
    const accent = resolveCanvasColor(group.color, this.palette) ?? this.palette.accent;
    const radius = 16;

    // 1. V1 iOS Notification Stack: delicate 1-layer stacked card behind collapsed group
    if (collapsed) {
      const inset = Math.min(16, group.width * 0.04);
      const stackY = group.y + 9;
      drawRoundedRectPath(
        ctx,
        group.x + inset,
        stackY,
        Math.max(40, group.width - inset * 2),
        renderHeight,
        14,
      );
      ctx.fillStyle = "rgba(34, 40, 52, 0.84)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = withAlpha(accent, 0.3);
      ctx.stroke();
    }

    // 2. Main Group Surface (V1 Nord Frost vertical gradient when collapsed, calm tint when expanded)
    drawRoundedRectPath(ctx, group.x, group.y, group.width, renderHeight, radius);
    if (collapsed) {
      const bgGrad = ctx.createLinearGradient(
        group.x,
        group.y,
        group.x,
        group.y + renderHeight,
      );
      bgGrad.addColorStop(0, "#384354");
      bgGrad.addColorStop(1, "#2E3542");
      ctx.fillStyle = bgGrad;
    } else {
      ctx.fillStyle = withAlpha(accent, 0.06);
    }
    ctx.fill();

    // Subtle V1 top ice specular highlight line (clipped to rounded frame)
    ctx.save();
    drawRoundedRectPath(ctx, group.x, group.y, group.width, renderHeight, radius);
    ctx.clip();
    const spec = ctx.createLinearGradient(
      group.x,
      group.y,
      group.x + group.width,
      group.y,
    );
    spec.addColorStop(0, withAlpha(accent, 0.04));
    spec.addColorStop(0.5, withAlpha(accent, collapsed ? 0.55 : 0.3));
    spec.addColorStop(1, withAlpha(accent, 0.04));
    ctx.fillStyle = spec;
    ctx.fillRect(group.x, group.y, group.width, 1.6);
    ctx.restore();

    // Crisp hairline border
    drawRoundedRectPath(ctx, group.x, group.y, group.width, renderHeight, radius);
    ctx.lineWidth = isSelected ? 2 / Math.max(0.5, scale) : 1.2;
    ctx.strokeStyle = isSelected
      ? accent
      : withAlpha(accent, collapsed ? 0.42 : 0.35);
    ctx.stroke();

    if (collapsed) {
      // 3. Collapsed V1 Notification Stack Banner Content
      const childCount = getCollapsedGroupChildCount(group);
      const midY = group.y + renderHeight / 2;
      const dotX = group.x + 22;

      // Calm accent dot
      ctx.beginPath();
      ctx.arc(dotX, midY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();

      // Right circular V1 Nord Frost expand chevron button (`›`)
      const btnR = 16;
      const btnCx = group.x + group.width - 26;
      drawFrostIconButton(
        ctx,
        btnCx,
        midY,
        btnR,
        "chevronRight",
        accent,
        this.palette.textHeading,
        isToggleHovered,
      );

      // Clean muted item count left of expand button
      const countText = String(childCount);
      ctx.font = `500 14px ${this.palette.fontSans}`;
      const countW = ctx.measureText(countText).width;
      const countX = btnCx - btnR - 14 - countW;
      ctx.fillStyle = this.palette.textMuted;
      ctx.fillText(countText, countX, midY + 5);

      // Group title
      const labelText = group.label || "Group";
      ctx.font = `600 16px ${this.palette.fontSans}`;
      ctx.fillStyle = this.palette.textHeading;
      const maxLabelW = Math.max(40, countX - (dotX + 26));
      ctx.fillText(
        truncateText(ctx, labelText, maxLabelW),
        dotX + 16,
        midY + 5.5,
      );
      // Tapping anywhere on the collapsed iOS Notification Stack expands it
      this.groupToggleRects.set(group.id, {
        x: group.x,
        y: group.y,
        width: group.width,
        height: renderHeight,
      });
      return;
    }

    // 4. Expanded Group Header: Pure frameless Apple label (dot + text),
    // and pure-icon V1 Nord Frost `⌃` button placed IMMEDIATELY beside the title
    // (never 2700px away on wide groups!) ONLY when selected/hovered.
    const label = group.label ?? "";
    const fontSize = scale < OVERVIEW_THRESHOLD ? 20 : 15.5;
    const headerH = fontSize + 14;
    const headerY = group.y - headerH - 8;
    const headerMidY = headerY + headerH / 2;

    const invScale = Math.min(2.2, Math.max(0.95, 1 / Math.max(0.4, scale)));
    const btnR = 14.5 * invScale;
    let renderedLabelWidth = 0;

    if (label) {
      ctx.beginPath();
      ctx.arc(group.x + 8, headerMidY, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();

      ctx.font = `600 ${fontSize}px ${this.palette.fontSans}`;
      ctx.fillStyle = this.palette.textHeading;
      const reserveRight = showCollapseToggle ? btnR * 2 + 24 : 8;
      const maxLabelW = Math.max(40, group.width - 24 - reserveRight);
      const shownLabel = truncateText(ctx, label, maxLabelW);
      renderedLabelWidth = ctx.measureText(shownLabel).width;
      ctx.fillText(
        shownLabel,
        group.x + 20,
        headerMidY + fontSize * 0.36,
      );
    }

    // Record exact header hit rect covering dot + title (+ room for toggle)
    this.groupHeaderRects.set(group.id, {
      x: group.x,
      y: headerY,
      width: Math.min(
        group.width,
        Math.max(140, 20 + renderedLabelWidth + btnR * 2 + 28),
      ),
      height: headerH,
    });

    if (showCollapseToggle) {
      const btnCx = Math.min(
        group.x + group.width - btnR - 4,
        group.x + 20 + renderedLabelWidth + 14 + btnR,
      );
      drawFrostIconButton(
        ctx,
        btnCx,
        headerMidY,
        btnR,
        "chevronUp",
        accent,
        this.palette.textHeading,
        isToggleHovered,
      );
      this.groupToggleRects.set(group.id, {
        x: btnCx - btnR,
        y: headerMidY - btnR,
        width: btnR * 2,
        height: btnR * 2,
      });
    }
  }

  private drawMindmapHandle(
    ctx: CanvasRenderingContext2D,
    handle: MindmapHandle,
    scale: number,
    isHovered: boolean,
  ): void {
    const invScale = Math.min(2.5, Math.max(0.95, 1 / Math.max(0.38, scale)));
    const r = 15 * invScale;
    const accent = this.palette.accent;

    if (handle.collapsed) {
      // V1 Nord Frost circular count badge (deep frost fill + ice-cyan rim + clean number)
      ctx.beginPath();
      ctx.arc(handle.x, handle.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? withAlpha(accent, 0.3) : "#2E3847";
      ctx.fill();
      ctx.lineWidth = 1.6 * invScale;
      ctx.strokeStyle = withAlpha(accent, isHovered ? 1 : 0.85);
      ctx.stroke();

      const text = String(handle.subtreeCount);
      const fontSize = Math.round(13.5 * invScale);
      ctx.font = `600 ${fontSize}px ${this.palette.fontSans}`;
      const textW = ctx.measureText(text).width;
      ctx.fillStyle = isHovered ? this.palette.textHeading : accent;
      ctx.fillText(
        text,
        handle.x - textW / 2,
        handle.y + fontSize * 0.36,
      );
      return;
    }

    // Expanded contextual collapse button: V1 Nord Frost non-white circle with pure `−` icon
    drawFrostIconButton(
      ctx,
      handle.x,
      handle.y,
      r,
      "minus",
      accent,
      this.palette.textHeading,
      isHovered,
    );
  }

  private drawEdge(
    ctx: CanvasRenderingContext2D,
    edge: CanvasEdge,
    fromNode: CanvasNode,
    toNode: CanvasNode,
    scale: number,
    isSelected = false,
  ): void {
    const sides = resolveEdgeSides(edge, fromNode, toNode);
    const start = getNodeAnchor(fromNode, sides.fromSide);
    const end = getNodeAnchor(toNode, sides.toSide);

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    const handleLen = Math.min(180, Math.max(40, dist * 0.38));

    const c1 = offsetBySide(start, sides.fromSide, handleLen);
    const c2 = offsetBySide(end, sides.toSide, handleLen);

    const edgeColor = isSelected
      ? this.palette.accent
      : resolveCanvasColor(edge.color, this.palette) ?? this.palette.edgeDefault;

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
    ctx.strokeStyle = withAlpha(edgeColor, isSelected ? 1 : 0.82);
    ctx.lineWidth = isSelected
      ? Math.max(2.6, 3 / Math.max(0.5, Math.min(1.4, scale)))
      : Math.max(1.75, 2.2 / Math.max(0.65, Math.min(1.4, scale)));
    ctx.stroke();

    // Arrowheads (JSON Canvas default: toEnd = "arrow", fromEnd = "none")
    const arrowSize = isSelected ? 10 : 9;
    if (edge.toEnd !== "none") {
      const tangentX = end.x - c2.x;
      const tangentY = end.y - c2.y;
      const angle =
        Math.hypot(tangentX, tangentY) > 0.01
          ? Math.atan2(tangentY, tangentX)
          : Math.atan2(dy, dx);
      drawArrowhead(ctx, end.x, end.y, angle, arrowSize, edgeColor);
    }

    if (edge.fromEnd === "arrow") {
      const tangentX = start.x - c1.x;
      const tangentY = start.y - c1.y;
      const angle =
        Math.hypot(tangentX, tangentY) > 0.01
          ? Math.atan2(tangentY, tangentX)
          : Math.atan2(-dy, -dx);
      drawArrowhead(ctx, start.x, start.y, angle, arrowSize, edgeColor);
    }

    if (isSelected) {
      const unit = 1 / Math.max(0.1, scale);
      for (const ep of [start, end]) {
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, 5.5 * unit, 0, Math.PI * 2);
        ctx.fillStyle = "#ECEFF4";
        ctx.fill();
        ctx.lineWidth = 1.8 * unit;
        ctx.strokeStyle = this.palette.accent;
        ctx.stroke();
      }
    }

    // Edge label pill at Bezier midpoint t = 0.5 (unified Apple Frost pill)
    if (edge.label && scale >= 0.35) {
      const mid = evalCubicBezier(start, c1, c2, end, 0.5);
      ctx.font = `500 12.5px ${this.palette.fontSans}`;
      const labelW = ctx.measureText(edge.label).width;
      const padX = 10;
      const pillW = labelW + padX * 2;
      const pillH = 24;

      drawRoundedRectPath(
        ctx,
        mid.x - pillW / 2,
        mid.y - pillH / 2,
        pillW,
        pillH,
        pillH / 2,
      );
      ctx.fillStyle = "#2B313D";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = withAlpha(edgeColor, 0.45);
      ctx.stroke();

      ctx.fillStyle = this.palette.textNormal;
      ctx.fillText(edge.label, mid.x - labelW / 2, mid.y + 4.5);
    }
  }

  private drawCard(
    ctx: CanvasRenderingContext2D,
    node: CanvasNode,
    lodTier: "overview" | "compact" | "detail",
    isSelected: boolean,
    isHovered: boolean,
    hoveredWikilink: { x: number; y: number; width: number; height: number } | null,
    linksInteractive: boolean,
  ): void {
    const accent = resolveCanvasColor(node.color, this.palette);
    const shape = getNodeShape(node);
    const radius = 14;

    // 1. Unified Apple × Nord Frost elevated card surface across ALL shapes & LOD tiers
    drawNodeShapePath(ctx, node, shape, radius);
    const surfaceGrad = ctx.createLinearGradient(
      node.x,
      node.y,
      node.x,
      node.y + node.height,
    );
    surfaceGrad.addColorStop(0, "#373E4D");
    surfaceGrad.addColorStop(1, "#2F3542");
    ctx.fillStyle = surfaceGrad;
    ctx.fill();

    // 2. Clipped interior sheen: subtle semantic tint (7–10%) + unified 1px top specular highlight
    ctx.save();
    drawNodeShapePath(ctx, node, shape, radius);
    ctx.clip();

    if (accent) {
      ctx.fillStyle = withAlpha(accent, lodTier === "overview" ? 0.11 : 0.075);
      ctx.fillRect(node.x, node.y, node.width, node.height);
    }

    const spec = ctx.createLinearGradient(
      node.x,
      node.y,
      node.x + node.width,
      node.y,
    );
    const specColor = accent ?? "#ECEFF4";
    spec.addColorStop(0, withAlpha(specColor, 0.03));
    spec.addColorStop(0.5, withAlpha(specColor, accent ? 0.42 : 0.14));
    spec.addColorStop(1, withAlpha(specColor, 0.03));
    ctx.fillStyle = spec;
    ctx.fillRect(node.x, node.y, node.width, 1.4);
    ctx.restore();

    // 3. Unified hairline border (accented on select/hover, calm whisper hairline at rest)
    drawNodeShapePath(ctx, node, shape, radius);
    ctx.lineWidth = isSelected ? 2 : isHovered ? 1.5 : 1.1;
    ctx.strokeStyle = isSelected
      ? accent ?? this.palette.accent
      : accent
        ? withAlpha(accent, isHovered ? 0.85 : 0.44)
        : isHovered
          ? withAlpha(this.palette.accent, 0.65)
          : "rgba(212, 218, 229, 0.14)";
    ctx.stroke();

    // Database top cylinder ellipse cap accent
    if (shape === "database") {
      const capRy = Math.min(18, node.height * 0.16);
      ctx.beginPath();
      ctx.ellipse(node.x + node.width / 2, node.y + capRy, node.width / 2, capRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(236, 239, 244, 0.04)";
      ctx.fill();
      ctx.stroke();
    }

    // 4. Clip card content
    ctx.save();
    drawNodeShapePath(ctx, node, shape, radius);
    ctx.clip();

    if (node.type === "text") {
      this.drawTextCardContent(
        ctx,
        node as CanvasTextNode,
        shape !== "default" ? "overview" : lodTier,
        accent,
        hoveredWikilink,
        linksInteractive,
      );
    } else if (node.type === "file") {
      this.drawFileCardContent(ctx, node as CanvasFileNode, lodTier, linksInteractive);
    } else if (node.type === "link") {
      this.drawLinkCardContent(ctx, node as CanvasLinkNode, lodTier, linksInteractive);
    }

    ctx.restore();
  }

  private drawTextCardContent(
    ctx: CanvasRenderingContext2D,
    node: CanvasTextNode,
    lodTier: "overview" | "compact" | "detail",
    accent: string | null,
    hoveredWikilink: { x: number; y: number; width: number; height: number } | null,
    linksInteractive: boolean,
  ): void {
    const layout = this.getTextLayout(node);

    if (lodTier === "overview") {
      const title = layout.title || "Note";
      const fontSize = Math.min(24, Math.max(15, Math.floor(node.height * 0.2)));
      ctx.font = `600 ${fontSize}px ${this.palette.fontSans}`;
      ctx.fillStyle = this.palette.textHeading;
      const showDot = accent && !/^[🟢🔵🟣🟡⚪🎯🔴🟠🟤⚫]/u.test(title.trimStart());
      const dotReserve = showDot ? 16 : 0;
      const truncated = truncateText(ctx, title, node.width - 32 - dotReserve);
      const tw = ctx.measureText(truncated).width;
      const groupW = tw + dotReserve;
      const startX = node.x + Math.max(16, (node.width - groupW) / 2);
      const midY = node.y + node.height / 2;

      if (showDot) {
        ctx.beginPath();
        ctx.arc(startX + 4, midY, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
      }
      ctx.fillStyle = this.palette.textHeading;
      ctx.fillText(truncated, startX + dotReserve, midY + fontSize * 0.35);
      return;
    }

    if (lodTier === "compact") {
      const title = layout.title || "Note";
      ctx.font = `600 15.5px ${this.palette.fontSans}`;
      ctx.fillStyle = this.palette.textHeading;
      ctx.fillText(
        truncateText(ctx, title, node.width - 32),
        node.x + 16,
        node.y + 32,
      );

      if (layout.summary) {
        ctx.font = `400 13px ${this.palette.fontSans}`;
        ctx.fillStyle = this.palette.textMuted;
        ctx.fillText(
          truncateText(ctx, layout.summary, node.width - 32),
          node.x + 16,
          node.y + 56,
        );
      }

      if (layout.wikilinks.length > 0) {
        const badgeText = `↗ ${layout.wikilinks[0].display}`;
        ctx.font = `500 12.5px ${this.palette.fontSans}`;
        ctx.fillStyle = this.palette.linkColor;
        ctx.fillText(
          truncateText(ctx, badgeText, node.width - 32),
          node.x + 16,
          node.y + Math.min(node.height - 16, 82),
        );
      }
      return;
    }

    // Detail LOD: draw cached wrapped lines
    const maxY = node.y + node.height - 8;
    for (const line of layout.lines) {
      const lineTop = node.y + line.y;
      if (lineTop > maxY) break;
      const baselineY = lineTop + line.baselineOffset;

      if (line.isBullet) {
        ctx.fillStyle = this.palette.textMuted;
        ctx.beginPath();
        ctx.arc(node.x + 21, lineTop + line.height * 0.52, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const run of line.runs) {
        const rx = node.x + run.x;

        if (run.kind === "code") {
          drawRoundedRectPath(
            ctx,
            rx,
            lineTop + 2,
            run.width,
            line.height - 4,
            4,
          );
          ctx.fillStyle = this.palette.codeBg;
          ctx.fill();
          ctx.font = run.font;
          ctx.fillStyle = this.palette.codeText;
          ctx.fillText(run.text, rx + 4, baselineY);
        } else if (run.kind === "wikilink") {
          const isLinkHovered =
            linksInteractive &&
            hoveredWikilink !== null &&
            Math.abs(hoveredWikilink.x - (run.x - 2)) < 4 &&
            Math.abs(hoveredWikilink.y - line.y) < 4;

          if (linksInteractive) {
            drawRoundedRectPath(
              ctx,
              rx - 3,
              lineTop + 1.5,
              run.width + 6,
              line.height - 3,
              5,
            );
            ctx.fillStyle = withAlpha(
              this.palette.linkColor,
              isLinkHovered ? 0.24 : 0.12,
            );
            ctx.fill();
          }

          ctx.font = run.font;
          ctx.fillStyle = this.palette.linkColor;
          ctx.fillText(run.text, rx, baselineY);

          if (linksInteractive) {
            ctx.beginPath();
            ctx.moveTo(rx, baselineY + 2.5);
            ctx.lineTo(rx + run.width, baselineY + 2.5);
            ctx.strokeStyle = withAlpha(this.palette.linkColor, isLinkHovered ? 0.9 : 0.55);
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else {
          ctx.font = run.font;
          ctx.fillStyle = line.isHeading
            ? this.palette.textHeading
            : this.palette.textNormal;
          ctx.fillText(run.text, rx, baselineY);
        }
      }
    }
  }

  private drawFileCardContent(
    ctx: CanvasRenderingContext2D,
    node: CanvasFileNode,
    lodTier: "overview" | "compact" | "detail",
    linksInteractive: boolean,
  ): void {
    const fileName = node.file.split("/").pop() ?? node.file;
    const baseName = fileName.replace(/\.md$/i, "");

    if (lodTier === "overview") {
      ctx.font = `600 18px ${this.palette.fontSans}`;
      ctx.fillStyle = this.palette.linkColor;
      const truncated = truncateText(ctx, baseName, node.width - 28);
      const tw = ctx.measureText(truncated).width;
      ctx.fillText(
        truncated,
        node.x + Math.max(14, (node.width - tw) / 2),
        node.y + node.height / 2 + 6,
      );
      return;
    }

    const rightReserve = linksInteractive ? 54 : 32;
    ctx.font = `600 15px ${this.palette.fontSans}`;
    ctx.fillStyle = this.palette.linkColor;
    ctx.fillText(
      truncateText(ctx, `📄 ${baseName}`, node.width - rightReserve),
      node.x + 16,
      node.y + 34,
    );

    ctx.font = `400 12.5px ${this.palette.fontSans}`;
    ctx.fillStyle = this.palette.textMuted;
    ctx.fillText(
      truncateText(ctx, node.file, node.width - 32),
      node.x + 16,
      node.y + 58,
    );

    if (linksInteractive) {
      this.drawCardOpenBadge(ctx, node);
    }
  }

  private drawLinkCardContent(
    ctx: CanvasRenderingContext2D,
    node: CanvasLinkNode,
    lodTier: "overview" | "compact" | "detail",
    linksInteractive: boolean,
  ): void {
    const rightReserve = linksInteractive && lodTier !== "overview" ? 54 : 32;
    ctx.font = `600 ${lodTier === "overview" ? 16 : 14}px ${this.palette.fontSans}`;
    ctx.fillStyle = this.palette.linkColor;
    ctx.fillText(
      truncateText(ctx, `🔗 ${node.url}`, node.width - rightReserve),
      node.x + 16,
      node.y + (lodTier === "overview" ? node.height / 2 + 5 : 34),
    );

    if (linksInteractive && lodTier !== "overview") {
      this.drawCardOpenBadge(ctx, node);
    }
  }

  private drawCardOpenBadge(ctx: CanvasRenderingContext2D, node: CanvasNode): void {
    const badge = getCardOpenBadgeRect(node);
    drawRoundedRectPath(ctx, badge.x, badge.y, badge.width, badge.height, 8);
    ctx.fillStyle = withAlpha(this.palette.accent, 0.16);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = withAlpha(this.palette.accent, 0.55);
    ctx.stroke();

    ctx.font = `600 13px ${this.palette.fontSans}`;
    ctx.fillStyle = this.palette.linkColor;
    ctx.fillText("↗", badge.x + 10, badge.y + 18);
  }
}

function getCardOpenBadgeRect(node: CanvasNode): WorldRect {
  const width = 30;
  const height = 26;
  return {
    x: node.x + Math.max(10, node.width - width - 10),
    y: node.y + 10,
    width,
    height,
  };
}

function pointInRect(x: number, y: number, rect: WorldRect): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function getGroupToggleHitRect(group: CanvasGroupNode, scale: number): WorldRect {
  if (isGroupCollapsed(group)) {
    // Tapping anywhere on the collapsed iOS Notification Stack expands it
    return {
      x: group.x,
      y: group.y,
      width: group.width,
      height: group.height,
    };
  }
  const fontSize = scale < OVERVIEW_THRESHOLD ? 20 : 15.5;
  const headerH = fontSize + 14;
  const headerY = group.y - headerH - 8;
  const headerMidY = headerY + headerH / 2;
  const invScale = Math.min(2.2, Math.max(0.95, 1 / Math.max(0.4, scale)));
  const btnR = 14.5 * invScale;
  const btnCx = group.x + group.width - btnR - 4;

  return {
    x: btnCx - btnR,
    y: headerMidY - btnR,
    width: btnR * 2,
    height: btnR * 2,
  };
}

function getGroupHeaderHitRect(group: CanvasGroupNode, scale: number): WorldRect {
  const fontSize = scale < OVERVIEW_THRESHOLD ? 20 : 15.5;
  const headerH = fontSize + 14;
  return {
    x: group.x,
    y: group.y - headerH - 10,
    width: group.width,
    height: headerH + 8,
  };
}

/**
 * V1 Nord Frost circular pure-icon button (deep frost fill + ice-cyan rim + SF vector glyph).
 */
function drawFrostIconButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  icon: "chevronUp" | "chevronRight" | "minus",
  accent: string,
  textColor: string,
  isHovered: boolean,
): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = isHovered ? withAlpha(accent, 0.28) : "#2E3847";
  ctx.fill();
  ctx.lineWidth = Math.max(1.4, r * 0.1);
  ctx.strokeStyle = withAlpha(accent, isHovered ? 1 : 0.78);
  ctx.stroke();

  const glyphColor = isHovered ? textColor : accent;
  const lw = Math.max(1.9, r * 0.14);
  ctx.strokeStyle = glyphColor;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (icon === "chevronUp") {
    const s = r * 0.42;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.72, cy + s * 0.3);
    ctx.lineTo(cx, cy - s * 0.38);
    ctx.lineTo(cx + s * 0.72, cy + s * 0.3);
    ctx.stroke();
  } else if (icon === "chevronRight") {
    const s = r * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.32, cy - s * 0.72);
    ctx.lineTo(cx + s * 0.44, cy);
    ctx.lineTo(cx - s * 0.32, cy + s * 0.72);
    ctx.stroke();
  } else {
    const half = r * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.lineTo(cx + half, cy);
    ctx.stroke();
  }

  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function resolveEdgeSides(
  edge: CanvasEdge,
  fromNode: CanvasNode,
  toNode: CanvasNode,
): { fromSide: EdgeSide; toSide: EdgeSide } {
  if (edge.fromSide && edge.toSide) {
    return { fromSide: edge.fromSide, toSide: edge.toSide };
  }
  const fx = fromNode.x + fromNode.width / 2;
  const fy = fromNode.y + fromNode.height / 2;
  const tx = toNode.x + toNode.width / 2;
  const ty = toNode.y + toNode.height / 2;
  const dx = tx - fx;
  const dy = ty - fy;

  const autoFrom: EdgeSide =
    Math.abs(dx) >= Math.abs(dy)
      ? dx >= 0
        ? "right"
        : "left"
      : dy >= 0
        ? "bottom"
        : "top";
  const autoTo: EdgeSide =
    Math.abs(dx) >= Math.abs(dy)
      ? dx >= 0
        ? "left"
        : "right"
      : dy >= 0
        ? "top"
        : "bottom";

  return {
    fromSide: edge.fromSide ?? autoFrom,
    toSide: edge.toSide ?? autoTo,
  };
}

function getNodeAnchor(node: CanvasNode, side: EdgeSide): WorldPoint {
  switch (side) {
    case "top":
      return { x: node.x + node.width / 2, y: node.y };
    case "right":
      return { x: node.x + node.width, y: node.y + node.height / 2 };
    case "bottom":
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case "left":
      return { x: node.x, y: node.y + node.height / 2 };
  }
}

function offsetBySide(
  pt: WorldPoint,
  side: EdgeSide,
  distance: number,
): WorldPoint {
  switch (side) {
    case "top":
      return { x: pt.x, y: pt.y - distance };
    case "right":
      return { x: pt.x + distance, y: pt.y };
    case "bottom":
      return { x: pt.x, y: pt.y + distance };
    case "left":
      return { x: pt.x - distance, y: pt.y };
  }
}

function evalCubicBezier(
  p0: WorldPoint,
  p1: WorldPoint,
  p2: WorldPoint,
  p3: WorldPoint,
  t: number,
): WorldPoint {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x:
      mt2 * mt * p0.x +
      3 * mt2 * t * p1.x +
      3 * mt * t2 * p2.x +
      t2 * t * p3.x,
    y:
      mt2 * mt * p0.y +
      3 * mt2 * t * p1.y +
      3 * mt * t2 * p2.y +
      t2 * t * p3.y,
  };
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  angle: number,
  size: number,
  color: string,
): void {
  const spread = Math.PI / 6.5;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(
    tipX - size * Math.cos(angle - spread),
    tipY - size * Math.sin(angle - spread),
  );
  ctx.lineTo(
    tipX - size * Math.cos(angle + spread),
    tipY - size * Math.sin(angle + spread),
  );
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function computeEdgeRoughBounds(a: CanvasNode, b: CanvasNode): WorldRect {
  const pad = 120;
  const minX = Math.min(a.x, b.x) - pad;
  const minY = Math.min(a.y, b.y) - pad;
  const maxX = Math.max(a.x + a.width, b.x + b.width) + pad;
  const maxY = Math.max(a.y + a.height, b.y + b.height) + pad;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function getEdgeMidpoint(edge: CanvasEdge, doc: JsonCanvasDocument): WorldPoint | null {
  const fromNode = doc.nodes.find((n) => n.id === edge.fromNode);
  const toNode = doc.nodes.find((n) => n.id === edge.toNode);
  if (!fromNode || !toNode) return null;
  const sides = resolveEdgeSides(edge, fromNode, toNode);
  const start = getNodeAnchor(fromNode, sides.fromSide);
  const end = getNodeAnchor(toNode, sides.toSide);
  const handleLen = Math.min(180, Math.max(40, Math.hypot(end.x - start.x, end.y - start.y) * 0.38));
  const c1 = offsetBySide(start, sides.fromSide, handleLen);
  const c2 = offsetBySide(end, sides.toSide, handleLen);
  return evalCubicBezier(start, c1, c2, end, 0.5);
}

function drawNodeShapePath(
  ctx: CanvasRenderingContext2D,
  node: CanvasNode,
  shape: CardShapeType,
  defaultRadius: number,
): void {
  const { x, y, width: w, height: h } = node;
  if (shape === "pill") {
    drawRoundedRectPath(ctx, x, y, w, h, Math.min(w, h) / 2);
    return;
  }
  if (shape === "diamond") {
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    return;
  }
  if (shape === "parallelogram") {
    const skew = Math.min(28, w * 0.14);
    ctx.beginPath();
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - skew, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  if (shape === "database") {
    const capRy = Math.min(18, h * 0.16);
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + capRy, w / 2, capRy, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(x + w, y + h - capRy);
    ctx.ellipse(x + w / 2, y + h - capRy, w / 2, capRy, 0, 0, Math.PI);
    ctx.closePath();
    return;
  }
  if (shape === "circle") {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  drawRoundedRectPath(ctx, x, y, w, h, defaultRadius);
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 8) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(text.slice(0, end) + "…").width > maxWidth) {
    end--;
  }
  return text.slice(0, end) + "…";
}
