import type { CanvasNode } from "./types";

export interface WorldPoint {
  x: number;
  y: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface WorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportState {
  offsetX: number;
  offsetY: number;
  scale: number;
  minScale: number;
  maxScale: number;
}

export const DEFAULT_MIN_SCALE = 0.08;
export const DEFAULT_MAX_SCALE = 4.0;

export class Viewport {
  public offsetX: number;
  public offsetY: number;
  public scale: number;
  public readonly minScale: number;
  public readonly maxScale: number;

  constructor(initial?: Partial<ViewportState>) {
    this.offsetX = initial?.offsetX ?? 0;
    this.offsetY = initial?.offsetY ?? 0;
    this.minScale = initial?.minScale ?? DEFAULT_MIN_SCALE;
    this.maxScale = initial?.maxScale ?? DEFAULT_MAX_SCALE;
    this.scale = this.clampScale(initial?.scale ?? 1);
  }

  public clampScale(scale: number): number {
    if (!Number.isFinite(scale)) return this.scale;
    return Math.min(this.maxScale, Math.max(this.minScale, scale));
  }

  public worldToScreen(wx: number, wy: number): ScreenPoint {
    return {
      x: wx * this.scale + this.offsetX,
      y: wy * this.scale + this.offsetY,
    };
  }

  public screenToWorld(sx: number, sy: number): WorldPoint {
    return {
      x: (sx - this.offsetX) / this.scale,
      y: (sy - this.offsetY) / this.scale,
    };
  }

  public panBy(dxScreen: number, dyScreen: number): void {
    this.offsetX += dxScreen;
    this.offsetY += dyScreen;
  }

  /**
   * Zooms the viewport while keeping the world point under (sx, sy) anchored on screen.
   */
  public zoomAt(sx: number, sy: number, targetScale: number): boolean {
    const nextScale = this.clampScale(targetScale);
    if (Math.abs(nextScale - this.scale) < 1e-6) {
      return false;
    }
    const worldX = (sx - this.offsetX) / this.scale;
    const worldY = (sy - this.offsetY) / this.scale;
    this.scale = nextScale;
    this.offsetX = sx - worldX * nextScale;
    this.offsetY = sy - worldY * nextScale;
    return true;
  }

  /**
   * Returns the visible world-space rectangle for a canvas of (screenWidth x screenHeight) CSS px,
   * expanded by `marginWorld` on all sides for smooth culling.
   */
  public getVisibleWorldRect(
    screenWidth: number,
    screenHeight: number,
    marginWorld = 0,
  ): WorldRect {
    const topLeft = this.screenToWorld(0, 0);
    const bottomRight = this.screenToWorld(screenWidth, screenHeight);
    return {
      x: topLeft.x - marginWorld,
      y: topLeft.y - marginWorld,
      width: bottomRight.x - topLeft.x + marginWorld * 2,
      height: bottomRight.y - topLeft.y + marginWorld * 2,
    };
  }

  /**
   * Fits the given world-space bounding box into the screen viewport with CSS padding.
   */
  public fitToBounds(
    bounds: WorldRect,
    screenWidth: number,
    screenHeight: number,
    paddingPx = 48,
  ): void {
    const availW = Math.max(1, screenWidth - paddingPx * 2);
    const availH = Math.max(1, screenHeight - paddingPx * 2);
    const contentW = Math.max(1, bounds.width);
    const contentH = Math.max(1, bounds.height);

    const scaleX = availW / contentW;
    const scaleY = availH / contentH;
    const nextScale = this.clampScale(Math.min(scaleX, scaleY, 1.25));

    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;

    this.scale = nextScale;
    this.offsetX = screenWidth / 2 - centerX * nextScale;
    this.offsetY = screenHeight / 2 - centerY * nextScale;
  }
}

export function rectsIntersect(a: WorldRect, b: WorldRect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function computeDocumentBounds(nodes: CanvasNode[]): WorldRect | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x + node.width > maxX) maxX = node.x + node.width;
    if (node.y + node.height > maxY) maxY = node.y + node.height;
  }

  if (!Number.isFinite(minX)) return null;
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}
