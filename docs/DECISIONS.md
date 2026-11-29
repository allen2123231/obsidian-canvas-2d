# Architecture Decision Records (ADRs)

This log records key technical decisions, alternatives considered, and rationale so future sessions (on any computer or with any AI) never have to re-litigate settled choices.

---

## ADR-001: Native HTML5 2D Canvas Over PixiJS / Konva
- **Date**: 2026-11-29
- **Status**: Accepted
- **Context**: Obsidian's DOM+SVG Canvas drops below 120Hz on Samsung Tab S11 (`2960×1848`) when rendering 25+ Markdown cards + SVG edges + Canvas Enhance hooks. We need a 2D rendering engine inside an Obsidian plugin.
- **Decision**: Use the native browser HTML5 `<canvas>` 2D API with `desynchronized: true`, HiDPI backing store, viewport culling, and a custom CJK text-layout cache.
- **Alternatives Considered**:
  - *PixiJS (WebGL)*: Heavy dependency (~500KB+), crisp CJK dynamic text rendering in WebGL requires complex bitmap/atlas management.
  - *Konva*: Adds ~150KB+ scene-graph overhead duplicating our own `CanvasDataStore` + `GraphEngine`.
- **Consequences**: Tiny bundle (< 100KB), full control over CJK wrapping & Antigravity Nord styling, zero idle CPU via dirty-flag RAF loop.

---

## ADR-002: Lossless JSON Canvas 1.0 Passthrough & Reserved `x-canvas-2d` Namespace
- **Date**: 2026-11-29
- **Status**: Accepted
- **Context**: Users sync vaults across Windows PC (Native Obsidian Canvas) and Android Tablet (Canvas 2D Pro). Data corruption or stripped plugin metadata is unacceptable.
- **Decision**: All TypeScript interfaces include `[key: string]: unknown`. `CanvasDataStore` preserves unknown top-level, node-level, and edge-level properties verbatim. Future S-Pen ink data is stored under an optional `"x-canvas-2d"` top-level object.
- **Consequences**: 100% bidirectional compatibility with native Obsidian Canvas and other Canvas plugins; enforced by automated round-trip tests in `tests/canvasDataStore.test.ts`.

---

## ADR-003: Tablet Auto-Open Default With One-Tap Native Fallback
- **Date**: 2026-11-29
- **Status**: Accepted
- **Context**: Primary goal is effortless 120Hz tablet reading/navigation without affecting desktop workflow.
- **Decision**: `autoOpenOnTablet` defaults to `true` and checks `Platform.isMobile`. Opening a `.canvas` on tablet automatically switches the leaf to `canvas-2d-view`. Clicking "Switch to Native Canvas" records the file path in a one-shot bypass set so the user is never bounced back.
- **Consequences**: Zero-friction tablet UX while guaranteeing immediate escape hatch to native Canvas for unsupported embeds (e.g., complex interactive plugins).

---

## ADR-004: Reserve S-Pen `InkLayer` Contract From Day 1
- **Date**: 2026-11-29
- **Status**: Accepted
- **Context**: Samsung Tab S11 includes a low-latency 4096-level S-Pen. While Phase 1–3 focus on Canvas viewing, Canvas Enhance semantics, and card editing, freehand S-Pen annotations are planned as a future milestone.
- **Decision**: Define `InkPoint`, `InkStroke`, `Canvas2DExtensionData` in `src/core/types.ts` and `IInkLayer` / `ReservedInkLayer` in `src/render/InkLayer.ts` immediately, and design `InputController` around `PointerEvent.pointerType` routing.
- **Consequences**: Adding full S-Pen freehand ink & palm rejection later requires zero architectural rewrite.

---

## ADR-005: Cross-Machine & Cross-AI Continuity Protocol
- **Date**: 2026-11-29
- **Status**: Accepted
- **Context**: Development may continue on different PCs or with different AI assistants.
- **Decision**: Maintain `AGENTS.md` (onboarding + current status), `docs/DEVLOG.md` (chronological log), `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, and `docs/HANDOFF.md` in-repo, plus GitHub Milestones/Issues and CI/CD workflows.
- **Consequences**: Any engineer or AI can clone the repo and resume productively within 2 minutes.

---

## ADR-006: Canvas Enhance (`v1.0.13`) State Schema Compatibility
- **Date**: 2026-11-29
- **Status**: Accepted
- **Context**: Inspected `canvas-enhance` v1.0.13 (`joeytoday`) and real vault file `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas` (35 nodes: 5 groups + 30 text cards, 15 edges) directly on Samsung Galaxy Tab S11.
- **Observed Schema**:
  - **Collapsible Group** (`node.type === "group"`):
    - `collapsed?: boolean`
    - `collapsedData?: { nodes: CanvasNode[]; edges: CanvasEdge[]; [key: string]: unknown }` — child node coordinates in `collapsedData.nodes` are stored **relative** to the group's `(x, y)` and offset back by `(+group.x, +group.y)` when expanded.
  - **Mindmap Subtree Collapse** (any node):
    - `mindmapCollapsed?: boolean | EdgeSide[]` — `true` or non-empty list of collapsed directions; deleted when no directions remain collapsed.
  - **Obsidian / Canvas Enhance Edge & Document Metadata**:
    - Edge fields: `fromFloating?: boolean`, `toFloating?: boolean`, `styleAttributes?: { path?: string | null; pathfindingMethod?: string }`
    - Document field: `metadata?: { version?: string; frontmatter?: Record<string, unknown> }`
- **Decision**: Preserve all of these fields verbatim through `CanvasDataStore` (Phase 1), and adopt the exact `collapsed` / `collapsedData` / `mindmapCollapsed` representation in Phase 2 (`v0.2.0`) so collapsing a group or mindmap subtree on Tab S11 stays 100% compatible with `canvas-enhance` on Desktop Obsidian.
- **Consequences**: Zero vendor lock-in and seamless round-trip between Desktop (`canvas-enhance`) and Tablet (`obsidian-canvas-2d`).
