import { COLLAPSED_GROUP_HEIGHT, isGroupCollapsed } from "./GraphEngine";
import { storeCollapsedGroupMetadata, takeCollapsedGroupMetadata } from "./CollapsedGroupMetadata";
import type { CanvasGroupNode, CanvasNode, JsonCanvasDocument } from "./types";

const CANVAS_ENHANCE_SPEC_VERSION = "1.0-1.0";

/** Fold native on-disk groups into the renderer's compact, relative-coordinate model. */
export function foldPersistedGroups(doc: JsonCanvasDocument): void {
  // Preserve full bounds before smaller nested groups become compact stacks.
  const bounds = new Map(doc.nodes.map(n => [n.id, { x: n.x, y: n.y, width: n.width, height: n.height }]));
  const groups = doc.nodes.filter((n): n is CanvasGroupNode =>
    isGroupCollapsed(n) && !n.collapsedData,
  ).sort((a, b) => a.width * a.height - b.width * b.height);

  for (const group of groups) {
    const parent = bounds.get(group.id)!;
    const members = doc.nodes.filter(node => {
      const rect = bounds.get(node.id)!;
      return node.id !== group.id && rect.x > parent.x && rect.y > parent.y &&
        rect.x + rect.width < parent.x + parent.width && rect.y + rect.height < parent.y + parent.height;
    });
    const ids = new Set(members.map(n => n.id));
    // External edges remain in the document so the renderer can route them to the stack.
    const internal = doc.edges.filter(e => ids.has(e.fromNode) && ids.has(e.toNode));
    const extras = takeCollapsedGroupMetadata(doc, group.id);
    group.collapsedData = {
      ...extras,
      nodes: members.map(n => ({ ...n, x: n.x - group.x, y: n.y - group.y })),
      edges: internal,
      originalHeight: group.height,
      originalWidth: group.width,
    };
    group.height = COLLAPSED_GROUP_HEIGHT;
    doc.nodes = doc.nodes.filter(n => !ids.has(n.id));
    const internalIds = new Set(internal.map(e => e.id));
    doc.edges = doc.edges.filter(e => !internalIds.has(e.id));
  }
}

/**
 * Canvas Enhance packs children only in memory. Disk JSON contains absolute child
 * nodes, every edge, full group bounds and collapsed=true. Work on a clone so saves
 * cannot alter gesture snapshots, graph visibility, or Undo/Redo.
 */
export function persistedDocument(runtime: JsonCanvasDocument): JsonCanvasDocument {
  const doc: JsonCanvasDocument = JSON.parse(JSON.stringify(runtime));
  const ids = new Set(doc.nodes.map(n => n.id));
  const edgeIds = new Set(doc.edges.map(e => e.id));
  let hasCollapseState = false;

  function expand(node: CanvasNode): CanvasNode[] {
    if (node.mindmapCollapsed) hasCollapseState = true;
    if (!isGroupCollapsed(node)) return [node];
    hasCollapseState = true;
    const data = node.collapsedData;
    if (!data) return [node];
    const { nodes, edges, originalHeight, originalWidth, ...extras } = data;
    node.height = typeof originalHeight === "number" ? originalHeight : Math.max(
      180, ...nodes.map(n => n.y + n.height + 36),
    );
    if (typeof originalWidth === "number") node.width = originalWidth;
    delete node.collapsedData;
    storeCollapsedGroupMetadata(doc, node.id, extras);
    for (const edge of edges) {
      if (edgeIds.has(edge.id)) continue;
      doc.edges.push(edge);
      edgeIds.add(edge.id);
    }
    const result: CanvasNode[] = [node];
    for (const child of nodes) {
      if (ids.has(child.id)) continue;
      ids.add(child.id);
      child.x += node.x;
      child.y += node.y;
      result.push(...expand(child));
    }
    return result;
  }

  doc.nodes = doc.nodes.flatMap(expand);
  // Missing version triggers v1.0.13's legacy migration, which overwrites collapsed
  // with isCollapsed. Preserve existing version/metadata belonging to other tools.
  if (hasCollapseState) {
    const metadata = doc.metadata;
    if (metadata === undefined) doc.metadata = { version: CANVAS_ENHANCE_SPEC_VERSION };
    else if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
      const fields = metadata as Record<string, unknown>;
      if (fields.version === undefined) fields.version = CANVAS_ENHANCE_SPEC_VERSION;
    }
  }
  return doc;
}
