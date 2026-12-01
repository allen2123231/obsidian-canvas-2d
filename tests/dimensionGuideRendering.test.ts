import { describe, expect, it, vi } from "vitest";
import { Canvas2DRenderer } from "../src/render/Canvas2DRenderer";
import { DEFAULT_NORD_PALETTE } from "../src/render/ThemePalette";
import type { AlignmentGuide } from "../src/core/AlignmentEngine";

function render(kind: "equal-width" | "equal-height", value: number, scale: number) {
  const ctx = {
    save: vi.fn(), restore: vi.fn(), setLineDash: vi.fn(), beginPath: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arcTo: vi.fn(), closePath: vi.fn(),
    fill: vi.fn(), fillText: vi.fn(), measureText: () => ({ width: 30 / scale }), font: "",
  };
  const renderer = Object.create(Canvas2DRenderer.prototype);
  renderer.palette = DEFAULT_NORD_PALETTE;
  const guide: AlignmentGuide = { kind, axis: kind === "equal-width" ? "y" : "x",
    position: 100, from: 20, to: 20 + value,
    match: { position: 500, from: 300, to: 300 + value } };
  renderer.drawAlignmentGuides(ctx, [guide], scale);
  return ctx;
}

describe("numeric dimension guides", () => {
  for (const kind of ["equal-width", "equal-height"] as const) {
    it.each([0.3, 0.6, 1])(`renders ${kind} as a number on both cards at scale %s`, scale => {
      const ctx = render(kind, 200.54, scale);
      expect(ctx.fillText.mock.calls.map(args => args[0])).toEqual(["200.5", "200.5"]);
      const pixels = Number(ctx.font.match(/([\d.]+)px/)?.[1]);
      expect(pixels * scale).toBeCloseTo(11);
      const start = ctx.moveTo.mock.calls[0];
      const end = ctx.lineTo.mock.calls[0];
      expect(kind === "equal-width" ? start[1] === end[1] : start[0] === end[0]).toBe(true);
    });
  }
  it("omits trailing decimal zeros and prefixes", () => {
    expect(render("equal-width", 200, 1).fillText.mock.calls.map(args => args[0])).toEqual(["200", "200"]);
  });
});
