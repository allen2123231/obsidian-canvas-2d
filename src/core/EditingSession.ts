import { getGroupMemberNodes, inferEdgeFromSide, isGroupCollapsed, toggleGroupCollapse } from "./GraphEngine";
import { alignRectangle, alignmentCandidates, type AlignmentGuide } from "./AlignmentEngine";
import { rectsIntersect, type WorldRect } from "./Viewport";
import type { CanvasGroupNode, CanvasNode, JsonCanvasDocument, EdgeSide } from "./types";

/** One snapshot per user gesture; JSON snapshots retain third-party and ink metadata. */
export class EditingSession {
  private past: string[] = [];
  private future: string[] = [];
  private before: string | null = null;
  private movingIds: string[] = [];
  private alignment: { id: string; desired: WorldRect; candidates: WorldRect[] } | null = null;

  constructor(private getDocument: () => JsonCanvasDocument, private changed: () => void) {}

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  reset(): void {
    this.past = [];
    this.future = [];
    this.before = null;
    this.movingIds = [];
    this.alignment = null;
  }

  begin(): void {
    if (this.before === null) this.before = JSON.stringify(this.getDocument());
  }

  commit(): void {
    if (this.before === null) return;
    if (this.before !== JSON.stringify(this.getDocument())) {
      this.past.push(this.before);
      if (this.past.length > 100) this.past.shift();
      this.future = [];
    }
    this.before = null;
    this.movingIds = [];
    this.alignment = null;
    this.changed();
  }

  cancel(): void {
    if (this.before !== null) this.restore(this.before);
    this.before = null;
    this.movingIds = [];
    this.alignment = null;
  }

  undo(): void {
    this.commit();
    const snapshot = this.past.pop();
    if (snapshot === undefined) return;
    this.future.push(JSON.stringify(this.getDocument()));
    this.restore(snapshot);
  }

  redo(): void {
    this.commit();
    const snapshot = this.future.pop();
    if (snapshot === undefined) return;
    this.past.push(JSON.stringify(this.getDocument()));
    this.restore(snapshot);
  }

  private restore(snapshot: string): void {
    const doc = this.getDocument();
    for (const key of Object.keys(doc)) delete doc[key];
    Object.assign(doc, JSON.parse(snapshot));
    this.changed();
  }

  beginMove(id: string, hiddenIds: ReadonlySet<string> = new Set(), viewportBounds?: WorldRect): void {
    const doc = this.getDocument();
    const node = doc.nodes.find(n => n.id === id);
    if (!node) return;
    this.begin();
    this.movingIds = [id];
    if (node.type === "group" && !isGroupCollapsed(node)) {
      this.movingIds.push(...getGroupMemberNodes(doc, node as CanvasGroupNode).map(n => n.id));
    }
    this.alignment = { id, desired: { x: node.x, y: node.y, width: node.width, height: node.height },
      candidates: alignmentCandidates(doc.nodes, new Set([...hiddenIds, ...this.movingIds]))
        .filter(rect => !viewportBounds || rectsIntersect(rect, viewportBounds)) };
  }

  move(dx: number, dy: number, scale?: number, bypass = false): AlignmentGuide[] {
    let guides: AlignmentGuide[] = [];
    if (this.alignment) {
      const state = this.alignment;
      state.desired.x += dx;
      state.desired.y += dy;
      const target = this.getDocument().nodes.find(n => n.id === state.id);
      if (!target) return guides;
      const aligned = scale !== undefined && !bypass
        ? alignRectangle(state.desired, state.candidates, scale)
        : { ...state.desired, guides: [] };
      dx = aligned.x - target.x;
      dy = aligned.y - target.y;
      guides = aligned.guides;
    }
    for (const node of this.getDocument().nodes) {
      if (this.movingIds.includes(node.id)) { node.x += dx; node.y += dy; }
    }
    return guides;
  }

  updateNode(id: string, patch: { text?: string; label?: string; file?: string; url?: string; color?: string | null }): void {
    const node = this.getDocument().nodes.find(n => n.id === id);
    if (!node) return;
    this.begin();
    const field = node.type === "text" ? "text" : node.type === "group" ? "label" : node.type === "file" ? "file" : node.type === "link" ? "url" : null;
    if (field && patch[field] !== undefined) node[field] = patch[field];
    if (patch.color === null) delete node.color;
    else if (patch.color !== undefined) node.color = patch.color;
    this.commit();
  }

  removeNode(id: string): void {
    const doc = this.getDocument();
    const node = doc.nodes.find(n => n.id === id);
    if (!node) return;
    this.begin();
    // Removing a group removes its frame, retaining its contained cards and connections.
    if (isGroupCollapsed(node)) toggleGroupCollapse(doc, id);
    doc.nodes = doc.nodes.filter(n => n.id !== id);
    doc.edges = doc.edges.filter(e => e.fromNode !== id && e.toNode !== id);
    this.commit();
  }

  resize(id: string, dx: number, dy: number): void {
    const node = this.getDocument().nodes.find(n => n.id === id);
    if (!node || isGroupCollapsed(node)) return;
    node.width = Math.max(120, node.width + dx);
    node.height = Math.max(80, node.height + dy);
  }

  add(type: "text" | "file" | "group", x: number, y: number, file?: string): string {
    this.begin();
    const id = crypto.randomUUID();
    const node: CanvasNode = { id, type, x, y, width: type === "group" ? 600 : 320, height: type === "group" ? 400 : 200 };
    if (type === "text") node.text = "";
    if (type === "file") node.file = file ?? "";
    if (type === "group") node.label = "Group";
    this.getDocument().nodes.push(node);
    this.commit();
    return id;
  }

  connect(fromId: string, toId: string, fromSide: EdgeSide = "bottom"): void {
    const doc = this.getDocument();
    const from = doc.nodes.find(n => n.id === fromId);
    const to = doc.nodes.find(n => n.id === toId);
    if (!from || !to || from === to) return;
    this.begin();
    doc.edges.push({ id: crypto.randomUUID(), fromNode: fromId, fromSide,
      toNode: toId, toSide: inferEdgeFromSide(to, from), toEnd: "arrow" });
    this.commit();
  }
}
