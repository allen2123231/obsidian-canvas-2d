import type { JsonCanvasDocument } from "./types";

/** IDs are arbitrary strings, including Object.prototype property names. */
export function storeCollapsedGroupMetadata(doc: JsonCanvasDocument, id: string, extras: Record<string, unknown>): void {
  if (Object.keys(extras).length === 0) return;
  const ext = doc["x-canvas-2d"] ??= { version: 1 };
  const metadata = ext.collapsedGroupMetadata ??= {};
  Object.defineProperty(metadata, id, { value: extras, writable: true, enumerable: true, configurable: true });
}

export function takeCollapsedGroupMetadata(doc: JsonCanvasDocument, id: string): Record<string, unknown> | undefined {
  const metadata = doc["x-canvas-2d"]?.collapsedGroupMetadata;
  if (!metadata || !Object.hasOwn(metadata, id)) return undefined;
  const extras = metadata[id];
  delete metadata[id];
  if (Object.keys(metadata).length === 0) delete doc["x-canvas-2d"]!.collapsedGroupMetadata;
  return extras;
}
