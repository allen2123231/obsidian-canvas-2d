import { describe, expect, it } from "vitest";
import { Canvas2DRenderer, type RenderInteractionState } from "../src/render/Canvas2DRenderer";
import { computeGraphVisibility } from "../src/core/GraphEngine";
import type { JsonCanvasDocument } from "../src/core/types";

const doc: JsonCanvasDocument = {
  nodes: [
    { id: "a", type: "file", x: 0, y: 0, width: 240, height: 140, file: "A.md" },
    { id: "b", type: "file", x: 400, y: 0, width: 240, height: 140, file: "B.md" },
  ],
  edges: [{ id: "e", fromNode: "a", fromSide: "right", toNode: "b", toSide: "left" }],
};
const renderer = Object.create(Canvas2DRenderer.prototype) as Canvas2DRenderer;
const interaction: RenderInteractionState = {
  selectedNodeId: null, selectedEdgeId: "e", hoveredNodeId: null,
  hoveredWikilink: null, hoveredGroupToggleId: null, hoveredMindmapHandle: null,
};

describe("selected edge endpoint hit priority", () => {
  it.each([0.3, 0.6, 1])("grabs both endpoint centers and the card-side half of each handle at scale %s", scale => {
    const visibility = computeGraphVisibility(doc);
    for (const [x, end] of [[240, "from"], [400, "to"]] as const) {
      const insideCardX = x + (end === "from" ? -5 : 5) / scale;
      for (const hitX of [x, insideCardX]) {
        expect(renderer.hitTest(hitX, 70, doc, visibility, scale, 0.45, interaction))
          .toMatchObject({ type: "edge-endpoint", edge: { id: "e" }, end });
      }
    }
  });

  it("keeps ordinary card selection when the edge is unselected or hidden", () => {
    const visibility = computeGraphVisibility(doc);
    expect(renderer.hitTest(400, 70, doc, visibility, 1, 0.45, { ...interaction, selectedEdgeId: null }).type).toBe("file");
    visibility.hiddenEdgeIds.add("e");
    expect(renderer.hitTest(400, 70, doc, visibility, 1, 0.45, interaction).type).toBe("file");
  });
});
