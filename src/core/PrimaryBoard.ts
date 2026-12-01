import { CanvasDataStore } from "./CanvasDataStore";
import type { JsonCanvasDocument } from "./types";

export const BOARD_EXTENSION = "llc2d";
const FORMAT = "canvas-2d-pro";
const VERSION = 1;

interface BoardEnvelope extends Record<string, unknown> {
  format: typeof FORMAT;
  formatVersion: typeof VERSION;
  documentId: string;
  canvas: JsonCanvasDocument;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Check inputs before the renderer can traverse them or the legacy codec can
// normalize malformed arrays into an empty board. Keep unknown fields intact.
function checkGraph(value: unknown, optionalArrays = false): void {
  if (!record(value)) throw new Error("Expected a canvas object.");
  const nodes = optionalArrays && value.nodes === undefined ? [] : value.nodes;
  const edges = optionalArrays && value.edges === undefined ? [] : value.edges;
  if (!Array.isArray(nodes) || !Array.isArray(edges)) throw new Error("Invalid node or edge array.");
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const extension = value["x-canvas-2d"];
  if (record(extension) && extension.inkStrokes !== undefined && !Array.isArray(extension.inkStrokes)) {
    throw new Error("Invalid board ink array.");
  }
  for (const node of nodes) {
    if (!record(node) || typeof node.id !== "string" || !node.id || nodeIds.has(node.id) ||
      typeof node.type !== "string" || !node.type ||
      !["x", "y", "width", "height"].every(key => Number.isFinite(node[key])) ||
      Number(node.width) < 0 || Number(node.height) < 0 ||
      (node.type === "text" && typeof node.text !== "string") ||
      (node.type === "file" && typeof node.file !== "string") ||
      (node.type === "link" && typeof node.url !== "string")) throw new Error("Invalid canvas node.");
    nodeIds.add(node.id);
    if (node.type === "group" && node.collapsedData !== undefined) checkGraph(node.collapsedData);
  }
  for (const edge of edges) {
    if (!record(edge) || typeof edge.id !== "string" || !edge.id || edgeIds.has(edge.id) ||
      typeof edge.fromNode !== "string" || typeof edge.toNode !== "string") throw new Error("Invalid canvas edge.");
    edgeIds.add(edge.id);
  }
}

export class PrimaryBoard {
  private constructor(private readonly envelope: BoardEnvelope, readonly store: CanvasDataStore) {}

  static parse(raw: string): PrimaryBoard {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.format !== FORMAT) throw new Error("Invalid Canvas 2D board format.");
    if (value.formatVersion !== VERSION) throw new Error(`Unsupported board version: ${String(value.formatVersion)}.`);
    if (typeof value.documentId !== "string" || !value.documentId.trim()) throw new Error("Missing board ID.");
    checkGraph(value.canvas);
    return new PrimaryBoard(value as BoardEnvelope, CanvasDataStore.parse(JSON.stringify(value.canvas)));
  }

  static create(documentId: string, canvas?: string): PrimaryBoard {
    if (canvas !== undefined) checkGraph(JSON.parse(canvas), true);
    const store = canvas === undefined ? new CanvasDataStore() : CanvasDataStore.parse(canvas);
    return new PrimaryBoard({
      format: FORMAT, formatVersion: VERSION, documentId, canvas: { nodes: [], edges: [] },
    }, store);
  }

  serialize(): string {
    return JSON.stringify({ ...this.envelope, canvas: JSON.parse(this.store.serialize(false)) }, null, "\t") + "\n";
  }

  recoveryCopy(documentId: string): string {
    return new PrimaryBoard({ ...this.envelope, documentId }, this.store).serialize();
  }

  exchangeCopy(): { data: string; warnings: string[]; assets: string[] } {
    const graph: JsonCanvasDocument = JSON.parse(this.store.serialize(false));
    const warnings = new Set<string>();
    const assets = new Set<string>();
    for (const node of graph.nodes) {
      for (const key of ["x", "y", "width", "height"] as const) {
        const integer = Math.round(node[key]);
        if (integer !== node[key]) warnings.add("Fractional positions and dimensions were rounded.");
        node[key] = integer;
      }
      if (node.type === "file" && typeof node.file === "string") assets.add(node.file);
      if (node.type === "group" && typeof node.background === "string") assets.add(node.background);
      if (node.styleAttributes?.shape && node.styleAttributes.shape !== "default") {
        warnings.add("Nonstandard shapes may appear as rectangles.");
      }
      if (!["text", "file", "link", "group"].includes(node.type)) {
        warnings.add("Nonstandard node types may be unavailable in other apps.");
      }
      if (node.collapsed || node.mindmapCollapsed) warnings.add("Collapse state requires a compatible reader.");
    }
    if (graph.edges.some(edge => edge.fromFloating || edge.toFloating || edge.styleAttributes ||
      edge.fromPort !== undefined || edge.toPort !== undefined)) {
      warnings.add("Custom routing and connection ports require a compatible reader.");
    }
    if (graph["x-canvas-2d"]?.inkStrokes?.length) warnings.add("Ink is preserved as extension data and may not appear.");
    return { data: JSON.stringify(graph, null, "\t") + "\n", warnings: [...warnings], assets: [...assets] };
  }
}
