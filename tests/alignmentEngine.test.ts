import { describe, expect, it } from "vitest";
import { alignRectangle, alignResizeRectangle, alignmentCandidates } from "../src/core/AlignmentEngine";
import { CanvasDataStore } from "../src/core/CanvasDataStore";
import { EditingSession } from "../src/core/EditingSession";
import type { JsonCanvasDocument } from "../src/core/types";

describe("drag alignment", () => {
  it("snaps matching edges and centers and emits transient world-space guides", () => {
    const result = alignRectangle({ x: 196, y: 97, width: 100, height: 100 },
      [{ x: 200, y: 100, width: 100, height: 100 }], 1);
    expect(result).toMatchObject({ x: 200, y: 100 });
    expect(result.guides.filter(g => g.axis === "x").map(g => g.position)).toEqual([200, 300]);
    expect(result.guides.filter(g => g.axis === "y").map(g => g.position)).toEqual([100, 200]);
  });

  it.each([0.3, 0.6, 1])("shows both top and bottom guides for same-height cards at scale %s", scale => {
    const result = alignRectangle({ x: 0, y: 104, width: 160, height: 100 },
      [{ x: 400, y: 100, width: 240, height: 100 }], scale);
    expect(result.y).toBe(100);
    expect(result.guides.filter(g => g.axis === "y").map(g => g.position)).toEqual([100, 200]);
  });

  it.each(["nw", "ne", "sw", "se"] as const)("snaps to equal height across offset cards and reports the pair when resizing %s", corner => {
    const top = corner.startsWith("n");
    const result = alignResizeRectangle({ x: 0, y: top ? 104 : 100, width: 160, height: 196 }, corner,
      [{ x: 400, y: 500, width: 240, height: 200 }], 1, 120, 80);
    expect(result.height).toBe(200);
    expect(result.y).toBe(100);
    expect(result.guides).toContainEqual({ axis: "x", position: 160, from: 100, to: 300,
      kind: "equal-height", match: { position: 640, from: 500, to: 700 } });
  });

  it.each(["nw", "ne", "sw", "se"] as const)("snaps to equal width across offset cards and reports horizontal brackets when resizing %s", corner => {
    const left = corner.endsWith("w");
    const result = alignResizeRectangle({ x: left ? 104 : 100, y: 100, width: 196, height: 160 }, corner,
      [{ x: 700, y: 500, width: 200, height: 240 }], 1, 120, 80);
    expect(result.width).toBe(200);
    expect(result.x).toBe(100);
    expect(result.guides).toContainEqual({ axis: "y", position: 260, from: 100, to: 300,
      kind: "equal-width", match: { position: 740, from: 700, to: 900 } });
  });

  it.each([0.3, 0.6, 1])("shows both left and right guides for same-width cards at scale %s", scale => {
    const result = alignRectangle({ x: 104, y: 0, width: 200, height: 100 },
      [{ x: 100, y: 400, width: 200, height: 160 }], scale);
    expect(result.x).toBe(100);
    expect(result.guides.filter(g => g.axis === "x").map(g => g.position)).toEqual([100, 300]);
  });

  it("escapes equal-width snapping and honors bypass without losing gesture undo", () => {
    const doc: JsonCanvasDocument = { nodes: [
      { id: "a", type: "text", x: 100, y: 0, width: 180, height: 160 },
      { id: "b", type: "text", x: 700, y: 500, width: 200, height: 240 },
    ], edges: [] };
    const session = new EditingSession(() => doc, () => {});
    session.beginResize("a");
    expect(session.resizeCorner("a", "se", 16, 0, 1).some(g => g.kind === "equal-width")).toBe(true);
    expect(doc.nodes[0].width).toBe(200);
    expect(session.resizeCorner("a", "se", 14, 0, 1)).toEqual([]);
    expect(doc.nodes[0].width).toBe(210);
    expect(session.resizeCorner("a", "se", -14, 0, 1, true)).toEqual([]);
    expect(doc.nodes[0].width).toBe(196);
    session.commit();session.undo();expect(doc.nodes[0].width).toBe(180);
  });

  it("escapes equal-height resize snapping, honors bypass and records one undo", () => {
    const doc: JsonCanvasDocument = { nodes: [
      { id: "a", type: "text", x: 0, y: 100, width: 160, height: 180 },
      { id: "b", type: "text", x: 400, y: 500, width: 240, height: 200 },
    ], edges: [] };
    const session = new EditingSession(() => doc, () => {});
    session.beginResize("a");
    expect(session.resizeCorner("a", "se", 0, 16, 1).some(g => g.kind === "equal-height")).toBe(true);
    expect(doc.nodes[0].height).toBe(200);
    expect(session.resizeCorner("a", "se", 0, 14, 1)).toEqual([]);
    expect(doc.nodes[0].height).toBe(210);
    expect(session.resizeCorner("a", "se", 0, -14, 1, true)).toEqual([]);
    expect(doc.nodes[0].height).toBe(196);
    session.commit();session.undo();expect(doc.nodes[0].height).toBe(180);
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
    expect(guidesSe.filter(g => !g.kind)).toEqual([
      { axis: "x", position: 100, from: 100, to: 360 },
      { axis: "x", position: 300, from: 100, to: 360 },
    ]);
    expect(guidesSe.some(g => g.kind === "equal-height")).toBe(true);

    // Pulling 12px further escapes cleanly to desired width (260 + 48 - 100 = 208)
    const escaped = session.resizeCorner("a", "se", 12, 0, 1);
    expect(doc.nodes[0].width).toBe(208);
    expect(escaped.filter(g => !g.kind)).toEqual([]);
    session.commit();

    // NW resize: moving left edge from 100 -> 146 snaps to ref left edge 100 when pulled back to 104
    doc.nodes[0].x = 140;
    doc.nodes[0].width = 160;
    session.beginResize("a");
    const guidesNw = session.resizeCorner("a", "nw", -36, 0, 1);
    expect(doc.nodes[0]).toMatchObject({ x: 100, width: 200 });
    expect(guidesNw.filter(g => !g.kind).map(g => g.position)).toEqual([100, 300]);
    session.commit();
  });
});
