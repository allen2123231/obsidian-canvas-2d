import { describe, expect, it } from "vitest";
import { CanvasDataStore } from "../src/core/CanvasDataStore";
import { EditingSession } from "../src/core/EditingSession";
import { toggleGroupCollapse } from "../src/core/GraphEngine";
import type { JsonCanvasDocument } from "../src/core/types";

function fixture() {
  const store = new CanvasDataStore({
    metadata: { vendor: ["preserve", 42] },
    "x-canvas-2d": { version: 1, inkStrokes: [], future: { opaque: true } },
    nodes: [
      { id: "g", type: "group", x: 0, y: 0, width: 600, height: 400, custom: { a: 1 } },
      { id: "a", type: "text", x: 50, y: 50, width: 200, height: 100, text: "🟢 hello", custom: [1, 2] },
      { id: "b", type: "text", x: 900, y: 0, width: 200, height: 100, text: "outside" },
    ],
    edges: [{ id: "e", fromNode: "a", toNode: "b", extra: { path: "custom" } }],
  });
  const session = new EditingSession(() => store.getDocument(), () => {});
  return { store, session, doc: store.getDocument() };
}

describe("editing gestures and lossless history", () => {
  it("edits content/color without replacing unknown fields and supports undo", () => {
    const { session, store, doc } = fixture();
    const original = store.serialize();
    session.updateNode("a", { text: "修改卡片", color: "5", label: "ignore wrong field" });
    expect(doc.nodes[1]).toMatchObject({ text: "修改卡片", color: "5", custom: [1, 2] });
    expect(doc.nodes[1].label).toBeUndefined();
    session.undo(); expect(store.serialize()).toBe(original);
    session.redo(); expect(doc.nodes[1].text).toBe("修改卡片");
    session.updateNode("a", { color: null });
    expect(doc.nodes[1]).not.toHaveProperty("color");
  });

  it("deletes a card and its incident edges in a single reversible transaction", () => {
    const { session, store, doc } = fixture();
    const original = store.serialize();
    session.removeNode("a");
    expect(doc.nodes.some(n => n.id === "a")).toBe(false);
    expect(doc.edges).toEqual([]);
    session.undo(); expect(store.serialize()).toBe(original);
    expect(session.canUndo).toBe(false);
  });

  it("removes only a collapsed group frame, retaining children and their external edges", () => {
    const { session, store, doc } = fixture();
    toggleGroupCollapse(doc, "g");
    const original = store.serialize();
    session.removeNode("g");
    expect(doc.nodes.some(n => n.id === "g")).toBe(false);
    expect(doc.nodes.find(n => n.id === "a")).toMatchObject({ x: 50, y: 50, custom: [1, 2] });
    expect(doc.edges[0]).toMatchObject({ fromNode: "a", toNode: "b", extra: { path: "custom" } });
    session.undo(); expect(store.serialize()).toBe(original);
  });

  it("edits group/file/link properties through their native JSON Canvas fields", () => {
    const { session, doc } = fixture();
    session.updateNode("g", { label: "群組名稱" });
    expect(doc.nodes[0].label).toBe("群組名稱");
    const file = session.add("file", 0, 0, "old.md");
    session.updateNode(file, { file: "notes/中文.md" });
    expect(doc.nodes.find(n => n.id === file)?.file).toBe("notes/中文.md");
    doc.nodes.push({ id: "link", type: "link", url: "https://old.example", x: 0, y: 0, width: 300, height: 200, vendor: 42 });
    session.updateNode("link", { url: "https://new.example" });
    expect(doc.nodes.find(n => n.id === "link")).toMatchObject({ url: "https://new.example", vendor: 42 });
  });

  it("moves group members once and undoes the complete gesture without dropping unknown fields", () => {
    const { store, session, doc } = fixture();
    const original = store.serialize();
    session.beginMove("g");
    session.move(10, 20);
    session.move(5, 6);
    session.commit();
    expect(doc.nodes.map(n => [n.x, n.y])).toEqual([[15, 26], [65, 76], [900, 0]]);
    const moved = store.serialize();
    session.undo();
    expect(store.serialize()).toBe(original);
    expect(session.canUndo).toBe(false);
    session.redo();
    expect(store.serialize()).toBe(moved);
  });

  it("moves collapsed groups without changing child relative coordinates, then expands at the new location", () => {
    const { session, doc } = fixture();
    toggleGroupCollapse(doc, "g");
    const collapsed = JSON.stringify(doc.nodes[0].collapsedData);
    session.beginMove("g");
    session.move(100, 200);
    session.commit();
    expect(JSON.stringify(doc.nodes[0].collapsedData)).toBe(collapsed);
    toggleGroupCollapse(doc, "g");
    expect(doc.nodes.find(n => n.id === "a")).toMatchObject({ x: 150, y: 250, custom: [1, 2] });
    expect(doc.edges[0].extra).toEqual({ path: "custom" });
  });

  it("cancels an interrupted resize and clamps tiny dimensions", () => {
    const { store, session, doc } = fixture();
    const original = store.serialize();
    session.begin();
    session.resize("a", -1000, -1000);
    expect(doc.nodes[1]).toMatchObject({ width: 120, height: 80 });
    session.cancel();
    expect(store.serialize()).toBe(original);
    expect(session.canUndo).toBe(false);
  });

  it("branches history only on a real change and clears history at a file boundary", () => {
    const { session } = fixture();
    session.add("text", 0, 0);
    session.undo();
    session.begin(); session.commit();
    expect(session.canRedo).toBe(true);
    session.add("file", 0, 0, "notes/中文.md");
    expect(session.canRedo).toBe(false);
    session.reset();
    expect(session.canUndo).toBe(false);
    expect(session.canRedo).toBe(false);
  });

  it("creates valid edges and undo/redo retains existing vendor edge properties", () => {
    const { store, session, doc } = fixture();
    const original = store.serialize();
    session.connect("a", "a");
    session.connect("missing", "b");
    expect(session.canUndo).toBe(false);
    session.connect("a", "b");
    expect(doc.edges[1]).toMatchObject({ fromNode: "a", fromSide: "bottom", toNode: "b", toSide: "left", toEnd: "arrow" });
    const connected = store.serialize();
    session.undo(); expect(store.serialize()).toBe(original);
    session.redo(); expect(store.serialize()).toBe(connected);
  });

  it("groups multiple text inputs into one undo and preserves ink telemetry", () => {
    const { store, session, doc } = fixture();
    doc["x-canvas-2d"]!.inkStrokes = [{ id: "ink", tool: "pen", color: "#88C0D0", size: 2,
      opacity: 1, createdAt: 1, points: [{ x: 10, y: 20, pressure: .75, tiltX: 30 }] }];
    const original = store.serialize();
    session.begin();
    doc.nodes[1].text = "first";
    doc.nodes[1].text = "最後";
    session.commit();
    const edited = store.serialize();
    session.undo(); expect(store.serialize()).toBe(original);
    session.redo(); expect(store.serialize()).toBe(edited);
  });

  it("bounds history to 100 operations", () => {
    const doc: JsonCanvasDocument = { nodes: [], edges: [] };
    const session = new EditingSession(() => doc, () => {});
    for (let i = 0; i < 105; i++) session.add("text", i, i);
    for (let i = 0; i < 110; i++) session.undo();
    expect(doc.nodes).toHaveLength(5);
  });
});
