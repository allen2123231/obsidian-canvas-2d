import type { CanvasNode } from "../core/types";

/** Screen-sized handles shared by drawing and pointer hit testing. */
export function editingHandles(node: CanvasNode, scale: number) {
  const unit = 1 / scale;
  return [
    ...(!node.collapsed ? [{ kind: "resize" as const, x: node.x + node.width, y: node.y + node.height }] : []),
    { kind: "connect" as const, x: node.x + node.width / 2, y: node.y + node.height + 48 * unit },
  ];
}
