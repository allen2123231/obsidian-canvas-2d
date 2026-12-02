import { describe, expect, it } from "vitest";

import { Canvas2DView } from "../src/view/Canvas2DView";
import type { WorkspaceLeaf, TFile } from "obsidian";
import type Canvas2DPlugin from "../src/main";
import type { EditingSession } from "../src/core/EditingSession";

class TextareaStub {
  value = "";
  style = {};
  listeners = new Map<string, (event: unknown) => void>();
  removed = false;
  addEventListener(type: string, listener: (event: unknown) => void) { this.listeners.set(type, listener); }
  focus() {}
  remove() { this.removed = true; }
  input(value: string) { this.value = value; this.listeners.get("input")?.({}); }
}

interface EditorAccess {
  overlay: { createEl: () => TextareaStub };
  openEditor(id: string): void;
  finishEditor(cancel?: boolean): void;
  edits: EditingSession;
}

function fixture() {
  const plugin = { settings: { enableInkLayer: false } } as Canvas2DPlugin;
  const view = new Canvas2DView({} as WorkspaceLeaf, plugin);
  view.setViewData(JSON.stringify({ nodes: [
    { id: "a", type: "text", x: 0, y: 0, width: 300, height: 200, text: "original", vendor: { x: 1 } },
    { id: "b", type: "text", x: 500, y: 0, width: 300, height: 200, text: "other" },
  ], edges: [], metadata: { preserved: true } }), true);
  const elements: TextareaStub[] = [];
  const access = view.surface as unknown as EditorAccess;
  access.overlay = { createEl: () => { const el = new TextareaStub(); elements.push(el); return el; } };
  return { view, access, elements };
}

describe("on-demand text editor lifecycle", () => {
  it("keeps composition keystrokes inside the editor and commits Chinese text as one undo after composition", () => {
    const { view, access, elements } = fixture();
    access.openEditor("a");
    const el = elements[0];
    const keydown = el.listeners.get("keydown")!;
    el.input("中文組");
    keydown({ key: "Escape", isComposing: true, stopPropagation() {}, preventDefault() {} });
    keydown({ key: "Enter", ctrlKey: true, isComposing: true, stopPropagation() {}, preventDefault() {} });
    expect(el.removed).toBe(false);
    el.input("中文組字完成");
    keydown({ key: "Enter", ctrlKey: true, isComposing: false, stopPropagation() {}, preventDefault() {} });
    expect(el.removed).toBe(true);
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("中文組字完成");
    access.edits.undo();
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("original");
    expect(access.edits.canUndo).toBe(false);
    access.edits.redo();
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("中文組字完成");
  });

  it("mounts just one editor, committing the previous editor when another card opens", () => {
    const { view, access, elements } = fixture();
    access.openEditor("a");
    elements[0].input("changed");
    access.openEditor("b");
    expect(elements.filter(el => !el.removed)).toHaveLength(1);
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("changed");
    access.finishEditor();
    access.edits.undo();
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("original");
  });

  it("Escape rolls back already autosaved text, preserving unknown properties", () => {
    const { view, access, elements } = fixture();
    const original = view.getViewData();
    access.openEditor("a");
    elements[0].input("changed");
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("changed");
    elements[0].listeners.get("keydown")?.({ key: "Escape", stopPropagation() {}, preventDefault() {} });
    expect(view.getViewData()).toBe(original);
    expect(elements[0].removed).toBe(true);
    expect(access.edits.canUndo).toBe(false);
  });

  it("commits text before the inherited file-unload save", async () => {
    const { view, access, elements } = fixture();
    access.openEditor("a");
    elements[0].input("final text");
    await view.onUnloadFile({} as TFile);
    expect(elements[0].removed).toBe(true);
    expect(JSON.parse(view.getViewData()).nodes[0].text).toBe("final text");
    expect(access.edits.canUndo).toBe(true);
  });

  it("drops stale editor and history when loading a different file", () => {
    const { view, access, elements } = fixture();
    access.openEditor("a");
    elements[0].input("stale");
    view.setViewData('{"nodes":[],"edges":[],"metadata":{"file":"new"}}', true);
    expect(elements[0].removed).toBe(true);
    expect(access.edits.canUndo).toBe(false);
    access.edits.undo();
    expect(JSON.parse(view.getViewData())).toEqual({ nodes: [], edges: [], metadata: { file: "new" } });
  });
});
