import type { CanvasNode } from "./types";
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

export function alignmentCandidates(nodes: readonly CanvasNode[], excluded: ReadonlySet<string>): WorldRect[] {
  return nodes.filter(n => !excluded.has(n.id)).map(({ x, y, width, height }) => ({ x, y, width, height }));
}
