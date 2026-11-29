import type { CanvasEdge, CanvasNode, JsonCanvasDocument } from "./types";

/**
 * Lossless JSON Canvas 1.0 parser and serializer.
 * Guarantees that any unknown top-level, node-level, or edge-level properties
 * (such as Canvas Enhance metadata or reserved `x-canvas-2d` InkLayer data)
 * survive read/write round-trips intact.
 */
export class CanvasDataStore {
  private doc: JsonCanvasDocument;

  constructor(initial?: JsonCanvasDocument) {
    this.doc = initial ?? { nodes: [], edges: [] };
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

    return new CanvasDataStore({
      ...parsed,
      nodes,
      edges,
    });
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
    return pretty ? `${JSON.stringify(this.doc, null, "\t")}\n` : JSON.stringify(this.doc);
  }
}
