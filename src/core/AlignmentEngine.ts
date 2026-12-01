import type { CanvasNode, ResizeCorner } from "./types";
import type { WorldRect } from "./Viewport";

export interface AlignmentGuide {
  axis: "x" | "y";
  position: number;
  from: number;
  to: number;
}

/** Compare rectangle edges and centers with a zoom-independent screen tolerance. */
export function alignRectangle(rect: WorldRect, candidates: readonly WorldRect[], scale: number) {
  const tolerance = 6 / Math.max(.08, scale);
  const guides: AlignmentGuide[] = [];
  const offset = { x: 0, y: 0 };
  for (const axis of ["x", "y"] as const) {
    const size = axis === "x" ? "width" : "height";
    let best: { delta: number; position: number; target: WorldRect } | null = null;
    for (const target of candidates) {
      for (const anchor of [0, .5, 1]) {
        for (const other of [0, .5, 1]) {
          const position = target[axis] + target[size] * other;
          const delta = position - (rect[axis] + rect[size] * anchor);
          if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta))) {
            best = { delta, position, target };
          }
        }
      }
    }
    if (best) {
      offset[axis] = best.delta;
      const cross = axis === "x" ? "y" : "x";
      const crossSize = axis === "x" ? "height" : "width";
      guides.push({ axis, position: best.position,
        from: Math.min(rect[cross], best.target[cross]),
        to: Math.max(rect[cross] + rect[crossSize], best.target[cross] + best.target[crossSize]),
      });
    }
  }
  return { x: rect.x + offset.x, y: rect.y + offset.y, guides };
}

/** Snap active resize edges (per dragged corner) against neighbor edges and centers. */
export function alignResizeRectangle(
  rect: WorldRect,
  corner: ResizeCorner,
  candidates: readonly WorldRect[],
  scale: number,
  minWidth = 140,
  minHeight = 72,
): { x: number; y: number; width: number; height: number; guides: AlignmentGuide[] } {
  const tolerance = 6 / Math.max(0.08, scale);
  const guides: AlignmentGuide[] = [];
  let { x, y, width, height } = rect;

  const movingLeft = corner === "nw" || corner === "sw";
  const movingTop = corner === "nw" || corner === "ne";

  // Horizontal edge snap (left edge for nw/sw, right edge for ne/se)
  const edgeX = movingLeft ? x : x + width;
  let bestX: { delta: number; position: number; target: WorldRect } | null = null;
  for (const target of candidates) {
    for (const anchor of [0, 0.5, 1]) {
      const position = target.x + target.width * anchor;
      const delta = position - edgeX;
      if (Math.abs(delta) <= tolerance && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
        bestX = { delta, position, target };
      }
    }
  }
  if (bestX) {
    if (movingLeft) {
      const right = x + width;
      const snappedX = bestX.position;
      if (right - snappedX >= minWidth) {
        x = snappedX;
        width = right - snappedX;
        guides.push({
          axis: "x",
          position: bestX.position,
          from: Math.min(y, bestX.target.y),
          to: Math.max(y + height, bestX.target.y + bestX.target.height),
        });
      }
    } else {
      const snappedW = bestX.position - x;
      if (snappedW >= minWidth) {
        width = snappedW;
        guides.push({
          axis: "x",
          position: bestX.position,
          from: Math.min(y, bestX.target.y),
          to: Math.max(y + height, bestX.target.y + bestX.target.height),
        });
      }
    }
  }

  // Vertical edge snap (top edge for nw/ne, bottom edge for sw/se)
  const edgeY = movingTop ? y : y + height;
  let bestY: { delta: number; position: number; target: WorldRect } | null = null;
  for (const target of candidates) {
    for (const anchor of [0, 0.5, 1]) {
      const position = target.y + target.height * anchor;
      const delta = position - edgeY;
      if (Math.abs(delta) <= tolerance && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
        bestY = { delta, position, target };
      }
    }
  }
  if (bestY) {
    if (movingTop) {
      const bottom = y + height;
      const snappedY = bestY.position;
      if (bottom - snappedY >= minHeight) {
        y = snappedY;
        height = bottom - snappedY;
        guides.push({
          axis: "y",
          position: bestY.position,
          from: Math.min(x, bestY.target.x),
          to: Math.max(x + width, bestY.target.x + bestY.target.width),
        });
      }
    } else {
      const snappedH = bestY.position - y;
      if (snappedH >= minHeight) {
        height = snappedH;
        guides.push({
          axis: "y",
          position: bestY.position,
          from: Math.min(x, bestY.target.x),
          to: Math.max(x + width, bestY.target.x + bestY.target.width),
        });
      }
    }
  }

  return { x, y, width, height, guides };
}

export function alignmentCandidates(nodes: readonly CanvasNode[], excluded: ReadonlySet<string>): WorldRect[] {
  return nodes.filter(n => !excluded.has(n.id)).map(({ x, y, width, height }) => ({ x, y, width, height }));
}
