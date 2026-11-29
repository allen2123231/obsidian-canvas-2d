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
import type { IInkLayer } from "./InkLayer";
import { TextLayoutCache, type WikilinkHitBox } from "./TextLayoutCache";
import {
  DEFAULT_NORD_PALETTE,
  resolveCanvasColor,
  resolveThemePalette,
  withAlpha,
  type ThemePalette,
} from "./ThemePalette";

export type HitTarget =
  | {
      type: "wikilink";
      node: CanvasTextNode;
      target: string;
      display: string;
      box: WikilinkHitBox;
    }
  | { type: "file"; node: CanvasFileNode; file: string; subpath?: string }
  | { type: "link"; node: CanvasLinkNode; url: string }
  | { type: "node"; node: CanvasNode }
  | { type: "group"; node: CanvasGroupNode }
  | { type: "background" };

export interface RenderInteractionState {
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  hoveredWikilink: { nodeId: string; target: string; x: number; y: number; width: number; height: number } | null;
}

export interface FrameStats {
  lastFrameMs: number;
  visibleNodes: number;
  visibleEdges: number;
}

const OVERVIEW_THRESHOLD = 0.45;
const COMPACT_THRESHOLD = 0.8;
const CULL_MARGIN_WORLD = 140;

export class Canvas2DRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private palette: ThemePalette = DEFAULT_NORD_PALETTE;
  private textCache = new TextLayoutCache(512);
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
      if (node.type === "group") {
        groups.push(node as CanvasGroupNode);
      } else {
        cards.push(node);
      }
    }

    let visibleNodes = 0;
    let visibleEdges = 0;

    // Layer 2: Groups
    for (const group of groups) {
      if (!rectsIntersect(visibleRect, group)) continue;
      visibleNodes++;
      this.drawGroup(
        ctx,
        group,
        viewport.scale,
        interaction.selectedNodeId === group.id,
      );
    }

    // Layer 3: Edges
    for (const edge of doc.edges) {
      const fromNode = nodeById.get(edge.fromNode);
      const toNode = nodeById.get(edge.toNode);
      if (!fromNode || !toNode) continue;

      const edgeBounds = computeEdgeRoughBounds(fromNode, toNode);
      if (!rectsIntersect(visibleRect, edgeBounds)) continue;

      visibleEdges++;
      this.drawEdge(ctx, edge, fromNode, toNode, viewport.scale);
    }

    // Layer 4: Cards (3-tier Zoom LOD)
    const lodTier =
      viewport.scale < lodOverviewThreshold
        ? "overview"
        : viewport.scale < lodDetailThreshold
          ? "compact"
          : "detail";

    for (const card of cards) {
      if (!rectsIntersect(visibleRect, card)) continue;
      visibleNodes++;
      this.drawCard(
        ctx,
        card,
        lodTier,
        interaction.selectedNodeId === card.id,
        interaction.hoveredNodeId === card.id,
        interaction.hoveredWikilink?.nodeId === card.id
          ? interaction.hoveredWikilink
          : null,
      );
    }

    // Layer 5: Reserved S-Pen InkLayer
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
   * Accurate world-space hit testing (top-most card -> wikilink/file/link -> group -> background).
   */
  public hitTest(
    worldX: number,
    worldY: number,
    doc: JsonCanvasDocument,
    scale: number,
    lodOverviewThreshold = OVERVIEW_THRESHOLD,
  ): HitTarget {
    // Check non-group cards top-down (last drawn = top-most)
    for (let i = doc.nodes.length - 1; i >= 0; i--) {
      const node = doc.nodes[i];
      if (node.type === "group") continue;
      if (!pointInRect(worldX, worldY, node)) continue;

      if (node.type === "file") {
        const fileNode = node as CanvasFileNode;
        return {
          type: "file",
          node: fileNode,
          file: fileNode.file,
          subpath: fileNode.subpath,
        };
      }

      if (node.type === "link") {
        const linkNode = node as CanvasLinkNode;
        return {
          type: "link",
          node: linkNode,
          url: linkNode.url,
        };
      }

      if (node.type === "text") {
        const textNode = node as CanvasTextNode;
        const canHitWikilink = scale >= lodOverviewThreshold;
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

    // Check groups top-down
    for (let i = doc.nodes.length - 1; i >= 0; i--) {
      const node = doc.nodes[i];
      if (node.type !== "group") continue;
      if (pointInRect(worldX, worldY, node)) {
        return { type: "group", node: node as CanvasGroupNode };
      }
    }

    return { type: "background" };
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
    scale: number,
    isSelected: boolean,
  ): void {
    const accent = resolveCanvasColor(group.color, this.palette);
    const borderColor = isSelected
      ? this.palette.accent
      : accent ?? this.palette.groupBorder;
    const fillColor = accent
      ? withAlpha(accent, 0.08)
      : this.palette.groupBg;

    // Group frame
    drawRoundedRectPath(ctx, group.x, group.y, group.width, group.height, 14);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.lineWidth = isSelected ? 2.5 / Math.max(0.5, scale) : 1.5;
    ctx.strokeStyle = withAlpha(borderColor, isSelected ? 0.95 : 0.55);
    ctx.stroke();

    // Group header pill above top-left corner
    if (group.label) {
      const fontSize = scale < OVERVIEW_THRESHOLD ? 20 : 15;
      const font = `600 ${fontSize}px ${this.palette.fontSans}`;
      ctx.font = font;
      const textWidth = ctx.measureText(group.label).width;
      const padX = 12;
      const pillH = fontSize + 12;
      const pillW = Math.min(group.width, textWidth + padX * 2);
      const pillX = group.x;
      const pillY = group.y - pillH - 8;

      drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 8);
      ctx.fillStyle = accent
        ? withAlpha(accent, 0.22)
        : withAlpha(this.palette.cardBg, 0.92);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = withAlpha(borderColor, 0.6);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.rect(pillX + 4, pillY, pillW - 8, pillH);
      ctx.clip();
      ctx.fillStyle = accent ? this.palette.textHeading : this.palette.textNormal;
      ctx.fillText(group.label, pillX + padX, pillY + fontSize + 2);
      ctx.restore();
    }
  }

  private drawEdge(
    ctx: CanvasRenderingContext2D,
    edge: CanvasEdge,
    fromNode: CanvasNode,
    toNode: CanvasNode,
    scale: number,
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

    const edgeColor =
      resolveCanvasColor(edge.color, this.palette) ?? this.palette.edgeDefault;

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
    ctx.strokeStyle = withAlpha(edgeColor, 0.82);
    ctx.lineWidth = Math.max(1.75, 2.2 / Math.max(0.65, Math.min(1.4, scale)));
    ctx.stroke();

    // Arrowheads (JSON Canvas default: toEnd = "arrow", fromEnd = "none")
    const arrowSize = 9;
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

    // Edge label pill at Bezier midpoint t = 0.5
    if (edge.label && scale >= 0.35) {
      const mid = evalCubicBezier(start, c1, c2, end, 0.5);
      ctx.font = `500 12.5px ${this.palette.fontSans}`;
      const labelW = ctx.measureText(edge.label).width;
      const padX = 8;
      const pillW = labelW + padX * 2;
      const pillH = 22;

      drawRoundedRectPath(
        ctx,
        mid.x - pillW / 2,
        mid.y - pillH / 2,
        pillW,
        pillH,
        6,
      );
      ctx.fillStyle = this.palette.edgeLabelBg;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = withAlpha(edgeColor, 0.55);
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
  ): void {
    const accent = resolveCanvasColor(node.color, this.palette);
    const radius = 10;

    // Card background
    drawRoundedRectPath(ctx, node.x, node.y, node.width, node.height, radius);
    if (lodTier === "overview" && accent) {
      ctx.fillStyle = withAlpha(accent, 0.24);
    } else if (accent) {
      ctx.fillStyle = this.palette.cardBg;
    } else {
      ctx.fillStyle = this.palette.cardBg;
    }
    ctx.fill();

    // Subtle colored top tint for colored cards in compact/detail mode
    if (accent && lodTier !== "overview") {
      ctx.save();
      drawRoundedRectPath(ctx, node.x, node.y, node.width, node.height, radius);
      ctx.clip();
      ctx.fillStyle = withAlpha(accent, 0.1);
      ctx.fillRect(node.x, node.y, node.width, node.height);
      ctx.fillStyle = accent;
      ctx.fillRect(node.x, node.y, node.width, 3.5);
      ctx.restore();
    }

    // Card border
    drawRoundedRectPath(ctx, node.x, node.y, node.width, node.height, radius);
    ctx.lineWidth = isSelected ? 2.5 : isHovered ? 1.8 : 1.2;
    ctx.strokeStyle = isSelected
      ? this.palette.accent
      : accent
        ? withAlpha(accent, isHovered ? 0.95 : 0.7)
        : isHovered
          ? withAlpha(this.palette.accent, 0.7)
          : this.palette.cardBorder;
    ctx.stroke();

    // Clip card content
    ctx.save();
    drawRoundedRectPath(ctx, node.x, node.y, node.width, node.height, radius);
    ctx.clip();

    if (node.type === "text") {
      this.drawTextCardContent(
        ctx,
        node as CanvasTextNode,
        lodTier,
        hoveredWikilink,
      );
    } else if (node.type === "file") {
      this.drawFileCardContent(ctx, node as CanvasFileNode, lodTier);
    } else if (node.type === "link") {
      this.drawLinkCardContent(ctx, node as CanvasLinkNode, lodTier);
    }

    ctx.restore();
  }

  private drawTextCardContent(
    ctx: CanvasRenderingContext2D,
    node: CanvasTextNode,
    lodTier: "overview" | "compact" | "detail",
    hoveredWikilink: { x: number; y: number; width: number; height: number } | null,
  ): void {
    const layout = this.getTextLayout(node);

    if (lodTier === "overview") {
      const title = layout.title || "Note";
      const fontSize = Math.min(26, Math.max(15, Math.floor(node.height * 0.22)));
      ctx.font = `600 ${fontSize}px ${this.palette.fontSans}`;
      ctx.fillStyle = this.palette.textHeading;
      const truncated = truncateText(ctx, title, node.width - 28);
      const tw = ctx.measureText(truncated).width;
      ctx.fillText(
        truncated,
        node.x + Math.max(14, (node.width - tw) / 2),
        node.y + node.height / 2 + fontSize * 0.35,
      );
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
            hoveredWikilink !== null &&
            Math.abs(hoveredWikilink.x - (run.x - 2)) < 4 &&
            Math.abs(hoveredWikilink.y - line.y) < 4;

          if (isLinkHovered) {
            drawRoundedRectPath(
              ctx,
              rx - 3,
              lineTop + 1,
              run.width + 6,
              line.height - 2,
              4,
            );
            ctx.fillStyle = withAlpha(this.palette.linkColor, 0.2);
            ctx.fill();
          }

          ctx.font = run.font;
          ctx.fillStyle = this.palette.linkColor;
          ctx.fillText(run.text, rx, baselineY);

          // Subtle underline
          ctx.beginPath();
          ctx.moveTo(rx, baselineY + 2);
          ctx.lineTo(rx + run.width, baselineY + 2);
          ctx.strokeStyle = withAlpha(
            this.palette.linkColor,
            isLinkHovered ? 0.95 : 0.45,
          );
          ctx.lineWidth = isLinkHovered ? 1.4 : 1;
          ctx.stroke();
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

    ctx.font = `600 15px ${this.palette.fontSans}`;
    ctx.fillStyle = this.palette.linkColor;
    ctx.fillText(
      truncateText(ctx, `📄 ${baseName}`, node.width - 32),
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
  }

  private drawLinkCardContent(
    ctx: CanvasRenderingContext2D,
    node: CanvasLinkNode,
    lodTier: "overview" | "compact" | "detail",
  ): void {
    ctx.font = `600 ${lodTier === "overview" ? 16 : 14}px ${this.palette.fontSans}`;
    ctx.fillStyle = this.palette.linkColor;
    ctx.fillText(
      truncateText(ctx, `🔗 ${node.url}`, node.width - 32),
      node.x + 16,
      node.y + (lodTier === "overview" ? node.height / 2 + 5 : 34),
    );
  }
}

function pointInRect(x: number, y: number, rect: WorldRect): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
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
