import { describe, expect, it } from "vitest";
import {
  computeDocumentBounds,
  rectsIntersect,
  Viewport,
} from "../src/core/Viewport";
import type { CanvasNode } from "../src/core/types";

describe("Viewport", () => {
  it("converts between world and screen coordinates accurately", () => {
    const vp = new Viewport({ offsetX: 120, offsetY: -40, scale: 2 });
    const screen = vp.worldToScreen(50, 30);
    expect(screen).toEqual({ x: 220, y: 20 });

    const back = vp.screenToWorld(screen.x, screen.y);
    expect(back.x).toBeCloseTo(50, 6);
    expect(back.y).toBeCloseTo(30, 6);
  });

  it("keeps the world point under cursor anchored during zoomAt", () => {
    const vp = new Viewport({ offsetX: 100, offsetY: 50, scale: 1 });
    const cursorX = 400;
    const cursorY = 300;
    const before = vp.screenToWorld(cursorX, cursorY);

    const changed = vp.zoomAt(cursorX, cursorY, 2.25);
    expect(changed).toBe(true);
    expect(vp.scale).toBeCloseTo(2.25, 6);

    const after = vp.screenToWorld(cursorX, cursorY);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("computes document bounds and fits all nodes into viewport", () => {
    const nodes: CanvasNode[] = [
      { id: "a", type: "text", x: -100, y: 0, width: 300, height: 200, text: "A" },
      { id: "b", type: "text", x: 900, y: 600, width: 400, height: 200, text: "B" },
    ];
    const bounds = computeDocumentBounds(nodes);
    expect(bounds).toEqual({ x: -100, y: 0, width: 1400, height: 800 });

    const vp = new Viewport();
    vp.fitToBounds(bounds!, 1480, 900, 40);
    const vis = vp.getVisibleWorldRect(1480, 900);
    expect(rectsIntersect(vis, nodes[0])).toBe(true);
    expect(rectsIntersect(vis, nodes[1])).toBe(true);
  });

  it("culls off-screen rectangles cleanly", () => {
    const vp = new Viewport({ offsetX: 0, offsetY: 0, scale: 1 });
    const visible = vp.getVisibleWorldRect(800, 600, 0);

    expect(
      rectsIntersect(visible, { x: 100, y: 100, width: 200, height: 150 }),
    ).toBe(true);
    expect(
      rectsIntersect(visible, { x: 950, y: 100, width: 200, height: 150 }),
    ).toBe(false);
    expect(
      rectsIntersect(visible, { x: -400, y: 100, width: 200, height: 150 }),
    ).toBe(false);
  });
});
