import { describe, expect, it } from "vitest";
import {
  COLLAPSED_GROUP_HEIGHT,
  collectMindmapSubtree,
  computeGraphVisibility,
  toggleGroupCollapse,
  toggleMindmapCollapse,
} from "../src/core/GraphEngine";
import type { CanvasGroupNode, JsonCanvasDocument } from "../src/core/types";

function makeSampleDoc(): JsonCanvasDocument {
  return {
    nodes: [
      {
        id: "grp1",
        type: "group",
        x: 100,
        y: 100,
        width: 500,
        height: 400,
        label: "Group A",
      },
      {
        id: "n1",
        type: "text",
        x: 140,
        y: 150,
        width: 200,
        height: 100,
        text: "Child 1",
      },
      {
        id: "n2",
        type: "text",
        x: 140,
        y: 300,
        width: 200,
        height: 100,
        text: "Child 2",
      },
      {
        id: "outside",
        type: "text",
        x: 800,
        y: 150,
        width: 200,
        height: 100,
        text: "Outside",
      },
    ],
    edges: [
      { id: "e_in", fromNode: "n1", fromSide: "bottom", toNode: "n2", toSide: "top" },
      { id: "e_out", fromNode: "n1", fromSide: "right", toNode: "outside", toSide: "left" },
    ],
  };
}

describe("GraphEngine", () => {
  it("collapses and expands a group with relative coordinates matching canvas-enhance ADR-006", () => {
    const doc = makeSampleDoc();
    const collapseRes = toggleGroupCollapse(doc, "grp1");

    expect(collapseRes?.action).toBe("collapse");
    expect(collapseRes?.childCount).toBe(2);
    expect(doc.nodes.map((n) => n.id)).toEqual(["grp1", "outside"]);
    expect(doc.edges.map((e) => e.id)).toEqual(["e_out"]);

    const grp = doc.nodes[0] as CanvasGroupNode;
    expect(grp.collapsed).toBe(true);
    expect(grp.height).toBe(COLLAPSED_GROUP_HEIGHT);
    expect(grp.collapsedData?.nodes).toHaveLength(2);
    // Relative coords: (140 - 100, 150 - 100) = (40, 50)
    expect(grp.collapsedData?.nodes[0].x).toBe(40);
    expect(grp.collapsedData?.nodes[0].y).toBe(50);

    // Move collapsed group before expanding to verify relative offset restoration
    grp.x = 200;
    grp.y = 250;

    const expandRes = toggleGroupCollapse(doc, "grp1");
    expect(expandRes?.action).toBe("expand");
    expect(expandRes?.childCount).toBe(2);
    expect(grp.collapsed).toBeUndefined();
    expect(grp.collapsedData).toBeUndefined();
    expect(grp.height).toBe(400);

    const restoredN1 = doc.nodes.find((n) => n.id === "n1")!;
    expect(restoredN1.x).toBe(240);
    expect(restoredN1.y).toBe(300);
    expect(doc.edges.map((e) => e.id).sort()).toEqual(["e_in", "e_out"]);
  });

  it("handles cycle-safe 4-direction mindmap subtree collapse and expand", () => {
    const doc: JsonCanvasDocument = {
      nodes: [
        { id: "root", type: "text", x: 0, y: 0, width: 180, height: 80, text: "Root" },
        { id: "r1", type: "text", x: 300, y: 0, width: 180, height: 80, text: "Right 1" },
        { id: "r2", type: "text", x: 600, y: 0, width: 180, height: 80, text: "Right 2" },
        { id: "b1", type: "text", x: 0, y: 200, width: 180, height: 80, text: "Bottom 1" },
      ],
      edges: [
        { id: "e1", fromNode: "root", fromSide: "right", toNode: "r1", toSide: "left" },
        { id: "e2", fromNode: "r1", fromSide: "right", toNode: "r2", toSide: "left" },
        // Cycle back to r1 and root!
        { id: "e_cycle", fromNode: "r2", fromSide: "top", toNode: "root", toSide: "top" },
        { id: "e3", fromNode: "root", fromSide: "bottom", toNode: "b1", toSide: "top" },
      ],
    };

    const subRight = collectMindmapSubtree(doc, "root", "right");
    expect(Array.from(subRight.nodeIds).sort()).toEqual(["r1", "r2"]);

    const collapseRes = toggleMindmapCollapse(doc, "root", "right");
    expect(collapseRes?.action).toBe("collapse");
    expect(doc.nodes[0].mindmapCollapsed).toEqual(["right"]);

    const vis = computeGraphVisibility(doc);
    expect(vis.hiddenNodeIds.has("r1")).toBe(true);
    expect(vis.hiddenNodeIds.has("r2")).toBe(true);
    expect(vis.hiddenNodeIds.has("b1")).toBe(false);
    expect(vis.hiddenEdgeIds.has("e1")).toBe(true);
    expect(vis.hiddenEdgeIds.has("e3")).toBe(false);

    const rightHandle = vis.mindmapHandles.find(
      (h) => h.nodeId === "root" && h.side === "right",
    );
    expect(rightHandle?.collapsed).toBe(true);
    expect(rightHandle?.subtreeCount).toBe(2);

    // Expanding removes mindmapCollapsed cleanly
    const expandRes = toggleMindmapCollapse(doc, "root", "right");
    expect(expandRes?.action).toBe("expand");
    expect(doc.nodes[0].mindmapCollapsed).toBeUndefined();
  });
});
