# Changelog

All notable changes to this project will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.0] - 2026-12-02

### Added

- Read-only `.llc2d` previews in Reading view and Live Preview. Open the full editor with the board icon or a desktop mouse double-click. The document icon saves and restores the article position.
- Insert a new or existing board with separate commands and mobile toolbar icons. Moving a board or folder updates references. Missing boards show their path for recovery.
- Resize the article frame in Live Preview by dragging its bottom grip. Holding the grip near the screen bottom scrolls the note and extends the frame without a fixed maximum height.
- Set the visible area per reference using the three framing icons and pan, pinch, mouse wheel, or keyboard zoom. Resizing keeps the scale and top edge fixed.
- Remove an individual preview with its trash icon. The article's Undo restores it.

### Fixed

- Scroll the article when a stylus drags across a passive Live Preview board on mobile.
- Keep article board references editable and up to date when their fences are nested in callouts or indented list items.
- Keep framing saves in the preview and hide Obsidian's overlapping source-edit shortcut on its header.
- Hide unavailable full-board header actions on Obsidian Mobile.

## [0.4.0] - 2026-12-01

### Added

- Primary board tabs share committed edits and Undo/Redo, with one save queue per open file and transaction protection during text editing or dragging.

- Independent `.llc2d` board format and commands to create, open, import and export boards in Obsidian. Canvas export creates a copy and reports geometry conversion, extension compatibility and asset references. Collect directly referenced files for transfer to another vault.

### Fixed

- Primary board saves check the loaded disk revision before writing. Closing or disabling the view flushes pending edits and attempts a separate recovery copy if the original cannot be saved.

## [0.3.0] - 2026-12-01

First published plugin bundle, including the earlier viewer/collapse phases and Phase 3 tablet editing. Custom primary storage and editable article embeds are accepted future plans, not implemented features. Stable 120fps remains unverified; see PERF-001 and the dated device reports.

### Added
- Organized the complete TickTick project with code-first titles, version parents, linked proposal notes and fixture-scoped completion states; retained existing task IDs.
- Version-based development roadmap: v0.4.0 independent boards and v0.5.0 editable article boards; existing S-Pen/performance tasks retained for future versions. TickTick titles and redundant task tags cleaned up.
- Accepted development plan (ADR-010) for a custom primary format, non-destructive `.canvas` import/export, independent entry points, and directly editable article embeds in Reading view and Live Preview. Planning only; runtime implementation pending.
- Same-width resize snapping and paired horizontal brackets; width and height hints now display numeric canvas dimensions only, with no text prefix and at most one decimal. Width, bypass/Undo and numeric-rendering coverage brings the suite to 105 tests.
- Same-height resize snapping with paired `同高` brackets on the compared cards; moving equally sized, aligned cards now shows both matching outer-edge guides. Added regressions for all corners, all LOD tolerances, escape and bypass (90 total tests).
- Remaining EDIT-001 real-device workflow evidence and selected edge endpoint hit-priority regression coverage (82 total tests).
- EDIT-001 persistence/view/composition regression coverage (78 total tests) and a reusable legacy packed acceptance fixture, with dated real-device evidence distinguishing API automation from user-confirmed IME/S-Pen input.
- 4-corner card/group resize alignment snapping (`alignResizeRectangle` / `beginResize`) with 6-screen-pixel edge/center snap, transient 1px accent guides, natural escape, and regression test coverage (`66` total unit tests passing).
- Tablet Markdown Reading Enhancer (`MarkdownTabletEnhancer` + *Tablet Markdown Reading* settings): `96%` wide reading column (`56%–100%`), `125%` default proportional whole-page scale (`75%–180%` with floating `Aa` `±5%` adjuster), 120Hz GPU reading-mode pinch-to-zoom (`100%–300%`) with web-like inertial momentum, Reading-view double-tap edit guard, and horizontal side-drawer swipe shield.
- UX-001 basic interaction polish (`65` total unit tests passing): safe touch panning across unselected cards/groups with `180ms` long-press direct drag, non-leaking tap-outside inline edit dismissal, group double-tap inline label editing, and toolbar auto-fade during drag/resize/pinch gestures.
- Detail LOD (`scale ≥ 0.72`) link activation (Option 4B) with underlined inline `[[wikilink]]` tapping, File/Link top-right `↗` badges, and universal toolbar `↗` / `🔗` multi-link popover for File, Link, and Text cards at any zoom level.
- Figma Band 08 Scheme 1 in-place 7-swatch color strip inside node, multi-select, and edge floating toolbars, plus horizontal swipe shielding to prevent Obsidian Mobile side drawers from opening when swiping over toolbars.
- Marquee multi-select (`box-select` 4th button in bottom dock) with dashed union highlight and single-Undo batch move (with alignment snap), batch color, and batch delete.
- V2 tablet interaction implementation: 6 lossless card shapes (`styleAttributes.shape`) with 2×3 picker popover, 4-corner resize, 4-way Lark quick-branch/connect dots, edge selection toolbar with draggable endpoint reconnect, 4-way group expand push-aside with memory pull-back, `r = 16` 3D above-card floating toolbars, persistent header Undo/Redo, and 4s Undo delete toast (`60` total unit tests passing).
- Lark-style true inline editing for both text cards and group labels on Android tablets, escaping Obsidian Mobile soft-keyboard canvas compression with distance-aware `easeOutQuint` dolly-in centering and 3-step graceful exit.
- Basic-interaction UI/UX audit (`UX-001`) recorded in `docs/FOLLOW_UP.md`.
- Drag edge/center alignment with zoom-independent 6px snapping, transient accent guides, persistent Settings/context-menu toggle, and Alt bypass.
- Selection-only card actions: text editing, native group/file/link property dialogs, Canvas 1–6 colors, and reversible card/edge or group-frame removal preserving contained cards.
- Alignment/property/deletion/pointer regression coverage (55 total tests); deferred rendering performance follow-up and device acceptance in `docs/FOLLOW_UP.md`.
- Synced the original `MCP Toolkit 總覽.canvas` Phase 3 Tab S11 runtime reference and a 10-state, real-device screenshot specimen board to Stitch; documented the implemented component states and theme-token behavior in `docs/DESIGN.md`.
- Phase 3 initial editing: card/group drag and selected resize handles, single on-demand text editor, Nord Frost creation dock with vault-file picker, drag-to-connect edges, bounded lossless Undo/Redo, and Obsidian debounced save integration (device acceptance pending).
- S-Pen side-button editing menu and reserved InkLayer visibility toggle; stylus palm routing and cancelled-gesture rollback.
- Regression tests for editing history, pointer gestures, text editor lifecycle, and Overview emoji status indicators (41 total tests).
- Initial repository scaffold for `obsidian-canvas-2d` (`v0.1.0-alpha.1`).
- Lossless JSON Canvas 1.0 data model and `CanvasDataStore` with unit tests (`tests/canvasDataStore.test.ts`).
- Reserved S-Pen `IInkLayer` interface and `x-canvas-2d.inkStrokes` extension schema.
- Tablet auto-open hook (`autoOpenOnTablet: true`) with one-tap Native Canvas ↔ 2D Engine toggle command and header action.
- GitHub Actions CI (`typecheck`, `test`, `build`) and BRAT-compatible Release workflow.
- One-command ADB deployment script (`scripts/deploy-adb.ps1`) for Samsung Tab S11 testing.
- Cross-machine & cross-AI continuity documentation (`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DEVLOG.md`, `docs/HANDOFF.md`).
- Phase 1 HTML5 2D Canvas Viewer (`Viewport`, `ThemePalette`, `TextLayoutCache`, `Canvas2DRenderer`, `InputController`, HUD controls, and 3-tier Zoom LOD).
- Unit tests for coordinate transforms, culling, and CJK text layout caching (`tests/viewport.test.ts`, `tests/textLayoutCache.test.ts`).
- Documented `canvas-enhance` v1.0.13 collapse schema (`ADR-006`) and Samsung Tab S11 live `dumpsys gfxinfo` benchmark (`docs/benchmarks/tab-s11-phase1.md`: 0.00% jank, 6ms 50th percentile).
- Phase 2 Canvas Enhance integration: Collapsible Groups (`collapsed`/`collapsedData` schema with V1 Nord Frost iOS Notification Stack & external edge routing), cycle-safe 4-direction Mindmap subtree collapse (`mindmapCollapsed` + circular Nord Frost count orbs), and 240ms 120fps `AnimationEngine`.
- Unified Apple × Nord Frost (`V1. 冰藍微光`) card & group design system (`docs/DESIGN.md`, Google Stitch tablet reference `.stitch/designs/mcp-toolkit-tablet.png`), contextual-reveal pure-icon collapse controls, and `48×48px` tablet HUD buttons.
- Unit tests for group and mindmap collapse (`tests/graphEngine.test.ts`, 13/13 total tests passing).

### Fixed
- Release version registration now records every plugin version in `versions.json` even when the minimum Obsidian version stays unchanged; two isolated version-script regressions bring the suite to 113 tests.
- Pre-publication review fixes preserve native node/edge array order, use strict original full bounds when folding native groups, and retain opaque collapse fields for prototype-like node IDs. Regression suite now has 111 tests.
- Selected edge endpoint centers and the half of the handle overlapping a card now receive reconnect touches before card/group bodies, preventing accidental canvas panning when grabbing an endpoint.
- Native Canvas / Canvas Enhance round-trip no longer writes packed runtime group snapshots to disk: saved canvases retain absolute children, full group bounds, collapse state, internal/external edges, unknown fields and ink. Missing current-collapse version markers are supplied without overwriting existing metadata versions. Opaque collapse metadata is retained across expand/save/reopen/recollapse.
- File/link cards can be selected with the first tap to access editing controls; a subsequent tap opens the target.
- Overview cards whose titles begin with a colored-circle emoji or `🎯` no longer render a duplicate status dot or reserve extra dot spacing.
