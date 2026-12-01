import type { CanvasNode, ResizeCorner } from "./types";
import type { WorldRect } from "./Viewport";

export interface AlignmentGuide {
  axis: "x" | "y";
  position: number;
  from: number;
  to: number;
  /** Paired dimension brackets; never persisted in the document. */
  kind?: "equal-height" | "equal-width";
  match?: { position: number; from: number; to: number };
}

/** Show every coincident edge after snapping, merging duplicate spans. */
function coincidentGuides(rect: WorldRect, candidates: readonly WorldRect[], axes: readonly ("x" | "y")[]): AlignmentGuide[] {
  const guides: AlignmentGuide[] = [];
  const epsilon = 1e-5;
  for (const axis of axes) {
    const size = axis === "x" ? "width" : "height";
    const cross = axis === "x" ? "y" : "x";
    const crossSize = axis === "x" ? "height" : "width";
    for (const target of candidates) {
      const positions: number[] = [];
      for (const anchor of [0, 1]) {
        const position = rect[axis] + rect[size] * anchor;
        if ([0, .5, 1].some(other => Math.abs(position - target[axis] - target[size] * other) <= epsilon)) positions.push(position);
      }
      // A center guide remains useful when no outer edge coincides.
      const center = rect[axis] + rect[size] / 2;
      if (positions.length === 0 && [0, .5, 1].some(other => Math.abs(center - target[axis] - target[size] * other) <= epsilon)) positions.push(center);
      for (const position of positions) {
        const from = Math.min(rect[cross], target[cross]);
        const to = Math.max(rect[cross] + rect[crossSize], target[cross] + target[crossSize]);
        const existing = guides.find(g => g.axis === axis && Math.abs(g.position - position) <= epsilon);
        if (existing) { existing.from = Math.min(existing.from, from); existing.to = Math.max(existing.to, to); }
        else guides.push({ axis, position, from, to });
      }
    }
  }
  return guides;
}

/** Compare rectangle edges and centers with a zoom-independent screen tolerance. */
export function alignRectangle(rect: WorldRect, candidates: readonly WorldRect[], scale: number) {
  const tolerance = 6 / Math.max(.08, scale);
  const snappedAxes: ("x" | "y")[] = [];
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
      snappedAxes.push(axis);
    }
  }
  const snapped = { ...rect, x: rect.x + offset.x, y: rect.y + offset.y };
  return { x: snapped.x, y: snapped.y, guides: coincidentGuides(snapped, candidates, snappedAxes) };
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
  const snappedAxes: ("x" | "y")[] = [];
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
      const nextWidth = movingLeft ? width - delta : width + delta;
      if (nextWidth >= minWidth && Math.abs(delta) <= tolerance && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
        bestX = { delta, position, target };
      }
    }
  }
  let equalWidthSnap = false;
  for (const target of candidates) {
    const delta = (target.width - width) * (movingLeft ? -1 : 1);
    if (target.width >= minWidth && Math.abs(delta) <= tolerance && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
      bestX = { delta, position: edgeX + delta, target };
      equalWidthSnap = true;
    }
  }
  if (bestX) {
    if (movingLeft) {
      const right = x + width;
      const snappedX = bestX.position;
      if (right - snappedX >= minWidth) {
        x = snappedX;
        width = right - snappedX;
        if (!equalWidthSnap) snappedAxes.push("x");
      }
    } else {
      const snappedW = bestX.position - x;
      if (snappedW >= minWidth) {
        width = snappedW;
        if (!equalWidthSnap) snappedAxes.push("x");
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
      const nextHeight = movingTop ? height - delta : height + delta;
      if (nextHeight >= minHeight && Math.abs(delta) <= tolerance && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
        bestY = { delta, position, target };
      }
    }
  }
  let equalHeightSnap = false;
  for (const target of candidates) {
    const delta = (target.height - height) * (movingTop ? -1 : 1);
    if (target.height >= minHeight && Math.abs(delta) <= tolerance && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
      bestY = { delta, position: edgeY + delta, target };
      equalHeightSnap = true;
    }
  }
  if (bestY) {
    if (movingTop) {
      const bottom = y + height;
      const snappedY = bestY.position;
      if (bottom - snappedY >= minHeight) {
        y = snappedY;
        height = bottom - snappedY;
        if (!equalHeightSnap) snappedAxes.push("y");
      }
    } else {
      const snappedH = bestY.position - y;
      if (snappedH >= minHeight) {
        height = snappedH;
        if (!equalHeightSnap) snappedAxes.push("y");
      }
    }
  }

  const guides = coincidentGuides({ x, y, width, height }, candidates, snappedAxes);
  const equalHeight = candidates.filter(target => Math.abs(target.height - height) <= 1e-5)
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  if (equalHeight) guides.push({ axis: "x", position: x + width, from: y, to: y + height,
    kind: "equal-height", match: { position: equalHeight.x + equalHeight.width, from: equalHeight.y, to: equalHeight.y + equalHeight.height } });
  const equalWidth = candidates.filter(target => Math.abs(target.width - width) <= 1e-5)
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  if (equalWidth) guides.push({ axis: "y", position: y + height, from: x, to: x + width,
    kind: "equal-width", match: { position: equalWidth.y + equalWidth.height, from: equalWidth.x, to: equalWidth.x + equalWidth.width } });
  return { x, y, width, height, guides };
}

export function alignmentCandidates(nodes: readonly CanvasNode[], excluded: ReadonlySet<string>): WorldRect[] {
  return nodes.filter(n => !excluded.has(n.id)).map(({ x, y, width, height }) => ({ x, y, width, height }));
}
