/**
 * JSON Canvas 1.0 + non-destructive extension contracts (Canvas Enhance + reserved InkLayer).
 * All interfaces include an index signature so unknown fields from native Obsidian Canvas
 * or third-party plugins are preserved losslessly across parse/serialize cycles.
 */

export type CanvasColor = "1" | "2" | "3" | "4" | "5" | "6" | string;
export type EdgeSide = "top" | "right" | "bottom" | "left";
export type EdgeEnd = "none" | "arrow";

export interface CanvasGroupCollapsedData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  originalHeight?: number;
  originalWidth?: number;
  [key: string]: unknown;
}

export interface CanvasNodeBase {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColor;
  /** Canvas Enhance mindmap subtree collapse state (ADR-006). */
  mindmapCollapsed?: boolean | EdgeSide[];
  [key: string]: unknown;
}

export interface CanvasTextNode extends CanvasNodeBase {
  type: "text";
  text: string;
}

export interface CanvasFileNode extends CanvasNodeBase {
  type: "file";
  file: string;
  subpath?: string;
}

export interface CanvasLinkNode extends CanvasNodeBase {
  type: "link";
  url: string;
}

export interface CanvasGroupNode extends CanvasNodeBase {
  type: "group";
  label?: string;
  background?: string;
  backgroundStyle?: "cover" | "ratio" | "repeat";
  /** Canvas Enhance group collapse flag (ADR-006). */
  collapsed?: boolean;
  /** Canvas Enhance relative-coordinate child snapshot when collapsed (ADR-006). */
  collapsedData?: CanvasGroupCollapsedData;
}

export type CanvasNode =
  | CanvasTextNode
  | CanvasFileNode
  | CanvasLinkNode
  | CanvasGroupNode
  | CanvasNodeBase;

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: EdgeSide;
  fromEnd?: EdgeEnd;
  toNode: string;
  toSide?: EdgeSide;
  toEnd?: EdgeEnd;
  color?: CanvasColor;
  label?: string;
  [key: string]: unknown;
}

/** Reserved S-Pen freehand ink point (world-space coordinates + hardware stylus telemetry). */
export interface InkPoint {
  x: number;
  y: number;
  /** Stylus pressure in [0, 1] from PointerEvent.pressure */
  pressure: number;
  /** Optional tilt angles in degrees from PointerEvent.tiltX / tiltY */
  tiltX?: number;
  tiltY?: number;
  /** Timestamp offset in ms relative to stroke start */
  t?: number;
}

/** Reserved S-Pen freehand stroke stored non-destructively in world coordinates. */
export interface InkStroke {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  size: number;
  opacity: number;
  points: InkPoint[];
  createdAt: number;
}

/** Reserved extension namespace stored under optional `x-canvas-2d` field in .canvas JSON. */
export interface Canvas2DExtensionData {
  version: 1;
  inkStrokes?: InkStroke[];
  [key: string]: unknown;
}

export interface JsonCanvasDocument {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  "x-canvas-2d"?: Canvas2DExtensionData;
  [key: string]: unknown;
}
