import type { InkPoint, InkStroke } from "../core/types";

export interface ViewportTransform {
  /** World-to-screen X translation in CSS pixels */
  offsetX: number;
  /** World-to-screen Y translation in CSS pixels */
  offsetY: number;
  /** Uniform zoom scale (1.0 = 100%) */
  scale: number;
}

/**
 * Reserved S-Pen Freehand Annotation Layer contract.
 *
 * Designed from Day 1 so the 2D rendering pipeline and PointerEvent router cleanly
 * separate stylus ink (`pointerType === "pen"`) from finger pan/zoom (`pointerType === "touch"`),
 * enabling hardware palm rejection and pressure-sensitive ink in a future milestone without
 * refactoring the core Canvas2DRenderer or InputController.
 */
export interface IInkLayer {
  readonly enabled: boolean;
  setEnabled(enabled: boolean): void;
  setStrokes(strokes: InkStroke[]): void;
  getStrokes(): readonly InkStroke[];

  /** Called by InputController when active ink tool receives a stylus pointerdown. */
  beginStroke(worldPoint: InkPoint): void;
  /** Called with coalesced stylus points (240Hz+ on Tab S11 S-Pen). */
  appendPoints(worldPoints: InkPoint[]): void;
  /** Finalizes active stroke and returns it for persistence / undo stack. */
  endStroke(): InkStroke | null;
  /** Erases strokes intersecting world coordinate (e.g., S-Pen side button held). */
  eraseAt(worldX: number, worldY: number, radiusWorld: number): InkStroke[];

  /** Renders ink strokes in the current viewport transform on the 2D canvas context. */
  render(ctx: CanvasRenderingContext2D, viewport: ViewportTransform): void;
}

/**
 * Placeholder implementation shipped in v0.1.0 so the render pipeline and
 * `.canvas` `x-canvas-2d.inkStrokes` storage contract remain active and testable.
 */
export class ReservedInkLayer implements IInkLayer {
  private _enabled = false;
  private strokes: InkStroke[] = [];

  get enabled(): boolean {
    return this._enabled;
  }

  setEnabled(enabled: boolean): void {
    this._enabled = enabled;
  }

  setStrokes(strokes: InkStroke[]): void {
    this.strokes = [...strokes];
  }

  getStrokes(): readonly InkStroke[] {
    return this.strokes;
  }

  beginStroke(_worldPoint: InkPoint): void {
    // Reserved for InkLayer milestone
  }

  appendPoints(_worldPoints: InkPoint[]): void {
    // Reserved for InkLayer milestone
  }

  endStroke(): InkStroke | null {
    return null;
  }

  eraseAt(_worldX: number, _worldY: number, _radiusWorld: number): InkStroke[] {
    return [];
  }

  render(_ctx: CanvasRenderingContext2D, _viewport: ViewportTransform): void {
    // Reserved: will render world-space S-Pen strokes above cards in InkLayer milestone
  }
}
