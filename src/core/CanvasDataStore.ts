import type { CanvasEdge, CanvasNode, JsonCanvasDocument } from "./types";
import { foldPersistedGroups, persistedDocument } from "./CanvasPersistence";

/**
 * Lossless JSON Canvas 1.0 parser and serializer.
 * Guarantees that any unknown top-level, node-level, or edge-level properties
 * (such as Canvas Enhance metadata or reserved `x-canvas-2d` InkLayer data)
 * survive read/write round-trips intact.
 */
export class CanvasDataStore {
  private doc: JsonCanvasDocument;
  private nodeOrder = new Map<string, number>();
  private edgeOrder = new Map<string, number>();

  constructor(initial?: JsonCanvasDocument) {
    this.doc = initial ?? { nodes: [], edges: [] };
    this.nodeOrder = new Map(this.doc.nodes.map((n, index) => [n.id, index]));
    this.edgeOrder = new Map(this.doc.edges.map((e, index) => [e.id, index]));
  }

  static parse(raw: string): CanvasDataStore {
    const trimmed = raw.trim();
    if (!trimmed) {
      return new CanvasDataStore({ nodes: [], edges: [] });
    }

    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON Canvas document: root must be a JSON object.");
    }

    const nodes = Array.isArray(parsed.nodes) ? (parsed.nodes as CanvasNode[]) : [];
    const edges = Array.isArray(parsed.edges) ? (parsed.edges as CanvasEdge[]) : [];

    const doc = {
      ...parsed,
      nodes,
      edges,
    };
    const nodeOrder = new Map(nodes.map((n, index) => [n.id, index]));
    const edgeOrder = new Map(edges.map((e, index) => [e.id, index]));
    foldPersistedGroups(doc);
    const store = new CanvasDataStore(doc);
    store.nodeOrder = nodeOrder;
    store.edgeOrder = edgeOrder;
    return store;
  }

  getDocument(): JsonCanvasDocument {
    return this.doc;
  }

  getNodes(): CanvasNode[] {
    return this.doc.nodes;
  }

  getEdges(): CanvasEdge[] {
    return this.doc.edges;
  }

  serialize(pretty = true): string {
    const persisted = persistedDocument(this.doc);
    // Array order controls native stacking. Keep hidden items' original positions
    // and remember appended IDs across collapse/expand and Undo/Redo boundaries.
    this.restoreOrder(persisted.nodes, this.nodeOrder);
    this.restoreOrder(persisted.edges, this.edgeOrder);
    return pretty ? `${JSON.stringify(persisted, null, "\t")}\n` : JSON.stringify(persisted);
  }

  private restoreOrder(items: { id: string }[], order: Map<string, number>): void {
    for (const item of items) if (!order.has(item.id)) order.set(item.id, order.size);
    items.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }
}
