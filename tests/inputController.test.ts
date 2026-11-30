import { describe, expect, it, vi } from "vitest";
import { InputController, type InputCallbacks } from "../src/input/InputController";
import { EditingSession } from "../src/core/EditingSession";
import { computeGraphVisibility } from "../src/core/GraphEngine";
import { Viewport } from "../src/core/Viewport";
import type { Canvas2DRenderer } from "../src/render/Canvas2DRenderer";
import { ReservedInkLayer } from "../src/render/InkLayer";
import type { JsonCanvasDocument } from "../src/core/types";

function harness() {
  const doc: JsonCanvasDocument = { nodes: [
    { id: "a", type: "text", x: 20, y: 20, width: 200, height: 100, text: "hello" },
    { id: "b", type: "text", x: 400, y: 20, width: 200, height: 100, text: "target" },
  ], edges: [] };
  const viewport = new Viewport();
  const listeners = new Map<string, EventListener>();
  const canvas = { addEventListener: (type: string, listener: EventListener) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type), setPointerCapture: () => {}, style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLCanvasElement;
  const renderer = { markDirty: vi.fn(), hitTest: (x: number, y: number) => {
    const node = doc.nodes.find(n => x >= n.x && x <= n.x + n.width && y >= n.y && y <= n.y + n.height);
    if (node?.type === "file") return { type: "file", node, file: node.file };
    if (node?.type === "link") return { type: "link", node, url: node.url };
    return node ? { type: "node", node } : { type: "background" };
  } } as unknown as Canvas2DRenderer;
  const session = new EditingSession(() => doc, () => {});
  const callbacks: InputCallbacks = {
    getDocument: () => doc, getVisibility: () => computeGraphVisibility(doc),
    getLodOverviewThreshold: () => .45, isInkDrawingMode: () => false,
    onToggleGroupCollapse: vi.fn(), onToggleMindmapCollapse: vi.fn(), onOpenWikilink: vi.fn(),
    onOpenFile: vi.fn(), onOpenExternalUrl: vi.fn(), onFitToView: vi.fn(), onBeforeGesture: vi.fn(),
    onBeginEdit: (id, mode) => mode === "move" ? session.beginMove(id) : session.begin(),
    onEditDelta: (id, mode, dx, dy, bypass) => {
      if (mode === "move") input.interaction.alignmentGuides = session.move(dx, dy, viewport.scale, bypass);
      else session.resize(id, dx, dy);
    },
    onEndEdit: cancel => cancel ? session.cancel() : session.commit(), onEditText: vi.fn(),
    onConnect: (from, to) => session.connect(from, to), onPenContext: vi.fn(),
  };
  const input = new InputController(canvas, viewport, renderer, new ReservedInkLayer(), callbacks);
  const event = (type: string, x: number, y: number, id = 1, pointerType = "touch", extra = {}) => {
    listeners.get(type)?.({ type, clientX: x, clientY: y, pointerId: id, pointerType, button: 0, buttons: 1, ...extra } as unknown as Event);
  };
  return { input, doc, session, viewport, event, callbacks };
}

describe("editing pointer routing", () => {
  it.each(["file", "link"])("selects a %s card before opening it so touch users can edit", type => {
    const { input, event, doc, callbacks } = harness();
    doc.nodes[0] = { ...doc.nodes[0], type, file: "note.md", url: "https://example.com" };
    event("pointerdown", 50, 50); event("pointerup", 50, 50);
    expect(input.interaction.selectedNodeId).toBe("a");
    expect(callbacks.onOpenFile).not.toHaveBeenCalled();
    expect(callbacks.onOpenExternalUrl).not.toHaveBeenCalled();
    event("pointerdown", 50, 50); event("pointerup", 50, 50);
    if (type === "file") expect(callbacks.onOpenFile).toHaveBeenCalledWith("note.md", undefined);
    else expect(callbacks.onOpenExternalUrl).toHaveBeenCalledWith("https://example.com");
  });
  it("shows guides during drag and clears them on cancellation", () => {
    const { input, event, doc } = harness();
    input.interaction.selectedNodeId = "a";
    event("pointerdown", 50, 50);
    event("pointermove", 224, 50);
    expect(doc.nodes[0].x).toBe(200); // right edge meets target left edge at 400
    expect(input.interaction.alignmentGuides?.length).toBeGreaterThan(0);
    event("pointercancel", 224, 50);
    expect(input.interaction.alignmentGuides).toEqual([]);
    expect(doc.nodes[0].x).toBe(20);
  });

  it("moves selected cards in world coordinates and records only one operation", () => {
    const { input, event, doc, session, viewport } = harness();
    input.interaction.selectedNodeId = "a";
    viewport.scale = 2;
    event("pointerdown", 80, 80);
    event("pointermove", 120, 100);
    event("pointermove", 140, 120);
    event("pointerup", 140, 120);
    expect(doc.nodes[0]).toMatchObject({ x: 50, y: 40 });
    expect(viewport.offsetX).toBe(0);
    session.undo();
    expect(doc.nodes[0]).toMatchObject({ x: 20, y: 20 });
    expect(session.canUndo).toBe(false);
  });

  it("pans safely when touch slides across an unselected card (UX-001 #1)", () => {
    const { event, doc, viewport } = harness();
    event("pointerdown", 50, 50);
    event("pointermove", 110, 80);
    event("pointerup", 110, 80);
    expect(doc.nodes[0]).toMatchObject({ x: 20, y: 20 });
    expect(viewport.offsetX).toBe(60);
    expect(viewport.offsetY).toBe(30);
  });

  it("arms drag after 180ms touch long-press on an unselected card (UX-001 #1)", () => {
    vi.useFakeTimers();
    try {
      const { input, event, doc } = harness();
      event("pointerdown", 50, 50);
      vi.advanceTimersByTime(190);
      expect(input.interaction.selectedNodeId).toBe("a");
      event("pointermove", 100, 70);
      event("pointerup", 100, 70);
      expect(doc.nodes[0]).toMatchObject({ x: 70, y: 40 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("consumes tap-outside when onBeforeGesture finishes inline editing (UX-001 #2)", () => {
    const { input, event, callbacks, viewport } = harness();
    (callbacks.onBeforeGesture as ReturnType<typeof vi.fn>).mockReturnValueOnce(true);
    event("pointerdown", 50, 50);
    event("pointerup", 50, 50);
    expect(input.interaction.selectedNodeId).toBeNull();
    expect(viewport.offsetX).toBe(0);
  });

  it("opens inline label editor on double-tap of a group (UX-001 #3)", () => {
    const { event, doc, callbacks } = harness();
    doc.nodes[0] = { id: "g1", type: "group", x: 20, y: 20, width: 300, height: 200, label: "Group A" };
    event("pointerdown", 50, 50); event("pointerup", 50, 50);
    event("pointerdown", 50, 50); event("pointerup", 50, 50);
    expect(callbacks.onEditText).toHaveBeenCalledExactlyOnceWith("g1");
  });

  it("rolls back a drag when a second finger starts a pinch", () => {
    const { input, event, doc, session, viewport } = harness();
    input.interaction.selectedNodeId = "a";
    event("pointerdown", 50, 50);
    event("pointermove", 80, 80);
    event("pointerdown", 300, 300, 2);
    expect(doc.nodes[0]).toMatchObject({ x: 20, y: 20 });
    event("pointermove", 350, 350, 2);
    event("pointerup", 350, 350, 2);
    event("pointerup", 80, 80);
    expect(session.canUndo).toBe(false);
    expect(viewport.scale).not.toBe(1);
  });

  it.each(["pointercancel", "lostpointercapture"])("cancels a gesture on %s", type => {
    const { input, event, doc, session } = harness();
    input.interaction.selectedNodeId = "a";
    event("pointerdown", 50, 50);
    event("pointermove", 100, 100);
    event(type, 100, 100);
    expect(doc.nodes[0]).toMatchObject({ x: 20, y: 20 });
    expect(session.canUndo).toBe(false);
  });

  it("resizes using the selected bottom-right handle", () => {
    const { input, event, doc, session } = harness();
    input.interaction.selectedNodeId = "a";
    event("pointerdown", 220, 120);
    event("pointermove", 260, 150);
    event("pointerup", 260, 150);
    expect(doc.nodes[0]).toMatchObject({ width: 240, height: 130, x: 20, y: 20 });
    session.undo();
    expect(doc.nodes[0]).toMatchObject({ width: 200, height: 100 });
  });

  it("connects from the bottom quick-branch dot to another card, ignoring self-drops", () => {
    const { input, event, doc, session } = harness();
    input.interaction.selectedNodeId = "a";
    event("pointerdown", 120, 140);
    event("pointermove", 450, 70);
    expect(input.interaction.connectionPreview).toMatchObject({ fromId: "a", fromSide: "bottom", x: 450 });
    event("pointerup", 450, 70);
    expect(doc.edges).toHaveLength(1);
    expect(doc.edges[0]).toMatchObject({ fromNode: "a", toNode: "b" });
    expect(input.interaction.connectionPreview).toBeNull();
    session.undo(); expect(doc.edges).toHaveLength(0);
  });

  it("opens a single text editor callback on double-tap", () => {
    const { event, callbacks } = harness();
    event("pointerdown", 50, 50); event("pointerup", 50, 50);
    event("pointerdown", 50, 50); event("pointerup", 50, 50);
    expect(callbacks.onEditText).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("rejects touch palms while pen editing and routes the pen side button to context actions", () => {
    const { event, doc, callbacks } = harness();
    event("pointerdown", 50, 50, 1, "pen");
    event("pointerdown", 300, 300, 2);
    event("pointermove", 80, 80, 1, "pen");
    event("pointerup", 80, 80, 1, "pen");
    expect(doc.nodes[0]).toMatchObject({ x: 50, y: 50 });
    event("pointerdown", 70, 70, 3, "pen", { button: 2, buttons: 2 });
    expect(callbacks.onPenContext).toHaveBeenCalledWith("a", 70, 70);
  });

  it("hands a touch-first interaction to the pen without mixing it into a pinch", () => {
    const { event, doc, viewport } = harness();
    event("pointerdown", 300, 300, 1);
    event("pointerdown", 50, 50, 2, "pen");
    event("pointermove", 80, 80, 2, "pen");
    event("pointerup", 80, 80, 2, "pen");
    event("pointerup", 300, 300, 1);
    expect(doc.nodes[0]).toMatchObject({ x: 50, y: 50 });
    expect(viewport.scale).toBe(1);
  });
});
