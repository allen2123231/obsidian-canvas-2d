import { describe, expect, it } from "vitest";
import { CanvasDataStore } from "../src/core/CanvasDataStore";
import { EditingSession } from "../src/core/EditingSession";
import { toggleGroupCollapse } from "../src/core/GraphEngine";
import { editingHandles, getNodeShape } from "../src/input/editingHandles";
import type { JsonCanvasDocument } from "../src/core/types";

describe("V2 tablet interaction spec", () => {
  it("switches card shapes losslessly via styleAttributes.shape and locks file/link cards to default", () => {
    const store = CanvasDataStore.parse(JSON.stringify({
      nodes: [
        { id: "t1", type: "text", x: 0, y: 0, width: 240, height: 120, text: "Decision", customFlag: true },
        { id: "f1", type: "file", x: 300, y: 0, width: 240, height: 120, file: "notes.md" },
      ],
      edges: [],
    }));
    const session = new EditingSession(() => store.getDocument(), () => {});

    session.updateNode("t1", { shape: "diamond" });
    expect(getNodeShape(store.getNodes()[0])).toBe("diamond");
    expect(store.getNodes()[0].styleAttributes).toEqual({ shape: "diamond" });
    expect(store.getNodes()[0].customFlag).toBe(true);

    // File cards stay locked to rectangular default
    session.updateNode("f1", { shape: "diamond" });
    expect(getNodeShape(store.getNodes()[1])).toBe("default");
    expect(store.getNodes()[1].styleAttributes).toBeUndefined();

    // Resetting to default cleans up empty styleAttributes
    session.updateNode("t1", { shape: "default" });
    expect(store.getNodes()[0].styleAttributes).toBeUndefined();

    session.undo();
    expect(getNodeShape(store.getNodes()[0])).toBe("diamond");
  });

  it("duplicates cards with +24px offset preserving shape and color, and supports 4-corner resize", () => {
    const store = CanvasDataStore.parse(JSON.stringify({
      nodes: [
        { id: "a", type: "text", x: 100, y: 100, width: 200, height: 120, text: "Hello", color: "3", styleAttributes: { shape: "pill" } },
      ],
      edges: [],
    }));
    const session = new EditingSession(() => store.getDocument(), () => {});

    const copyId = session.duplicateNode("a");
    expect(copyId).toBeTruthy();
    const copy = store.getNodes().find(n => n.id === copyId)!;
    expect(copy).toMatchObject({ x: 124, y: 124, width: 200, height: 120, color: "3", styleAttributes: { shape: "pill" } });

    session.begin();
    session.resizeCorner("a", "nw", -20, -10);
    session.commit();
    expect(store.getNodes()[0]).toMatchObject({ x: 80, y: 90, width: 220, height: 130 });
  });

  it("spawns connected same-size card via Lark-style quickBranch and hides handles below 140px projected width", () => {
    const store = CanvasDataStore.parse(JSON.stringify({
      nodes: [
        { id: "a", type: "text", x: 0, y: 0, width: 200, height: 100, text: "Root", color: "5", styleAttributes: { shape: "database" } },
      ],
      edges: [],
    }));
    const session = new EditingSession(() => store.getDocument(), () => {});

    expect(editingHandles(store.getNodes()[0], 1)).toHaveLength(8); // 4 corners + 4 blue dots
    expect(editingHandles(store.getNodes()[0], 0.5)).toHaveLength(0); // 200 * 0.5 = 100 < 140px auto-hidden

    const newId = session.quickBranch("a", "right");
    expect(newId).toBeTruthy();
    const created = store.getNodes().find(n => n.id === newId)!;
    expect(created).toMatchObject({ x: 280, y: 0, width: 200, height: 100, color: "5", styleAttributes: { shape: "database" } });
    expect(store.getDocument().edges).toHaveLength(1);
    expect(store.getDocument().edges[0]).toMatchObject({ fromNode: "a", fromSide: "right", toNode: newId, toSide: "left", toEnd: "arrow" });
  });

  it("supports edge label/arrow/color editing, reconnecting, and reversible removal", () => {
    const store = CanvasDataStore.parse(JSON.stringify({
      nodes: [
        { id: "a", type: "text", x: 0, y: 0, width: 200, height: 100, text: "A" },
        { id: "b", type: "text", x: 400, y: 0, width: 200, height: 100, text: "B" },
        { id: "c", type: "text", x: 400, y: 240, width: 200, height: 100, text: "C" },
      ],
      edges: [{ id: "e1", fromNode: "a", fromSide: "right", toNode: "b", toSide: "left", toEnd: "arrow" }],
    }));
    const session = new EditingSession(() => store.getDocument(), () => {});

    session.updateEdge("e1", { label: "實測驗證", fromEnd: "arrow", color: "3" });
    expect(store.getDocument().edges[0]).toMatchObject({ label: "實測驗證", fromEnd: "arrow", toEnd: "arrow", color: "3" });

    session.reconnectEdge("e1", "to", "c");
    expect(store.getDocument().edges[0].toNode).toBe("c");

    session.removeEdge("e1");
    expect(store.getDocument().edges).toHaveLength(0);

    session.undo();
    expect(store.getDocument().edges).toHaveLength(1);
  });

  it("pushes overlapping groups aside on expand with 24px gap and pulls them back on collapse unless manually moved", () => {
    const doc: JsonCanvasDocument = {
      nodes: [
        {
          id: "g1",
          type: "group",
          x: 0,
          y: 0,
          width: 400,
          height: 64,
          label: "Top Group",
          collapsed: true,
          collapsedData: { nodes: [], edges: [], originalHeight: 260 },
        },
        { id: "g2", type: "group", x: 0, y: 88, width: 400, height: 180, label: "Below Group" },
        { id: "c2", type: "text", x: 20, y: 110, width: 160, height: 80, text: "Member" },
      ],
      edges: [],
    };

    // Expand g1 (height 64 -> 260) should push g2 + member c2 down so g2.y = 260 + 24 = 284
    toggleGroupCollapse(doc, "g1");
    const g2 = doc.nodes.find(n => n.id === "g2")!;
    const c2 = doc.nodes.find(n => n.id === "c2")!;
    expect(g2.y).toBe(284);
    expect(c2.y).toBe(306);

    // Collapse g1 should pull g2 + c2 right back to original tight position (y = 88)
    toggleGroupCollapse(doc, "g1");
    expect(g2.y).toBe(88);
    expect(c2.y).toBe(110);

    // Expand again, then manually move g2 -> subsequent collapse must NOT pull g2 back
    toggleGroupCollapse(doc, "g1");
    expect(g2.y).toBe(284);
    g2.y = 400;
    toggleGroupCollapse(doc, "g1");
    expect(g2.y).toBe(400);
  });

  it("supports batch move, batch color, and batch delete with single-step undo", () => {
    const store = CanvasDataStore.parse(JSON.stringify({
      nodes: [
        { id: "n1", type: "text", x: 0, y: 0, width: 160, height: 80, text: "One" },
        { id: "n2", type: "text", x: 220, y: 0, width: 160, height: 80, text: "Two" },
        { id: "n3", type: "text", x: 600, y: 0, width: 160, height: 80, text: "Stay" },
      ],
      edges: [{ id: "e1", fromNode: "n1", toNode: "n3" }],
    }));
    const session = new EditingSession(() => store.getDocument(), () => {});

    session.beginMoveMany(["n1", "n2"]);
    session.move(40, 25, 1, true);
    session.commit();
    expect(store.getNodes().find(n => n.id === "n1")).toMatchObject({ x: 40, y: 25 });
    expect(store.getNodes().find(n => n.id === "n2")).toMatchObject({ x: 260, y: 25 });

    session.updateNodesColor(["n1", "n2"], "5");
    expect(store.getNodes().find(n => n.id === "n1")?.color).toBe("5");
    expect(store.getNodes().find(n => n.id === "n2")?.color).toBe("5");

    session.removeNodes(["n1", "n2"]);
    expect(store.getNodes().map(n => n.id)).toEqual(["n3"]);
    expect(store.getDocument().edges).toHaveLength(0);

    session.undo();
    expect(store.getNodes().map(n => n.id)).toEqual(["n1", "n2", "n3"]);
    expect(store.getDocument().edges).toHaveLength(1);
  });
});
