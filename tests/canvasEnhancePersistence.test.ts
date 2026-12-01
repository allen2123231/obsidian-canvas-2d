import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CanvasDataStore } from "../src/core/CanvasDataStore";
import { toggleGroupCollapse } from "../src/core/GraphEngine";
import type { CanvasGroupNode, JsonCanvasDocument } from "../src/core/types";

const fixture: JsonCanvasDocument = JSON.parse(readFileSync(new URL("./fixtures/edit-001.canvas", import.meta.url), "utf8"));

describe("Canvas Enhance disk format", () => {
  it("preserves native node stacking and edge array order through fold/save/reopen", () => {
    const disk: JsonCanvasDocument = {
      nodes: [
        { id: "child", type: "text", x: 40, y: 40, width: 160, height: 80, text: "child" },
        { id: "outside", type: "text", x: 300, y: 40, width: 160, height: 80, text: "overlap" },
        { id: "g", type: "group", x: 0, y: 0, width: 400, height: 200, collapsed: true },
        { id: "child2", type: "text", x: 40, y: 130, width: 100, height: 50, text: "child2" },
      ],
      edges: [
        { id: "internal", fromNode: "child", toNode: "child2" },
        { id: "external", fromNode: "child", toNode: "outside" },
      ], metadata: { version: "1.0-1.0" },
    };
    const store = CanvasDataStore.parse(JSON.stringify(disk));
    expect(JSON.parse(store.serialize())).toEqual(disk);
    expect(JSON.parse(CanvasDataStore.parse(store.serialize()).serialize())).toEqual(disk);
  });

  it.each(["__proto__", "constructor", "toString"])("preserves opaque collapse metadata for node ID %s through disk and graph transitions", id => {
    const doc = structuredClone(fixture);
    const group = doc.nodes[0] as CanvasGroupNode;
    group.id = id;
    group.collapsedData!.vendor = { keep: 42 };
    const reopened = CanvasDataStore.parse(new CanvasDataStore(doc).serialize());
    expect((reopened.getNodes()[0] as CanvasGroupNode).collapsedData?.vendor).toEqual({ keep: 42 });
    toggleGroupCollapse(reopened.getDocument(), id);
    const expanded = CanvasDataStore.parse(reopened.serialize());
    toggleGroupCollapse(expanded.getDocument(), id);
    expect((expanded.getNodes()[0] as CanvasGroupNode).collapsedData?.vendor).toEqual({ keep: 42 });
  });

  it("leaves partially overlapping and boundary-touching cards outside native collapsed groups", () => {
    const disk: JsonCanvasDocument = { nodes: [
      { id: "g", type: "group", x: 0, y: 0, width: 400, height: 200, collapsed: true },
      { id: "inside", type: "text", x: 20, y: 20, width: 100, height: 100, text: "inside" },
      { id: "overlap", type: "text", x: 340, y: 50, width: 100, height: 100, text: "overlap" },
      { id: "touch", type: "text", x: 0, y: 50, width: 100, height: 100, text: "touch" },
    ], edges: [], metadata: { version: "1.0-1.0" } };
    const store = CanvasDataStore.parse(JSON.stringify(disk));
    expect(store.getNodes().map(n => n.id)).toEqual(["g", "overlap", "touch"]);
    expect((store.getNodes()[0] as CanvasGroupNode).collapsedData!.nodes.map(n => n.id)).toEqual(["inside"]);
    expect(JSON.parse(store.serialize())).toEqual(disk);
  });

  it("uses original nested group bounds when folding an overlapping larger group", () => {
    const doc: JsonCanvasDocument = { nodes: [
      { id: "outer", type: "group", x: 0, y: 0, width: 600, height: 400, collapsed: true },
      { id: "inner", type: "group", x: 20, y: 300, width: 200, height: 180, collapsed: true },
      { id: "child", type: "text", x: 40, y: 350, width: 100, height: 80, text: "inner child" },
    ], edges: [], metadata: { version: "1.0-1.0" } };
    const store = CanvasDataStore.parse(JSON.stringify(doc));
    expect(store.getNodes().map(n => n.id)).toEqual(["outer", "inner"]);
    expect((store.getNodes()[0] as CanvasGroupNode).collapsedData!.nodes).toHaveLength(0);
    expect(JSON.parse(store.serialize())).toEqual(doc);
  });

  it("writes absolute children and all edges before Native Canvas imports them", () => {
    const store = new CanvasDataStore(structuredClone(fixture));
    const output = JSON.parse(store.serialize());
    expect(output.metadata.version).toBe("1.0-1.0");
    expect(output.nodes.map((n: { id: string }) => n.id).sort()).toEqual(["file", "group", "outside", "text"]);
    expect(output.nodes.find((n: { id: string }) => n.id === "group")).toMatchObject({ collapsed: true, height: 400 });
    expect(output.nodes[0]).not.toHaveProperty("collapsedData");
    expect(output.nodes.find((n: { id: string }) => n.id === "text")).toMatchObject({ x: 140, y: 150, vendor: ["child", 42] });
    expect(output.edges.map((e: { id: string }) => e.id).sort()).toEqual(["external", "internal"]);
    expect(output["x-canvas-2d"]).toEqual(fixture["x-canvas-2d"]);
    expect(store.getDocument()).toEqual(fixture);
  });

  it("reads native collapsed groups back into compact runtime coordinates without changing their saved meaning", () => {
    const output = new CanvasDataStore(structuredClone(fixture)).serialize();
    const reopened = CanvasDataStore.parse(output);
    expect(reopened.getNodes().map(n => n.id)).toEqual(["group", "outside"]);
    expect(reopened.getNodes()[0]).toMatchObject({ height: 64, collapsed: true, collapsedData: fixture.nodes[0].collapsedData });
    expect(JSON.parse(reopened.serialize())).toEqual(JSON.parse(output));
  });

  it("retains nested collapsed groups, extension metadata and opaque collapsedData fields", () => {
    const doc = structuredClone(fixture);
    const outer = doc.nodes[0] as CanvasGroupNode;
    outer.collapsedData!.future = { preserve: ["opaque", 1] };
    outer.collapsedData!.nodes.push({
      id: "nested", type: "group", x: 20, y: 200, width: 300, height: 64, collapsed: true,
      collapsedData: { originalHeight: 160, originalWidth: 300, nodes: [
        { id: "deep", type: "text", x: 10, y: 20, width: 120, height: 80, text: "深層", vendor: true },
      ], edges: [] },
    });
    const output = new CanvasDataStore(doc).serialize();
    const reopened = CanvasDataStore.parse(output);
    expect(reopened.getNodes()[0].collapsedData).toEqual(outer.collapsedData);
    expect(reopened.getDocument()["x-canvas-2d"]).toEqual(doc["x-canvas-2d"]);
    expect(JSON.parse(reopened.serialize())).toEqual(JSON.parse(output));
  });

  it("preserves existing metadata versions and avoids adding metadata to ordinary canvases", () => {
    const doc = structuredClone(fixture);
    doc.metadata = { version: "future-vendor-version", frontmatter: { tags: ["keep"] } };
    expect(JSON.parse(new CanvasDataStore(doc).serialize()).metadata).toEqual(doc.metadata);
    const plain = { nodes: [doc.nodes[1]], edges: [], custom: [1, 2] };
    expect(JSON.parse(new CanvasDataStore(plain).serialize())).toEqual(plain);
  });

  it("marks newly created collapse data without changing the runtime document or ink namespace", () => {
    const doc = structuredClone(fixture);
    delete doc.metadata;
    const disk = JSON.parse(new CanvasDataStore(doc).serialize());
    expect(disk.metadata).toEqual({ version: "1.0-1.0" });
    expect(doc).not.toHaveProperty("metadata");
    expect(disk["x-canvas-2d"]).toEqual(doc["x-canvas-2d"]);
  });

  it("retains opaque collapse metadata across expansion, save/reopen and recollapse", () => {
    const doc = structuredClone(fixture);
    const group = doc.nodes[0] as CanvasGroupNode;
    group.collapsedData!.future = { opaque: ["keep", 42] };
    toggleGroupCollapse(doc, "group");
    const reopened = CanvasDataStore.parse(new CanvasDataStore(doc).serialize());
    toggleGroupCollapse(reopened.getDocument(), "group");
    expect((reopened.getNodes()[0] as CanvasGroupNode).collapsedData?.future).toEqual({ opaque: ["keep", 42] });
  });
});
