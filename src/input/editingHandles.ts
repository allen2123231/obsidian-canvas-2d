import type { CanvasNode, CardShapeType, EdgeSide, ResizeCorner } from "../core/types";

export type EditingHandle =
  | { kind: "resize"; corner: ResizeCorner; x: number; y: number }
  | { kind: "connect"; side: EdgeSide; x: number; y: number };

const VALID_SHAPES: ReadonlySet<string> = new Set([
  "default",
  "pill",
  "diamond",
  "parallelogram",
  "database",
  "circle",
]);

export function getNodeShape(node: CanvasNode): CardShapeType {
  if (node.type !== "text") return "default";
  const raw = node.styleAttributes?.shape;
  return typeof raw === "string" && VALID_SHAPES.has(raw) ? (raw as CardShapeType) : "default";
}

/**
 * Screen-sized V2 editing handles shared by Canvas2DRenderer and InputController.
 * Auto-hides all corner/branch handles when projected card width < 140px to prevent touch mis-taps.
 */
export function editingHandles(node: CanvasNode, scale: number): EditingHandle[] {
  const safeScale = Math.max(0.05, scale);
  if (node.width * safeScale < 140) return [];

  const unit = 1 / safeScale;
  const dotOffset = 20 * unit;
  const handles: EditingHandle[] = [];

  if (!node.collapsed) {
    handles.push(
      { kind: "resize", corner: "nw", x: node.x, y: node.y },
      { kind: "resize", corner: "ne", x: node.x + node.width, y: node.y },
      { kind: "resize", corner: "sw", x: node.x, y: node.y + node.height },
      { kind: "resize", corner: "se", x: node.x + node.width, y: node.y + node.height },
    );
  }

  handles.push(
    { kind: "connect", side: "top", x: node.x + node.width / 2, y: node.y - dotOffset },
    { kind: "connect", side: "right", x: node.x + node.width + dotOffset, y: node.y + node.height / 2 },
    { kind: "connect", side: "bottom", x: node.x + node.width / 2, y: node.y + node.height + dotOffset },
    { kind: "connect", side: "left", x: node.x - dotOffset, y: node.y + node.height / 2 },
  );

  return handles;
}
