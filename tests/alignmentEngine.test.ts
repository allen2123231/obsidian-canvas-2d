import { describe, expect, it } from "vitest";
import { alignRectangle, alignmentCandidates } from "../src/core/AlignmentEngine";
import { CanvasDataStore } from "../src/core/CanvasDataStore";
import { EditingSession } from "../src/core/EditingSession";
import type { JsonCanvasDocument } from "../src/core/types";

describe("drag alignment", () => {
  it("snaps matching edges and centers and emits transient world-space guides", () => {
    const result = alignRectangle({ x: 196, y: 97, width: 100, height: 100 },
      [{ x: 200, y: 100, width: 100, height: 100 }], 1);
    expect(result).toMatchObject({ x: 200, y: 100 });
    expect(result.guides.map(g => g.axis)).toEqual(["x", "y"]);
  });

  it("uses a six-screen-pixel threshold across zoom levels", () => {
    const rect = { x: 192, y: 400, width: 100, height: 100 };
    const targets = [{ x: 200, y: 0, width: 100, height: 100 }];
    expect(alignRectangle(rect, targets, .5).x).toBe(200);
    expect(alignRectangle(rect, targets, 2).x).toBe(192);
  });

  it("chooses the nearest alignment instead of the first candidate", () => {
    const result = alignRectangle({ x: 196, y: 400, width: 100, height: 100 },
      [{ x: 200, y: 0, width: 100, height: 100 }, { x: 197, y: 0, width: 100, height: 100 }], 1);
    expect(result.x).toBe(197);
  });

  it("does not snap to excluded or hidden nodes", () => {
    expect(alignmentCandidates([
      { id: "self", type: "text", x: 0, y: 0, width: 100, height: 100 },
      { id: "hidden", type: "text", x: 1, y: 1, width: 100, height: 100 },
    ], new Set(["self", "hidden"]))).toEqual([]);
  });

  it("keeps unsnapped pointer travel so a card can escape a guide", () => {
    const doc: JsonCanvasDocument = { nodes: [
      { id: "a", type: "text", x: 100, y: 400, width: 100, height: 100 },
      { id: "b", type: "text", x: 200, y: 0, width: 100, height: 100 },
    ], edges: [] };
    const session = new EditingSession(() => doc, () => {});
    session.beginMove("a");
    session.move(96, 0, 1);
    expect(doc.nodes[0].x).toBe(200);
    session.move(14, 0, 1);
    expect(doc.nodes[0].x).toBe(210);
    session.commit();
    session.undo(); expect(doc.nodes[0].x).toBe(100);
  });

  it("moves group members together, excludes them as snap targets, and supports bypass", () => {
    const store = new CanvasDataStore({ nodes: [
      { id: "g", type: "group", x: 0, y: 0, width: 300, height: 200 },
      { id: "child", type: "text", x: 20, y: 20, width: 100, height: 100 },
      { id: "target", type: "text", x: 400, y: 400, width: 100, height: 100 },
    ], edges: [] });
    const session = new EditingSession(() => store.getDocument(), () => {});
    const original = store.serialize();
    session.beginMove("g");
    session.move(96, 0, 1);
    expect(store.getNodes()[0].x).toBe(100);
    expect(store.getNodes()[1].x).toBe(120);
    session.move(1, 0, 1, true);
    expect(store.getNodes()[0].x).toBe(97);
    expect(store.getNodes()[1].x).toBe(117);
    session.cancel(); expect(store.serialize()).toBe(original);
  });

  it("ignores off-screen candidates at gesture start", () => {
    const doc: JsonCanvasDocument = { nodes: [
      { id: "a", type: "text", x: 100, y: 100, width: 100, height: 100 },
      { id: "offscreen", type: "text", x: 200, y: 10000, width: 100, height: 100 },
    ], edges: [] };
    const session = new EditingSession(() => doc, () => {});
    session.beginMove("a", new Set(), { x: 0, y: 0, width: 1000, height: 1000 });
    expect(session.move(96, 0, 1)).toEqual([]);
    expect(doc.nodes[0].x).toBe(196);
  });

  it("snaps active resize edges (se and nw) with guides and escapes cleanly past tolerance", () => {
    const doc: JsonCanvasDocument = { nodes: [
      { id: "a", type: "text", x: 100, y: 100, width: 160, height: 100 },
      { id: "ref", type: "text", x: 100, y: 260, width: 200, height: 100 },
    ], edges: [] };
    const session = new EditingSession(() => doc, () => {});

    // SE resize: right edge 260 + 36 = 296 -> snaps to ref right edge 300
    session.beginResize("a");
    const guidesSe = session.resizeCorner("a", "se", 36, 0, 1);
    expect(doc.nodes[0].width).toBe(200);
    expect(guidesSe).toEqual([{ axis: "x", position: 300, from: 100, to: 360 }]);

    // Pulling 12px further escapes cleanly to desired width (260 + 48 - 100 = 208)
    const escaped = session.resizeCorner("a", "se", 12, 0, 1);
    expect(doc.nodes[0].width).toBe(208);
    expect(escaped).toEqual([]);
    session.commit();

    // NW resize: moving left edge from 100 -> 146 snaps to ref left edge 100 when pulled back to 104
    doc.nodes[0].x = 140;
    doc.nodes[0].width = 160;
    session.beginResize("a");
    const guidesNw = session.resizeCorner("a", "nw", -36, 0, 1);
    expect(doc.nodes[0]).toMatchObject({ x: 100, width: 200 });
    expect(guidesNw).toHaveLength(1);
    session.commit();
  });
});
