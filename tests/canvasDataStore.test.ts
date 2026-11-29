import { describe, expect, it } from "vitest";
import { CanvasDataStore } from "../src/core/CanvasDataStore";

describe("CanvasDataStore", () => {
  it("parses empty content into a valid empty JSON Canvas document", () => {
    const store = CanvasDataStore.parse("   ");
    expect(store.getNodes()).toEqual([]);
    expect(store.getEdges()).toEqual([]);
  });

  it("preserves unknown fields, CJK text, and reserved x-canvas-2d ink data losslessly", () => {
    const input = {
      nodes: [
        {
          id: "n1",
          type: "text",
          x: 100,
          y: 200,
          width: 320,
          height: 180,
          text: "# 開發脈絡\n→ [[控制面與更新改善報告]]",
          color: "4",
          unknownPluginFlag: { collapsed: true },
        },
      ],
      edges: [
        {
          id: "e1",
          fromNode: "n1",
          fromSide: "right",
          toNode: "n2",
          toSide: "left",
          label: "指導實作",
          customEdgeMeta: 42,
        },
      ],
      "x-canvas-2d": {
        version: 1,
        inkStrokes: [
          {
            id: "s1",
            tool: "pen",
            color: "#88C0D0",
            size: 3,
            opacity: 1,
            createdAt: 1732800000000,
            points: [{ x: 10, y: 20, pressure: 0.65 }],
          },
        ],
      },
      extraTopLevelField: "keep-me",
    };

    const store = CanvasDataStore.parse(JSON.stringify(input));
    const roundTripped = JSON.parse(store.serialize());

    expect(roundTripped).toEqual(input);
  });

  it("throws on non-object root JSON", () => {
    expect(() => CanvasDataStore.parse("[]")).toThrow(/Invalid JSON Canvas/);
  });
});
