import { readFileSync } from "node:fs";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CanvasDataStore } from "../src/core/CanvasDataStore";
import type { EditingSession } from "../src/core/EditingSession";
import { PrimaryBoard } from "../src/core/PrimaryBoard";
import type Canvas2DPlugin from "../src/main";
import { Canvas2DView } from "../src/view/Canvas2DView";

const source = readFileSync(new URL("./fixtures/edit-001.canvas", import.meta.url), "utf8");

describe("primary board persistence and Canvas exchange", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preserves opaque fields, collapsed content, ink and order across import and reopen", () => {
    const original = CanvasDataStore.parse(source);
    const raw = JSON.parse(PrimaryBoard.create("board-1", source).serialize());
    raw.vendor = { owner: "other plugin" };
    const board = PrimaryBoard.parse(JSON.stringify(raw));
    const reopened = JSON.parse(board.serialize());
    expect(reopened.documentId).toBe("board-1");
    expect(reopened.vendor).toEqual(raw.vendor);
    expect(reopened.canvas).toEqual(JSON.parse(original.serialize()));
    expect(JSON.parse(board.recoveryCopy("recovery"))).toEqual({ ...reopened, documentId: "recovery" });
  });

  it("rounds export geometry separately and reports extension/asset dependencies", () => {
    const graph = JSON.parse(source);
    graph.nodes[0].x = 100.5;
    const board = PrimaryBoard.create("board-1", JSON.stringify(graph));
    const before = board.serialize();
    const result = board.exchangeCopy();
    expect(JSON.parse(result.data).nodes[0].x).toBe(101);
    expect(JSON.parse(result.data).documentId).toBeUndefined();
    expect(result.assets).toContain("EDIT-001 note.md");
    expect(result.warnings.join(" ")).toMatch(/rounded.*rectangles.*Ink/s);
    expect(board.serialize()).toBe(before);
  });

  it("rejects unsupported versions and malformed arrays before they can be saved", () => {
    const board = JSON.parse(PrimaryBoard.create("board-1").serialize());
    expect(() => PrimaryBoard.parse(JSON.stringify({ ...board, formatVersion: 2 }))).toThrow(/Unsupported board version/);
    expect(() => PrimaryBoard.create("board-1", '{"nodes":null}')).toThrow(/Invalid node/);
    expect(() => PrimaryBoard.parse(JSON.stringify({ ...board, canvas: { nodes: [null], edges: [] } }))).toThrow(/Invalid canvas node/);
  });

  it("accepts the renamed primary file and rejects the development suffix in restored views", async () => {
    const plugin = { boardSessions: new WeakMap(), settings: { enableInkLayer: true } } as unknown as Canvas2DPlugin;
    const view = new Canvas2DView({} as WorkspaceLeaf, plugin);
    expect(view.canAcceptExtension("llc2d")).toBe(true);
    expect(view.canAcceptExtension("canvas")).toBe(true);
    const raw = PrimaryBoard.create("existing-board").serialize();
    Object.assign(view, { file: { extension: "c2d", path: "board.c2d" } });
    expect(() => view.setViewData(raw, true)).toThrow(/Rename primary board files to .llc2d/);
    await expect(view.save()).resolves.toBeUndefined();
    Object.assign(view, { file: { extension: "llc2d", path: "board.llc2d" } });
    view.setViewData(raw, true);
    expect(view.getViewData()).toBe(raw);
  });

  it("shares history across tabs and recovers local changes after a conflicting disk edit", async () => {
    vi.stubGlobal("window", { setTimeout: () => 1, clearTimeout: () => {} });
    const file = { extension: "llc2d", path: "board.llc2d", basename: "board" } as TFile;
    let disk = PrimaryBoard.create("board-1", source).serialize();
    const vault = { process: vi.fn(async (_file: TFile, update: (current: string) => string) => {
      disk = update(disk);
      return disk;
    }) };
    const recovery = vi.fn(async (_folder, _name, _extension, data: string) => {
      expect(PrimaryBoard.parse(data).store.getNodes().find(n => n.id === "outside")?.color).toBe("6");
      return { path: "board (recovery).llc2d" };
    });
    const plugin = { boardSessions: new WeakMap(), app: { vault }, settings: { enableInkLayer: true }, createBoardCopy: recovery } as unknown as Canvas2DPlugin;
    function open() {
      const view = new Canvas2DView({} as WorkspaceLeaf, plugin);
      Object.assign(view, { file, app: { vault } });
      view.setViewData(disk, true);
      return { view, edits: (view.surface as unknown as { edits: EditingSession }).edits };
    }
    const first = open();
    const second = open();
    first.edits.updateNode("outside", { color: "5" });
    expect(second.view.getViewData()).toBe(first.view.getViewData());
    second.edits.undo();
    expect(PrimaryBoard.parse(first.view.getViewData()).store.getNodes().find(n => n.id === "outside")?.color).toBeUndefined();
    first.edits.redo();
    await first.view.save();
    await first.view.onUnloadFile(file);
    expect(second.edits.canUndo).toBe(true);
    second.edits.updateNode("outside", { color: "6" });
    disk += " ";
    second.view.setViewData(disk, false);
    await expect(second.view.save()).rejects.toThrow(/changed on disk/);
    await second.view.onUnloadFile(file);
    expect(recovery).toHaveBeenCalledOnce();
    expect(PrimaryBoard.parse(disk).store.getNodes().find(n => n.id === "outside")?.color).toBe("5");
  });

  it("refreshes both tabs on a clean external edit and clears the old Undo history", async () => {
    const file = { extension: "llc2d", path: "board.llc2d" } as TFile;
    let disk = PrimaryBoard.create("board-1", source).serialize();
    const vault = { process: async (_file: TFile, replace: (current: string) => string) => (disk = replace(disk)) };
    const plugin = { boardSessions: new WeakMap(), app: { vault }, settings: { enableInkLayer: true } } as unknown as Canvas2DPlugin;
    function open() {
      const view = new Canvas2DView({} as WorkspaceLeaf, plugin);
      Object.assign(view, { file, app: { vault } });
      view.setViewData(disk, true);
      return view;
    }
    const a = open();
    const b = open();
    const edits = (a.surface as unknown as { edits: EditingSession }).edits;
    edits.updateNode("outside", { color: "5" });
    await a.save();
    const updated = PrimaryBoard.parse(disk);
    updated.store.getNodes().find(n => n.id === "outside")!.color = "6";
    b.setViewData(updated.serialize(), false);
    expect(a.getViewData()).toBe(updated.serialize());
    expect(b.getViewData()).toBe(updated.serialize());
    expect(edits.canUndo).toBe(false);
  });
});
