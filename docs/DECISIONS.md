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
  - **Collapsible Group runtime model** (`node.type === "group"`):
    - `collapsed?: boolean`
    - `collapsedData?: { nodes: CanvasNode[]; edges: CanvasEdge[]; [key: string]: unknown }` — child node coordinates in `collapsedData.nodes` are stored **relative** to the group's `(x, y)` and offset back by `(+group.x, +group.y)` when expanded.
  - **Mindmap Subtree Collapse** (any node):
    - `mindmapCollapsed?: boolean | EdgeSide[]` — `true` or non-empty list of collapsed directions; deleted when no directions remain collapsed.
  - **Obsidian / Canvas Enhance Edge & Document Metadata**:
    - Edge fields: `fromFloating?: boolean`, `toFloating?: boolean`, `styleAttributes?: { path?: string | null; pathfindingMethod?: string }`
    - Document field: `metadata?: { version?: string; frontmatter?: Record<string, unknown> }`
- **Correction (2026-12-01)**: The initial observation conflated runtime and disk formats. Installed v1.0.13 registers `collapseNodes` before native import and `expandNodes` when requesting data for disk. Its disk JSON contains absolute child nodes and all edges at the top level, original group bounds, and `collapsed: true`; `collapsedData` is an in-memory packing structure. Writing packed data directly causes native import to discard external edges. Missing `metadata.version` also triggers legacy migration that overwrites `collapsed` from `isCollapsed`. Both defects reproduced on Tab S11; see `EDIT-001-20261201.md`.
- **Decision**: `CanvasPersistence` converts native disk groups to compact relative-coordinate runtime groups on parse and expands a clone on serialization. Legacy packed files remain readable. Set the known `metadata.version = "1.0-1.0"` only when writing current collapse state with a missing version; preserve existing versions and metadata. Retain ordinary unknown document/node/edge/style fields and ink. Carry opaque operational `collapsedData` fields in `x-canvas-2d.collapsedGroupMetadata` across serialization and expand/re-collapse. Keep the reserved ink schema unchanged.
- **Consequences**: Saved `.canvas` files remain readable with child nodes and complete edges in Native Canvas, even without Canvas Enhance. Compact 2D rendering and snapshot Undo/Redo continue using the runtime model. The original seamless-compatibility claim is replaced by fixture-specific real-device evidence; larger and overlapping group cases still need acceptance. Serialization canonicalizes operational group state rather than preserving its original JSON layout byte-for-byte.
- **Pre-publication review (2026-12-01)**: Preserve native node/edge array ordering through fold/unfold because it carries stacking semantics. Disk folding uses strict full-bounds containment from a snapshot taken before nested groups compact, matching Canvas Enhance rather than the editor's center-based move-membership helper. Opaque collapse metadata uses own-property-safe access so arbitrary IDs such as `__proto__` survive. These corrections have focused regression coverage; broader device scene coverage remains bounded by the dated reports.

---

## ADR-007: Gesture Transactions, On-Demand Editor, and Obsidian Save Lifecycle
- **Date**: 2026-11-30
- **Status**: Accepted (device validation pending)
- **Context**: Phase 3 must support tablet editing and Undo/Redo without creating DOM nodes for every card or losing unknown Canvas Enhance / ink metadata.
- **Decision**: Use a view-owned `EditingSession` with at most 100 full-document JSON snapshots, taken at gesture boundaries rather than pointer moves. Treat drag, resize, text editing, creation, connection, and collapse as transactions; cancelled drags restore their snapshot. Reset history on file load/clear. Move expanded groups with a fixed member list captured at gesture start; leave collapsed child coordinates relative. Use one overlay textarea only while editing, preserving native text undo and IME inside it. Use Obsidian `TextFileView.requestSave()` for the documented 2-second debounce, finalizing the editor and cancelling incomplete gestures before the inherited file-unload save and explicit native switching.
- **Consequences**: Whole-document snapshots retain unknown nested fields and ink telemetry without designing an incomplete command schema. Snapshot history uses memory proportional to document size × retained operations; profile large documents before considering structural patches. The renderer retains its dirty-frame loop and reserved InkLayer contract. Android IME, real file persistence, and device frame times require Tab S11 acceptance.

---

## ADR-008: Transient Alignment and Contextual Card Editing
- **2026-12-01 refinement**: After selecting the nearest positional snap, show all coincident outer edges, merging duplicate spans rather than displaying only the single winning anchor. Prefer outer-edge guides over redundant center lines for equal-height/width cards. Resize compares both width and height within the existing 6-screen-pixel tolerance and shows paired horizontal/vertical dimension brackets. User's follow-up supersedes the initial `同高` text: render numbers only, using canvas-world size rounded to one decimal without trailing zeros or prefixes. Pointer travel remains unsnapped internally for natural escape. Hints remain transient renderer state, respect Settings/Alt bypass, and do not add alignment fields to `.canvas` data.
- **Date**: 2026-11-30
- **Status**: Accepted (new interactions awaiting device acceptance)
- **Decision**: Snapshot visible stationary alignment targets once per object-drag gesture; snap nearest edges/centers within 6 CSS screen pixels. Maintain the unsnapped desired position separately to prevent sticky accumulated snapping. Move expanded group members by the same correction; exclude moving members and hidden/offscreen nodes. Draw transient guides on the existing canvas and keep them out of document serialization. Provide a persistent plugin setting and Alt bypass.
- **Editing model**: Use one selection-only theme-driven icon toolbar plus native menus/dialogs, retaining the single on-demand textarea for text. Patch only native node fields; integrate color/properties/removal into `EditingSession`. Removing group frames retains children, expanding collapsed relative-coordinate data first. First tap selects file/link cards so touch users can edit before navigating; subsequent tap opens them.
- **Consequences**: No proprietary schema, DOM per card, permanent inspector, or InkLayer contract change. Candidate search is linear in visible candidates per move; target geometry is not rebuilt per event. Real device touch, dialog, and visual acceptance remains necessary. Performance tail latency remains deferred under PERF-001 and is not considered resolved by these changes.

---

## ADR-009: Independent Canvas Mode Without Native or Community Canvas Dependencies
- **Date**: 2026-12-01
- **Status**: Accepted target; implementation pending.
- **Context**: The user explicitly selected complete independence: Obsidian's built-in Canvas and other Canvas community plugins may all be disabled. The current editor owns rendering/editing/storage, but opening routes through Native Canvas and there is no direct new-canvas command. Returning to Native Canvas should not be necessary to complete the supported workflows.
- **Decision**: Develop Independent Canvas mode in the existing plugin. Supply direct `.canvas` open/new entry points and support the existing create/edit/connect/save/reopen/Undo/Redo/group workflows without those plugins installed or enabled. Retain standard `.canvas` data and lossless interoperability. Native switching becomes an optional compatibility path only when Native Canvas is available; it cannot be a prerequisite. Obsidian remains the host application.
- **Trade-off**: The plugin takes ownership of file routing, creation and missing entry-point UX rather than relying on the core Canvas view. Keeping `.canvas` compatibility costs ongoing codec/round-trip checks but lets users exchange data and leave the plugin without conversion.
- **Acceptance**: In a clean vault with the Canvas core plugin and all other Canvas community plugins disabled, new/open/edit/save/reopen and the existing editing checklist must work after restart on tablet and desktop. Test enable/disable lifecycle and documents from Native Canvas separately. Do not claim this acceptance from the prior device run, where Native Canvas and Canvas Enhance were enabled.
- **Supersession**: This replaces ADR-003/AGENTS' requirement that Native Canvas always be available as the opening/fallback route. Current code/default behavior is unchanged until this target is implemented and verified. ADR-010 subsequently replaces the primary-format/open-route assumption while preserving the independence goal.


---

## ADR-010: Custom Primary Board Format, Canvas Exchange and Article Previews
- **Date**: 2026-12-01
- **Implementation decision**: Version 1 uses `.llc2d`. A single persisted graph describes both diagram elements and content cards. The versioned envelope keeps document identity separate from the imported graph. See [primary format](PRIMARY_BOARD_FORMAT.md).
- **Article integration**: A `canvas-2d` fenced block holds a vault-relative path and optional view settings. Obsidian's Markdown code-block processor renders the same component in Reading view and Live Preview. The Markdown child owns a read-only renderer. The full-page adapter owns the editing surface and file-keyed session. The user approved the revised UX on 2026-12-01: Open board and desktop mouse double-click enter the full editor. Return saves and restores the article position. See [article boards](ARTICLE_BOARDS.md).
- **Status**: Accepted target; implementation pending.
- **Context**: The user selected a custom primary format with retained `.canvas` import/export and requires Lark-like direct editing of boards/logic diagrams inside articles. A standard exchange format cannot be assumed to represent all future editing, shape, port or ink semantics.
- **Decision**: Own a documented, versioned primary format with stable identities, unknown-field preservation and safe migrations/backups. FMT-001 selected `.llc2d` for version 1. Retain the existing Canvas codec as a non-destructive import/export boundary: import creates a new primary document, export creates an exchange copy and reports degradation/asset requirements. Preserve known legacy extension metadata and reserved ink through explicit mappings. Never overwrite the only source during conversion.
- **Document ownership**: Each board has one source document. Articles reference that source and store display settings (height/region/view), rather than duplicating scene JSON in Markdown. Article previews display the saved board. Full-page tabs share edit history and saves. Article text Undo belongs to the Markdown editor.
- **Independence**: New/open/edit/save/reopen must work inside Obsidian with native Canvas and other Canvas plugins disabled. Native viewing is optional compatibility through exchange. Independent mode remains an Obsidian plugin, not a separate application.
- **Trade-offs**: The plugin owns schema evolution, migrations, resource references, file entry points, editor integrations and multi-view save concurrency. Rich features stay fully editable in the primary file; Canvas export may flatten/degrade unsupported shapes, ports or ink with a visible report and optional asset fallback. No arbitrary custom-to-Canvas lossless guarantee is made.
- **Acceptance**: Execute MODEL/FMT/APP/DOC/IO and EMB tracks in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md), including clean-vault desktop/Tab S11, restart, rename/move, multi-article shared source, external changes, IME/S-Pen and Undo/Redo tests. Preview-only article embeds fail final acceptance. PERF-001 remains deferred; actual freehand drawing remains a separate future task.
- **Supersession**: Replaces AGENTS' former prohibition on custom extensions and the mandatory `.canvas` primary/open-route assumptions in ADR-002/ADR-009. ADR-006's legacy Canvas persistence mapping remains required at the exchange boundary; its fixture-scoped evidence does not prove the new format or inline editor. Existing implementation behavior remains unchanged until the new plan ships.
