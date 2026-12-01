import { describe, expect, it, vi } from "vitest";
import { Canvas2DRenderer } from "../src/render/Canvas2DRenderer";
import { DEFAULT_NORD_PALETTE } from "../src/render/ThemePalette";
import type { CanvasTextNode } from "../src/core/types";

describe("Overview status indicator", () => {
  it.each(["🟢", "🔵", "🟣", "🟡", "⚪", "🎯"])("does not duplicate the %s title marker", emoji => {
    expect(renderTitle(`  ${emoji} Milestone`, "#88C0D0").arc).not.toHaveBeenCalled();
  });
  it("keeps the status dot for a colored card with an unmarked title", () => {
    expect(renderTitle("Milestone", "#88C0D0").arc).toHaveBeenCalledOnce();
  });
  it("does not add a dot to an uncolored card", () => {
    expect(renderTitle("Milestone", null).arc).not.toHaveBeenCalled();
  });
});

function renderTitle(title: string, accent: string | null) {
  const ctx = { measureText: () => ({ width: 80 }), fillText: vi.fn(), arc: vi.fn(), beginPath: vi.fn(), fill: vi.fn() };
  const renderer = Object.create(Canvas2DRenderer.prototype);
  renderer.palette = DEFAULT_NORD_PALETTE;
  renderer.getTextLayout = () => ({ title });
  const node: CanvasTextNode = { id: "a", type: "text", text: title, x: 0, y: 0, width: 300, height: 100 };
  renderer.drawTextCardContent(ctx, node, "overview", accent, null);
  return ctx;
}
