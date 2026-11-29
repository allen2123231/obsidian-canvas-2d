const DEFAULT_DURATION_MS = 240;

interface GroupHeightAnim {
  fromHeight: number;
  toHeight: number;
  startTime: number;
  duration: number;
  currentHeight: number;
}

interface NodeFadeAnim {
  startTime: number;
  duration: number;
  alpha: number;
}

/** Smooth spring-like cubic ease-out curve tuned for 120Hz tablet animations. */
function easeOutQuint(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv * inv * inv;
}

/**
 * Lightweight 120fps animation engine for collapsible group height transitions
 * and card fade-in on expand. Zero CPU cost when idle.
 */
export class AnimationEngine {
  private groupHeights = new Map<string, GroupHeightAnim>();
  private nodeFades = new Map<string, NodeFadeAnim>();

  public animateGroupHeight(
    groupId: string,
    fromHeight: number,
    toHeight: number,
    duration = DEFAULT_DURATION_MS,
  ): void {
    const now = performance.now();
    this.groupHeights.set(groupId, {
      fromHeight,
      toHeight,
      startTime: now,
      duration,
      currentHeight: fromHeight,
    });
  }

  public animateNodesFadeIn(
    nodeIds: Iterable<string>,
    duration = DEFAULT_DURATION_MS,
  ): void {
    const now = performance.now();
    for (const id of nodeIds) {
      this.nodeFades.set(id, {
        startTime: now,
        duration,
        alpha: 0,
      });
    }
  }

  public clear(): void {
    this.groupHeights.clear();
    this.nodeFades.clear();
  }

  public get isActive(): boolean {
    return this.groupHeights.size > 0 || this.nodeFades.size > 0;
  }

  public getAnimatedGroupHeight(groupId: string, fallbackHeight: number): number {
    const anim = this.groupHeights.get(groupId);
    return anim ? anim.currentHeight : fallbackHeight;
  }

  public getNodeAlpha(nodeId: string): number {
    const anim = this.nodeFades.get(nodeId);
    return anim ? anim.alpha : 1;
  }

  /**
   * Advances all active animations. Returns `true` if another frame should be scheduled.
   */
  public step = (now: number): boolean => {
    for (const [id, anim] of this.groupHeights.entries()) {
      const t = Math.min(1, Math.max(0, (now - anim.startTime) / anim.duration));
      const eased = easeOutQuint(t);
      anim.currentHeight =
        anim.fromHeight + (anim.toHeight - anim.fromHeight) * eased;
      if (t >= 1) {
        this.groupHeights.delete(id);
      }
    }

    for (const [id, anim] of this.nodeFades.entries()) {
      const t = Math.min(1, Math.max(0, (now - anim.startTime) / anim.duration));
      anim.alpha = easeOutQuint(t);
      if (t >= 1) {
        this.nodeFades.delete(id);
      }
    }

    return this.isActive;
  };
}
