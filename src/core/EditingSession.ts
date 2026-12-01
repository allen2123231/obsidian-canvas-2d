import { getGroupMemberNodes, inferEdgeFromSide, isGroupCollapsed, toggleGroupCollapse } from "./GraphEngine";
import { alignRectangle, alignResizeRectangle, alignmentCandidates, type AlignmentGuide } from "./AlignmentEngine";
import { rectsIntersect, type WorldRect } from "./Viewport";
import type {
  CanvasGroupNode,
  CanvasNode,
  CardShapeType,
  EdgeEnd,
  EdgeSide,
  JsonCanvasDocument,
  ResizeCorner,
} from "./types";

/** One snapshot per user gesture; JSON snapshots retain third-party and ink metadata. */
export class EditingSession {
  private past: string[] = [];
  private future: string[] = [];
  private before: string | null = null;
  private movingIds: string[] = [];
  private alignment: { id: string; desired: WorldRect; appliedX: number; appliedY: number; candidates: WorldRect[] } | null = null;
  private resizeAlignment: { id: string; desired: WorldRect; candidates: WorldRect[] } | null = null;

  constructor(private getDocument: () => JsonCanvasDocument, private changed: () => void) {}

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  get inTransaction(): boolean { return this.before !== null; }

  reset(): void {
    this.past = [];
    this.future = [];
    this.before = null;
    this.movingIds = [];
    this.alignment = null;
    this.resizeAlignment = null;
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
    this.resizeAlignment = null;
    this.changed();
  }

  cancel(): void {
    if (this.before !== null) this.restore(this.before);
    this.before = null;
    this.movingIds = [];
    this.alignment = null;
    this.resizeAlignment = null;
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
    this.alignment = {
      id,
      desired: { x: node.x, y: node.y, width: node.width, height: node.height },
      appliedX: node.x,
      appliedY: node.y,
      candidates: alignmentCandidates(doc.nodes, new Set([...hiddenIds, ...this.movingIds]))
        .filter(rect => !viewportBounds || rectsIntersect(rect, viewportBounds)),
    };
  }

  beginMoveMany(ids: readonly string[], hiddenIds: ReadonlySet<string> = new Set(), viewportBounds?: WorldRect): void {
    const doc = this.getDocument();
    const valid = ids.map(id => doc.nodes.find(n => n.id === id)).filter((n): n is CanvasNode => !!n);
    if (valid.length === 0) return;
    if (valid.length === 1) {
      this.beginMove(valid[0].id, hiddenIds, viewportBounds);
      return;
    }
    this.begin();
    const idSet = new Set<string>();
    for (const node of valid) {
      idSet.add(node.id);
      if (node.type === "group" && !isGroupCollapsed(node)) {
        for (const m of getGroupMemberNodes(doc, node as CanvasGroupNode)) idSet.add(m.id);
      }
    }
    this.movingIds = Array.from(idSet);
    const minX = Math.min(...valid.map(n => n.x));
    const minY = Math.min(...valid.map(n => n.y));
    const maxX = Math.max(...valid.map(n => n.x + n.width));
    const maxY = Math.max(...valid.map(n => n.y + n.height));
    this.alignment = {
      id: valid[0].id,
      desired: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      appliedX: minX,
      appliedY: minY,
      candidates: alignmentCandidates(doc.nodes, new Set([...hiddenIds, ...this.movingIds]))
        .filter(rect => !viewportBounds || rectsIntersect(rect, viewportBounds)),
    };
  }

  move(dx: number, dy: number, scale?: number, bypass = false): AlignmentGuide[] {
    let guides: AlignmentGuide[] = [];
    if (this.alignment) {
      const state = this.alignment;
      state.desired.x += dx;
      state.desired.y += dy;
      const aligned = scale !== undefined && !bypass
        ? alignRectangle(state.desired, state.candidates, scale)
        : { ...state.desired, guides: [] };
      dx = aligned.x - state.appliedX;
      dy = aligned.y - state.appliedY;
      state.appliedX = aligned.x;
      state.appliedY = aligned.y;
      guides = aligned.guides;
    }
    for (const node of this.getDocument().nodes) {
      if (this.movingIds.includes(node.id)) { node.x += dx; node.y += dy; }
    }
    return guides;
  }

  updateNode(
    id: string,
    patch: {
      text?: string;
      label?: string;
      file?: string;
      url?: string;
      color?: string | null;
      shape?: CardShapeType | null;
    },
  ): void {
    const node = this.getDocument().nodes.find(n => n.id === id);
    if (!node) return;
    this.begin();
    const field = node.type === "text" ? "text" : node.type === "group" ? "label" : node.type === "file" ? "file" : node.type === "link" ? "url" : null;
    if (field && patch[field] !== undefined) node[field] = patch[field];
    if (patch.color === null) delete node.color;
    else if (patch.color !== undefined) node.color = patch.color;
    if (patch.shape !== undefined && node.type === "text") {
      if (patch.shape === null || patch.shape === "default") {
        if (node.styleAttributes) {
          delete node.styleAttributes.shape;
          if (Object.keys(node.styleAttributes).length === 0) delete node.styleAttributes;
        }
      } else {
        node.styleAttributes = { ...(node.styleAttributes ?? {}), shape: patch.shape };
      }
    }
    this.commit();
  }

  updateNodesColor(ids: readonly string[], color: string | null): void {
    const doc = this.getDocument();
    const idSet = new Set(ids);
    const targets = doc.nodes.filter(n => idSet.has(n.id));
    if (targets.length === 0) return;
    this.begin();
    for (const node of targets) {
      if (color === null) delete node.color;
      else node.color = color;
    }
    this.commit();
  }

  removeNodes(ids: readonly string[]): void {
    const doc = this.getDocument();
    const idSet = new Set(ids);
    const targets = doc.nodes.filter(n => idSet.has(n.id));
    if (targets.length === 0) return;
    this.begin();
    for (const node of targets) {
      if (isGroupCollapsed(node)) toggleGroupCollapse(doc, node.id, { pushNeighbors: false });
    }
    doc.nodes = doc.nodes.filter(n => !idSet.has(n.id));
    doc.edges = doc.edges.filter(e => !idSet.has(e.fromNode) && !idSet.has(e.toNode));
    this.commit();
  }

  removeNode(id: string): void {
    const doc = this.getDocument();
    const node = doc.nodes.find(n => n.id === id);
    if (!node) return;
    this.begin();
    // Removing a group removes its frame, retaining its contained cards and connections.
    if (isGroupCollapsed(node)) toggleGroupCollapse(doc, id, { pushNeighbors: false });
    doc.nodes = doc.nodes.filter(n => n.id !== id);
    doc.edges = doc.edges.filter(e => e.fromNode !== id && e.toNode !== id);
    this.commit();
  }

  duplicateNode(id: string, offset = 24): string | null {
    const doc = this.getDocument();
    const src = doc.nodes.find(n => n.id === id);
    if (!src || src.type === "group") return null;
    this.begin();
    const copy: CanvasNode = JSON.parse(JSON.stringify(src));
    copy.id = crypto.randomUUID();
    copy.x += offset;
    copy.y += offset;
    delete copy.mindmapCollapsed;
    doc.nodes.push(copy);
    this.commit();
    return copy.id;
  }

  beginResize(id: string, hiddenIds: ReadonlySet<string> = new Set(), viewportBounds?: WorldRect): void {
    const doc = this.getDocument();
    const node = doc.nodes.find(n => n.id === id);
    if (!node || isGroupCollapsed(node)) return;
    this.begin();
    this.resizeAlignment = {
      id,
      desired: { x: node.x, y: node.y, width: node.width, height: node.height },
      candidates: alignmentCandidates(doc.nodes, new Set([...hiddenIds, id]))
        .filter(rect => !viewportBounds || rectsIntersect(rect, viewportBounds)),
    };
  }

  resize(id: string, dx: number, dy: number): void {
    this.resizeCorner(id, "se", dx, dy);
  }

  resizeCorner(
    id: string,
    corner: ResizeCorner,
    dx: number,
    dy: number,
    scale?: number,
    bypass = false,
  ): AlignmentGuide[] {
    const node = this.getDocument().nodes.find(n => n.id === id);
    if (!node || isGroupCollapsed(node)) return [];
    const minW = 120;
    const minH = 80;
    const targetRect = this.resizeAlignment && this.resizeAlignment.id === id ? this.resizeAlignment.desired : node;

    if (corner === "se") {
      targetRect.width = Math.max(minW, targetRect.width + dx);
      targetRect.height = Math.max(minH, targetRect.height + dy);
    } else if (corner === "ne") {
      const nextH = Math.max(minH, targetRect.height - dy);
      targetRect.y += targetRect.height - nextH;
      targetRect.height = nextH;
      targetRect.width = Math.max(minW, targetRect.width + dx);
    } else if (corner === "sw") {
      const nextW = Math.max(minW, targetRect.width - dx);
      targetRect.x += targetRect.width - nextW;
      targetRect.width = nextW;
      targetRect.height = Math.max(minH, targetRect.height + dy);
    } else if (corner === "nw") {
      const nextW = Math.max(minW, targetRect.width - dx);
      const nextH = Math.max(minH, targetRect.height - dy);
      targetRect.x += targetRect.width - nextW;
      targetRect.y += targetRect.height - nextH;
      targetRect.width = nextW;
      targetRect.height = nextH;
    }

    if (this.resizeAlignment && this.resizeAlignment.id === id) {
      if (scale !== undefined && !bypass) {
        const snapped = alignResizeRectangle(
          this.resizeAlignment.desired,
          corner,
          this.resizeAlignment.candidates,
          scale,
          minW,
          minH,
        );
        node.x = snapped.x;
        node.y = snapped.y;
        node.width = snapped.width;
        node.height = snapped.height;
        return snapped.guides;
      }
      node.x = targetRect.x;
      node.y = targetRect.y;
      node.width = targetRect.width;
      node.height = targetRect.height;
    }
    return [];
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

  connect(fromId: string, toId: string, fromSide: EdgeSide = "bottom", toSide?: EdgeSide): string | null {
    const doc = this.getDocument();
    const from = doc.nodes.find(n => n.id === fromId);
    const to = doc.nodes.find(n => n.id === toId);
    if (!from || !to || from === to) return null;
    this.begin();
    const id = crypto.randomUUID();
    doc.edges.push({
      id,
      fromNode: fromId,
      fromSide,
      toNode: toId,
      toSide: toSide ?? inferEdgeFromSide(to, from),
      toEnd: "arrow",
    });
    this.commit();
    return id;
  }

  /** Lark-style quick-branch: spawn a same-size card in `side` direction (or at explicit world coords) and connect it. */
  quickBranch(fromId: string, side: EdgeSide, targetCenter?: { x: number; y: number }): string | null {
    const doc = this.getDocument();
    const from = doc.nodes.find(n => n.id === fromId);
    if (!from) return null;
    const gap = 80;
    const w = from.type === "group" ? 320 : from.width;
    const h = from.type === "group" ? 200 : from.height;
    let x = from.x;
    let y = from.y;
    let toSide: EdgeSide = "left";
    if (targetCenter) {
      x = targetCenter.x - w / 2;
      y = targetCenter.y - h / 2;
      toSide = inferEdgeFromSide({ ...from, x, y, width: w, height: h }, from);
    } else if (side === "right") {
      x = from.x + from.width + gap;
      toSide = "left";
    } else if (side === "left") {
      x = from.x - w - gap;
      toSide = "right";
    } else if (side === "bottom") {
      y = from.y + from.height + gap;
      toSide = "top";
    } else {
      y = from.y - h - gap;
      toSide = "bottom";
    }

    this.begin();
    const newId = crypto.randomUUID();
    const newNode: CanvasNode = { id: newId, type: "text", x, y, width: w, height: h, text: "" };
    if (from.color) newNode.color = from.color;
    if (from.styleAttributes?.shape && from.type === "text") {
      newNode.styleAttributes = { shape: from.styleAttributes.shape };
    }
    doc.nodes.push(newNode);
    doc.edges.push({
      id: crypto.randomUUID(),
      fromNode: fromId,
      fromSide: side,
      toNode: newId,
      toSide,
      toEnd: "arrow",
    });
    this.commit();
    return newId;
  }

  updateEdge(
    id: string,
    patch: { label?: string | null; color?: string | null; fromEnd?: EdgeEnd; toEnd?: EdgeEnd },
  ): void {
    const edge = this.getDocument().edges.find(e => e.id === id);
    if (!edge) return;
    this.begin();
    if (patch.label === null || patch.label === "") delete edge.label;
    else if (patch.label !== undefined) edge.label = patch.label;
    if (patch.color === null) delete edge.color;
    else if (patch.color !== undefined) edge.color = patch.color;
    if (patch.fromEnd !== undefined) edge.fromEnd = patch.fromEnd;
    if (patch.toEnd !== undefined) edge.toEnd = patch.toEnd;
    this.commit();
  }

  removeEdge(id: string): void {
    const doc = this.getDocument();
    if (!doc.edges.some(e => e.id === id)) return;
    this.begin();
    doc.edges = doc.edges.filter(e => e.id !== id);
    this.commit();
  }

  reconnectEdge(id: string, end: "from" | "to", targetNodeId: string, targetSide?: EdgeSide): void {
    const doc = this.getDocument();
    const edge = doc.edges.find(e => e.id === id);
    const target = doc.nodes.find(n => n.id === targetNodeId);
    if (!edge || !target) return;
    const otherId = end === "from" ? edge.toNode : edge.fromNode;
    if (otherId === targetNodeId) return;
    const other = doc.nodes.find(n => n.id === otherId);
    this.begin();
    if (end === "from") {
      edge.fromNode = targetNodeId;
      edge.fromSide = targetSide ?? (other ? inferEdgeFromSide(target, other) : edge.fromSide);
    } else {
      edge.toNode = targetNodeId;
      edge.toSide = targetSide ?? (other ? inferEdgeFromSide(target, other) : edge.toSide);
    }
    this.commit();
  }
}
