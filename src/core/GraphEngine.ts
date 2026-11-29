import type {
  CanvasEdge,
  CanvasGroupCollapsedData,
  CanvasGroupNode,
  CanvasNode,
  EdgeSide,
  JsonCanvasDocument,
} from "./types";

export const COLLAPSED_GROUP_HEIGHT = 64;
const VALID_SIDES: ReadonlySet<string> = new Set([
  "top",
  "right",
  "bottom",
  "left",
]);

export interface MindmapHandle {
  nodeId: string;
  side: EdgeSide;
  collapsed: boolean;
  /** Number of descendant nodes hidden when collapsed (or total in subtree). */
  subtreeCount: number;
  /** World-space position of the toggle badge. */
  x: number;
  y: number;
}

export interface GraphVisibilityState {
  hiddenNodeIds: Set<string>;
  hiddenEdgeIds: Set<string>;
  mindmapHandles: MindmapHandle[];
  /** Maps any node ID stored inside a collapsed group back to that group ID. */
  collapsedChildToGroupId: Map<string, string>;
}

export interface GroupToggleResult {
  action: "collapse" | "expand";
  groupId: string;
  childCount: number;
  fromHeight: number;
  toHeight: number;
  affectedNodes: CanvasNode[];
}

export interface MindmapToggleResult {
  action: "collapse" | "expand";
  nodeId: string;
  side: EdgeSide;
  subtreeNodeIds: string[];
}

export function isGroupCollapsed(
  node: CanvasNode,
): node is CanvasGroupNode & { collapsed: true } {
  return node.type === "group" && (node as CanvasGroupNode).collapsed === true;
}

export function getCollapsedGroupChildCount(group: CanvasGroupNode): number {
  const data = group.collapsedData;
  return Array.isArray(data?.nodes) ? data.nodes.length : 0;
}

/**
 * Finds all nodes whose center falls inside `group`'s bounding box.
 * Nested groups are included only if strictly smaller than `group`.
 */
export function getGroupMemberNodes(
  doc: JsonCanvasDocument,
  group: CanvasGroupNode,
): CanvasNode[] {
  const groupArea = group.width * group.height;
  const members: CanvasNode[] = [];

  for (const node of doc.nodes) {
    if (node.id === group.id) continue;
    if (node.type === "group" && node.width * node.height >= groupArea) {
      continue;
    }
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;
    if (
      cx >= group.x &&
      cx <= group.x + group.width &&
      cy >= group.y &&
      cy <= group.y + group.height
    ) {
      members.push(node);
    }
  }
  return members;
}

/**
 * Collapses or expands a group node in-place using the exact `canvas-enhance` v1.0.13
 * schema (ADR-006): `collapsed: true` + `collapsedData: { nodes (relative x/y), edges }`.
 */
export function toggleGroupCollapse(
  doc: JsonCanvasDocument,
  groupId: string,
): GroupToggleResult | null {
  const target = doc.nodes.find(
    (n): n is CanvasGroupNode => n.id === groupId && n.type === "group",
  );
  if (!target) return null;

  if (!target.collapsed) {
    // Collapse group
    const members = getGroupMemberNodes(doc, target);
    const memberIds = new Set(members.map((m) => m.id));

    const relativeNodes: CanvasNode[] = members.map((m) => ({
      ...m,
      x: m.x - target.x,
      y: m.y - target.y,
    }));

    const internalEdges: CanvasEdge[] = [];
    const remainingEdges: CanvasEdge[] = [];
    for (const edge of doc.edges) {
      if (memberIds.has(edge.fromNode) && memberIds.has(edge.toNode)) {
        internalEdges.push(edge);
      } else {
        remainingEdges.push(edge);
      }
    }

    const fromHeight = target.height;
    const collapsedData: CanvasGroupCollapsedData = {
      nodes: relativeNodes,
      edges: internalEdges,
      originalHeight: fromHeight,
      originalWidth: target.width,
    };

    target.collapsed = true;
    target.collapsedData = collapsedData;
    target.height = COLLAPSED_GROUP_HEIGHT;

    doc.nodes = doc.nodes.filter((n) => !memberIds.has(n.id));
    doc.edges = remainingEdges;

    return {
      action: "collapse",
      groupId: target.id,
      childCount: members.length,
      fromHeight,
      toHeight: COLLAPSED_GROUP_HEIGHT,
      affectedNodes: members,
    };
  }

  // Expand group
  const data = target.collapsedData;
  const fromHeight = target.height;
  const existingNodeIds = new Set(doc.nodes.map((n) => n.id));
  const existingEdgeIds = new Set(doc.edges.map((e) => e.id));

  const restoredNodes: CanvasNode[] = [];
  let maxChildBottom = 0;

  if (Array.isArray(data?.nodes)) {
    for (const relNode of data.nodes) {
      if (existingNodeIds.has(relNode.id)) continue;
      const absNode: CanvasNode = {
        ...relNode,
        x: relNode.x + target.x,
        y: relNode.y + target.y,
      };
      restoredNodes.push(absNode);
      doc.nodes.push(absNode);
      existingNodeIds.add(absNode.id);
      maxChildBottom = Math.max(maxChildBottom, relNode.y + relNode.height);
    }
  }

  if (Array.isArray(data?.edges)) {
    for (const edge of data.edges) {
      if (existingEdgeIds.has(edge.id)) continue;
      doc.edges.push(edge);
      existingEdgeIds.add(edge.id);
    }
  }

  const restoredHeight =
    typeof data?.originalHeight === "number" && data.originalHeight > COLLAPSED_GROUP_HEIGHT
      ? data.originalHeight
      : Math.max(180, maxChildBottom + 36);

  target.height = restoredHeight;
  delete target.collapsed;
  delete target.collapsedData;

  return {
    action: "expand",
    groupId: target.id,
    childCount: restoredNodes.length,
    fromHeight,
    toHeight: restoredHeight,
    affectedNodes: restoredNodes,
  };
}

export function inferEdgeFromSide(
  fromNode: CanvasNode,
  toNode: CanvasNode,
): EdgeSide {
  const dx = toNode.x + toNode.width / 2 - (fromNode.x + fromNode.width / 2);
  const dy = toNode.y + toNode.height / 2 - (fromNode.y + fromNode.height / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "right" : "left";
  }
  return dy >= 0 ? "bottom" : "top";
}

function getOutgoingByNodeAndSide(
  doc: JsonCanvasDocument,
): Map<string, Map<EdgeSide, CanvasEdge[]>> {
  const nodeById = new Map<string, CanvasNode>();
  for (const n of doc.nodes) {
    nodeById.set(n.id, n);
  }

  const outgoing = new Map<string, Map<EdgeSide, CanvasEdge[]>>();
  for (const edge of doc.edges) {
    const from = nodeById.get(edge.fromNode);
    const to = nodeById.get(edge.toNode);
    if (!from || !to) continue;
    if (from.type === "group" || to.type === "group") continue;

    const side = edge.fromSide ?? inferEdgeFromSide(from, to);
    let sideMap = outgoing.get(from.id);
    if (!sideMap) {
      sideMap = new Map();
      outgoing.set(from.id, sideMap);
    }
    let list = sideMap.get(side);
    if (!list) {
      list = [];
      sideMap.set(side, list);
    }
    list.push(edge);
  }
  return outgoing;
}

export function getMindmapCollapsedSides(
  node: CanvasNode,
  availableSides?: Iterable<EdgeSide>,
): EdgeSide[] {
  if (node.mindmapCollapsed === true) {
    return availableSides ? Array.from(availableSides) : ["top", "right", "bottom", "left"];
  }
  if (Array.isArray(node.mindmapCollapsed)) {
    return node.mindmapCollapsed.filter((s): s is EdgeSide =>
      VALID_SIDES.has(s),
    );
  }
  return [];
}

/**
 * Cycle-safe BFS collecting all descendant nodes & edges reachable from `rootId`
 * starting via outgoing edges on `side`.
 */
export function collectMindmapSubtree(
  doc: JsonCanvasDocument,
  rootId: string,
  side: EdgeSide,
  outgoingCache?: Map<string, Map<EdgeSide, CanvasEdge[]>>,
): { nodeIds: Set<string>; edgeIds: Set<string> } {
  const outgoing = outgoingCache ?? getOutgoingByNodeAndSide(doc);
  const startEdges = outgoing.get(rootId)?.get(side) ?? [];

  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const queue: string[] = [];

  for (const edge of startEdges) {
    edgeIds.add(edge.id);
    if (edge.toNode !== rootId && !nodeIds.has(edge.toNode)) {
      nodeIds.add(edge.toNode);
      queue.push(edge.toNode);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    const sideMap = outgoing.get(current);
    if (!sideMap) continue;
    for (const edges of sideMap.values()) {
      for (const edge of edges) {
        edgeIds.add(edge.id);
        if (edge.toNode !== rootId && !nodeIds.has(edge.toNode)) {
          nodeIds.add(edge.toNode);
          queue.push(edge.toNode);
        }
      }
    }
  }

  return { nodeIds, edgeIds };
}

/**
 * Toggles mindmap subtree collapse on `(nodeId, side)` using exact `canvas-enhance`
 * schema (`mindmapCollapsed: EdgeSide[]`, deleted when empty).
 */
export function toggleMindmapCollapse(
  doc: JsonCanvasDocument,
  nodeId: string,
  side: EdgeSide,
): MindmapToggleResult | null {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node || node.type === "group") return null;

  const outgoing = getOutgoingByNodeAndSide(doc);
  const availSides = outgoing.get(nodeId)?.keys();
  const current = new Set(getMindmapCollapsedSides(node, availSides));
  const subtree = collectMindmapSubtree(doc, nodeId, side, outgoing);

  let action: "collapse" | "expand";
  if (current.has(side)) {
    current.delete(side);
    action = "expand";
  } else {
    current.add(side);
    action = "collapse";
  }

  const nextList = Array.from(current);
  if (nextList.length > 0) {
    node.mindmapCollapsed = nextList;
  } else {
    delete node.mindmapCollapsed;
  }

  return {
    action,
    nodeId,
    side,
    subtreeNodeIds: Array.from(subtree.nodeIds),
  };
}

/**
 * Computes full visibility state for rendering:
 * - hidden nodes/edges from collapsed mindmap subtrees
 * - interactive mindmap collapse handles (`⊖` / `⊕ N`)
 * - mapping from collapsed group child IDs back to their collapsed group ID (for routing external edges)
 */
export function computeGraphVisibility(
  doc: JsonCanvasDocument,
): GraphVisibilityState {
  const hiddenNodeIds = new Set<string>();
  const hiddenEdgeIds = new Set<string>();
  const collapsedChildToGroupId = new Map<string, string>();

  // Track children tucked inside collapsed groups so external edges can still anchor cleanly
  for (const node of doc.nodes) {
    if (isGroupCollapsed(node) && Array.isArray(node.collapsedData?.nodes)) {
      for (const child of node.collapsedData.nodes) {
        collapsedChildToGroupId.set(child.id, node.id);
      }
    }
  }

  const outgoing = getOutgoingByNodeAndSide(doc);
  const nodeById = new Map<string, CanvasNode>();
  for (const n of doc.nodes) {
    nodeById.set(n.id, n);
  }

  // First pass: mark all nodes/edges hidden by any node's mindmapCollapsed sides
  for (const node of doc.nodes) {
    if (node.type === "group") continue;
    const sideMap = outgoing.get(node.id);
    if (!sideMap) continue;
    const collapsedSides = getMindmapCollapsedSides(node, sideMap.keys());
    for (const side of collapsedSides) {
      const sub = collectMindmapSubtree(doc, node.id, side, outgoing);
      for (const id of sub.nodeIds) hiddenNodeIds.add(id);
      for (const id of sub.edgeIds) hiddenEdgeIds.add(id);
    }
  }

  // Also hide any edge connected to a hidden node
  for (const edge of doc.edges) {
    if (hiddenNodeIds.has(edge.fromNode) || hiddenNodeIds.has(edge.toNode)) {
      hiddenEdgeIds.add(edge.id);
    }
  }

  // Second pass: emit mindmap handles for visible nodes with outgoing edges
  const mindmapHandles: MindmapHandle[] = [];
  for (const [nodeId, sideMap] of outgoing.entries()) {
    if (hiddenNodeIds.has(nodeId)) continue;
    const node = nodeById.get(nodeId);
    if (!node) continue;

    const collapsedSet = new Set(getMindmapCollapsedSides(node, sideMap.keys()));

    for (const side of sideMap.keys()) {
      const sub = collectMindmapSubtree(doc, nodeId, side, outgoing);
      if (sub.nodeIds.size === 0) continue;

      const pos = getMindmapHandlePosition(node, side);
      mindmapHandles.push({
        nodeId,
        side,
        collapsed: collapsedSet.has(side),
        subtreeCount: sub.nodeIds.size,
        x: pos.x,
        y: pos.y,
      });
    }
  }

  return {
    hiddenNodeIds,
    hiddenEdgeIds,
    mindmapHandles,
    collapsedChildToGroupId,
  };
}

function getMindmapHandlePosition(
  node: CanvasNode,
  side: EdgeSide,
): { x: number; y: number } {
  const offset = 12;
  switch (side) {
    case "right":
      return { x: node.x + node.width + offset, y: node.y + node.height / 2 };
    case "left":
      return { x: node.x - offset, y: node.y + node.height / 2 };
    case "bottom":
      return { x: node.x + node.width / 2, y: node.y + node.height + offset };
    case "top":
      return { x: node.x + node.width / 2, y: node.y - offset };
  }
}
