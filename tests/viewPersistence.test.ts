import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceLeaf, TFile } from "obsidian";
import type Canvas2DPlugin from "../src/main";
import type { EditingSession } from "../src/core/EditingSession";
import { toggleGroupCollapse } from "../src/core/GraphEngine";
import type { JsonCanvasDocument } from "../src/core/types";
import { Canvas2DView } from "../src/view/Canvas2DView";
import { CanvasDataStore } from "../src/core/CanvasDataStore";

const raw = readFileSync(new URL("./fixtures/edit-001.canvas", import.meta.url), "utf8");
const original = CanvasDataStore.parse(new CanvasDataStore(JSON.parse(raw)).serialize()).getDocument();

interface ViewAccess {
  edits: EditingSession;
  switchToNativeCanvas(): Promise<void>;
}

function open(data = raw, leaf = {} as WorkspaceLeaf) {
  const plugin = { settings: { enableInkLayer: true }, markBypassAutoOpen: vi.fn() };
  const view = new Canvas2DView(leaf, plugin as unknown as Canvas2DPlugin);
  view.setViewData(data, true);
  return { view, access: { edits: (view.surface as unknown as Pick<ViewAccess, "edits">).edits, switchToNativeCanvas: () => (view as unknown as ViewAccess).switchToNativeCanvas() }, plugin };
}

function documentOf(view: Canvas2DView): JsonCanvasDocument {
  return CanvasDataStore.parse(view.getViewData()).getDocument();
}

describe("EDIT-001 view persistence boundary (mock Obsidian host)", () => {
  it("preserves collapsed children, internal/external edges, subpaths, unknown fields and nonempty ink on reopen", () => {
    const first = open();
    expect(documentOf(first.view)).toEqual(original);
    first.access.edits.updateNode("outside", { color: "5" });
    const reopened = open(first.view.getViewData());
    const expected = structuredClone(original);
    expected.nodes[1].color = "5";
    expect(documentOf(reopened.view)).toEqual(expected);
    expect(reopened.access.edits.canUndo).toBe(false);
    expect(reopened.access.edits.canRedo).toBe(false);
  });

  it("moves a collapsed group, reopens, then restores child world coordinates and metadata", () => {
    const first = open();
    first.access.edits.beginMove("group");
    first.access.edits.move(100, 200);
    first.access.edits.commit();
    const saved = first.view.getViewData();
    first.access.edits.undo();
    expect(documentOf(first.view)).toEqual(original);
    first.access.edits.redo();
    expect(first.view.getViewData()).toBe(saved);

    const reopened = open(saved);
    reopened.access.edits.removeNode("group");
    const expanded = documentOf(reopened.view);
    expect(expanded.nodes.find(n => n.id === "text")).toMatchObject({
      x: 240, y: 350, vendor: ["child", 42],
      styleAttributes: { shape: "pill", vendorStyle: { keep: true } },
    });
    expect(expanded.nodes.find(n => n.id === "file")).toMatchObject({
      x: 500, y: 350, file: "EDIT-001 note.md", subpath: "#驗收",
    });
    expect(expanded.edges.map(e => e.id).sort()).toEqual(["external", "internal"]);
    expect(expanded["x-canvas-2d"]).toEqual(original["x-canvas-2d"]);
    reopened.access.edits.undo();
    expect(reopened.view.getViewData()).toBe(saved);
  });

  it.each([false, true])("retains children when removing a group frame (expanded=%s), including after undo/redo/reopen", expanded => {
    const doc = structuredClone(original);
    if (expanded) toggleGroupCollapse(doc, "group", { pushNeighbors: false });
    const { view, access } = open(JSON.stringify(doc));
    const before = view.getViewData();
    access.edits.removeNode("group");
    const removed = view.getViewData();
    const result = documentOf(open(removed).view);
    expect(result.nodes.map(n => n.id).sort()).toEqual(["file", "outside", "text"]);
    expect(result.nodes.find(n => n.id === "text")).toMatchObject({ x: 140, y: 150, vendor: ["child", 42] });
    expect(result.edges.find(e => e.id === "external")).toEqual(original.edges[0]);
    expect(result.edges.find(e => e.id === "internal")?.vendor).toEqual({ edge: [1, 2] });
    expect(result.metadata).toEqual(original.metadata);
    expect(result["x-canvas-2d"]).toEqual(original["x-canvas-2d"]);
    access.edits.undo();
    expect(view.getViewData()).toBe(before);
    access.edits.redo();
    expect(view.getViewData()).toBe(removed);
  });

  it("waits for save before selecting Native Canvas and marking the auto-open bypass", async () => {
    const setViewState = vi.fn().mockResolvedValue(undefined);
    const leaf = { setViewState } as unknown as WorkspaceLeaf;
    const { view, access, plugin } = open(raw, leaf);
    let finishSave!: () => void;
    const save = vi.fn(() => new Promise<void>(resolve => { finishSave = resolve; }));
    Object.assign(view, { file: { path: "EDIT-001.canvas" } as TFile, leaf, save });
    const switching = access.switchToNativeCanvas();
    expect(save).toHaveBeenCalledOnce();
    expect(setViewState).not.toHaveBeenCalled();
    expect(plugin.markBypassAutoOpen).not.toHaveBeenCalled();
    finishSave();
    await switching;
    expect(plugin.markBypassAutoOpen).toHaveBeenCalledWith("EDIT-001.canvas", leaf);
    expect(setViewState).toHaveBeenCalledWith({ type: "canvas", state: { file: "EDIT-001.canvas" } });
    expect(documentOf(view)).toEqual(original);
  });
});
