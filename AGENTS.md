# AGENTS.md — AI & Developer Continuity Guide

> **Read this file first** whenever resuming this repository on a new machine or with a new AI coding agent (Antigravity, Claude Code, Codex, Cursor, Gemini CLI, etc.).

## 1. Project Mission
**Canvas 2D Pro (`obsidian-canvas-2d`)** is an Obsidian community plugin with its own HTML5 2D rendering/editing engine. Its accepted next direction is a custom primary board format, `.canvas` import/export, and read-only article previews with a dedicated board editor. Current runtime still uses standard JSON Canvas 1.0 files. It targets 120Hz tablets (not yet accepted as stable 120fps; primary device Samsung Galaxy Tab S11, `2960×1848`, DPR `1.75`, Android 16, S-Pen) and integrates these Canvas Enhance semantics:
- Collapsible Groups (`⊖` / `⊕`) with 120fps spring animations
- Mindmap 4-direction subtree collapse/expand
- 3-tier Zoom LOD Overview Mode (matching Canvas Enhance Overview Mode)
- Reserved **S-Pen Freehand Annotation Layer (`InkLayer`)** with hardware palm rejection (`pointerType === "pen"` vs `"touch"`)

### Non-Negotiable Product Decisions (Locked)
1. **Custom Primary Format + Canvas Exchange (accepted target, implementation pending)**: The user explicitly superseded the former mandatory `.canvas` primary format on 2026-12-01 (ADR-010). Own a versioned, documented primary board format; use the versioned `.llc2d` schema in [docs/PRIMARY_BOARD_FORMAT.md](docs/PRIMARY_BOARD_FORMAT.md). Retain non-destructive `.canvas` import/export with explicit conversion/loss reports. Preserve unknown primary data and existing Canvas metadata; never promise lossless export of unsupported new features.
2. **Independent Canvas + Article Board Previews**: Work with Canvas core and other Canvas plugins disabled. Native Canvas is optional. Reading view and Live Preview paint the saved `.llc2d` without edit handlers. Use Open board or a desktop mouse double-click to open the full editor. Tablet and pen users open via the button. Return to article saves and restores the reading position. Retain legacy routing for `.canvas`.
3. **S-Pen `InkLayer` Reserved From Day 1**: Keep `IInkLayer` (`src/render/InkLayer.ts`) and `x-canvas-2d.inkStrokes` (`src/core/types.ts`) clean and intact across all refactors.
4. **Antigravity Nord Aesthetic**: Derive colors dynamically from Obsidian CSS variables (`--canvas-background`, `--text-normal`, `--color-accent`, Canvas 1–6 palette) with Antigravity Nord fallbacks (`#2E3440`, `#383D49`, `#D4DAE5`, `#88C0D0`).

---

## 2. Current Status & Next Tasks
> **ALWAYS update this section AND `docs/DEVLOG.md` before finishing any coding session or merging a PR.**

- **Framing toolbar**: Fit whole board, Cancel framing and Apply framing are the only actions shown while framing. Labels are in English. Tab S11 isolated vault verified the icon set and cancellation.

- **Article framing**: Live Preview's framing icon enables local pan and pinch until Done or Cancel. Saved references retain their own camera. Resizing preserves the scale and upper edge. Tab S11 test vault passed native pan/resize, CDP pinch, and Cancel checks.

- **Article resize**: Live Preview scrolls the note while the grip is held near the bottom. The frame has a 240 px minimum. Tab S11 native injected touch passed 1200 px, persisted 3871 px, and preserved the board bytes. Reading view uses the saved height. Both modes render only near the visible area.

- **Article preview settings**: Live Preview provides a height slider and drag-to-crop dialog. It updates only the selected Markdown reference. Reading view keeps the saved framing and hides its controls. The Open board action uses an icon. Desktop checked duplicate references; Tab S11 verified native injected crop gestures in the isolated vault.

- **Tablet header QA**: Return to article uses a document icon. Header actions with the hidden attribute stay hidden on mobile, including Native Canvas on `.llc2d`. Both were verified in the Tab S11 isolated vault.

- **Current Version**: `0.4.0` published on 2026-12-01. PR #8 merged, 119 tests and GitHub CI passed, and three release assets were verified. See [QA-001 evidence](docs/QA-001-20261201.md).
- **Accepted Development Plan (2026-12-01)**: Read [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) before implementing or changing format/embedding tasks (ADR-010). User-approved order: v0.3.0 editing closeout → v0.4.0 independent board/custom format/Canvas exchange (IND-000) → v0.5.0 article board previews (EMB-000). All TickTick titles place bracketed codes first, including version parents; retain stable IDs. Unassigned proposals belong under FUT-000, with overlapping menu notes under SPEN-002. EDIT-001 and COMPAT-001 are completed only for documented tablet fixtures; REL-001 and its v0.3.0 parent are completed; PR #7, Issue #4 and release evidence are in the closeout report. PERF-001 stays deferred. New features remain pending; preserve existing 111-test source and dated device evidence. No dates assigned.
- **Active Milestone**: v0.5.0 on `feat/p5-article-boards`. [QA-002](docs/QA-002-20261202.md) records Tab S11 physical pen scroll in both article modes plus save and return checks. Typecheck, 129 tests and production build passed.
- **Article Block Controls**: The Live Preview trash icon removes the selected Markdown reference. Tab S11 verified note Undo, intact source bytes, in-place framing saves and distinct mobile toolbar icons for both insertion commands. Typecheck, 125 tests and production build passed.
- **Gesture Profiling (2026-11-30)**: separated native ADB pan / card drag: gfxinfo P90 11ms / 11ms, JS renderer P90 0.9ms / 1.0ms, edit-delta P90 0.1ms. Verified CDP-synthetic pinch: gfxinfo P90 14ms, renderer P90 1.7ms; not a native-touch acceptance result. Last-120-frame timing points to the submission-to-GPU-completion interval (P90 ~9.3–12.9ms), not a demonstrated JS editing bottleneck. Manual pinch attempts were contaminated; do not certify them as isolated. Runtime probes removed and viewport restored. Next: trace WebView/RenderThread/GPU stages before changing visual effects; details in the Phase 3 benchmark.
- **Latest Manual Performance Sample (2026-11-30)**: user-reported pan/pinch/drag completed; 6,136 frames, 47 janky (0.77%), P50 6ms / P90 13ms / P95 16ms / P99 24ms. Same Obsidian process and approximately 120Hz display mode. Jank target passes using the current counter, but P90 fails the 8.33ms goal; stable 120fps is not established. Profile each gesture separately next; see benchmark report for legacy counters and measurement limits.
- **Phase 3 GitHub Handoff**: PR #7 merged `feat/p3-editing-spen` into main at `88b843c46b25f88afc1c77f8907bd43c4df50217`; tag/release `0.3.0` points to that commit. Documentation-only closeout follows on main. TickTick v0.3.0 parent and REL-001 are completed; future tasks remain planned. Preserve dated tablet build hashes.
- **Figma 1:1 Design System & Interaction Matrix (2026-11-30)**: Editable Figma Design file [`Canvas 2D Pro — V1 Nord Frost (Tablet)`](https://www.figma.com/design/D56U3yJYnL8b54BsvQXc12) (File Key: `D56U3yJYnL8b54BsvQXc12`, Team: `劉宇倫's team` / `team::1278922493345961026`) created via Figma MCP and aligned 1:1 against live Tab S11 Ultra ADB captures + runtime specimens (`#2E3440` canvas background, Obsidian tablet chrome, Phase 3 dual-tier bottom toolbar, selection handles, and arrowed Bezier edges). Four pages:
  1. `01 · Foundations & Tokens` (`0:1`): `Primitives` (19), `Semantic` (19, aliased with scopes & CSS `var(--...)` code syntax), `Metrics` (11), 6 Text Styles (`Noto Sans TC` / `Geist` / `JetBrains Mono`), and Specimen Board (`2:60`).
  2. `02 · Components & Variants` (`1:2`): `FrostControlButton` (`3:13`), `SpatialCard` (`3:60`), `GroupContainer` (`3:87`), `TabletHUD` (`3:88`), `EdgeLabelPill` (`3:99`), `BottomCreationDock` (`13:6`, V2 4-btn `r=16` 3D dock: Text/File/Group/Marquee), `SelectionActionBar` (`13:25`), `SelectionHandle` (`13:44`), `RuntimeCard` (`13:60`), `CardShape` (`25:31`, 6 Nord Frost shapes), `FollowCardToolbar` (`25:32`, `r=16` 3D 6-btn above-card bar), `ShapePickerPopover` (`25:60`, 2×3 shape switcher), and `EdgeSelectedToolbar` (`40:10`, `r=16` 3D 4-btn edge bar).
  3. `03 · Tablet Screens (Tab S11)` (`1:3`): 3 editable `1691×1056` runtime-aligned screens — Overview full board (`14:242`), Phase 3 live editing/selection (`14:437`), and Collapsed Stack + 3-Tier LOD (`14:631`).
  4. `04 · Interaction States & Flows` (`18:2`, board `18:3`): 7-swimlane interaction matrix — Bands 01–06 document shipped Phase 1–3 states plus Band 02's finalized `4-WAY PUSH` (4-direction group expand push-aside + memory pull-back, priority Down > Right > Up/Left, 24px gap); Band 07 (`27:115`) locks the **V2 Finalized Tablet Spec**: `r=16` 3D floating 6-btn toolbar ABOVE card (`120ms` fade-in, bottom dock auto-fades; persistent `Undo/Redo` in top header), 4-corner resize + Lark-style 4-way blue quick-branch/connect dots (auto-hidden below `140px` projected width; Mindmap `−` moved into `⋯`), lossless `styleAttributes.shape` 6-shape switching (centered compact text on non-rectangles, rectangular editor + Auto-Pan above soft keyboard), `EdgeSelectedToolbar` + draggable reconnect endpoints, optimistic delete + 4s Undo toast, and S-Pen side-button split (blank drag = marquee, selected card tap = 0ms radial wheel).
- **Stitch runtime sync**: Project `716278935427476617` shows the actual `MCP Toolkit 總覽.canvas` in 2D Engine on Tab S11 (`aa9c571b667a46dca2ab113054c2d791`, tracked source `.stitch/designs/mcp-toolkit-tab-s11-runtime.png`) beside a 10-state element specimen board (`ce75ffb167374b85896c672281af6f3f`, tracked source `.stitch/designs/phase3-runtime-specimens.png`) built exclusively from unscaled real-device screenshot crops. Both screen PNGs were read back from Stitch and matched local captures byte-for-byte. These specimens are pixel-faithful image references, not separately editable vector/DOM components. Runtime design system `assets/16278668924264424601` is visible; its auto-generated Material palette still reports `#0d131e` as background, despite the screenshot and design text specifying the actual `#2E3440`. Treat the screenshots and runtime source as authoritative. Older conceptual board/design system are hidden. `docs/DESIGN.md` § Runtime reference is the current visual specification. The tracked `.stitch/designs/mcp-toolkit-tablet.png` is a historical concept, not a runtime capture.
- **Locked Visual Design System (V1 Nord Frost — Apple × Antigravity)**:
  - Single source of truth: `docs/DESIGN.md` runtime section + Stitch real-device reference (Project ID: `716278935427476617`, Screen ID: `aa9c571b667a46dca2ab113054c2d791`). The older local PNG is superseded.
  - **Idle Reading**: 0 collapse buttons visible; frameless Apple group labels (`● Title`); unified `r = 14` Frost cards with vertical gradient & `1px` top specular highlight.
  - **Contextual Reveal (Tap-to-Select / S-Pen Hover)**: Pure-icon non-white V1 Nord Frost circular buttons (`#2E3847` fill + `accent` rim) — `⌃` immediately beside group title (zero Chinese text) and `−` at mindmap outgoing edge anchors.
  - **Collapsed States**: Groups fold into V1 Nord Frost **iOS Notification Stack** (1 delicate recessed stack sheet behind + frost gradient + muted count + circular `›`); mindmap subtrees fold into a V1 Nord Frost circular count orb.
- **Immediate Next Steps for Next AI**:
  1. Follow ADR-010 and the v0.5.0 scope in `docs/DEVELOPMENT_PLAN.md`. Verify the v0.5.0 release assets against the [QA-002 record](docs/QA-002-20261202.md).
  2. Preserve the corrected runtime/disk distinction in `src/core/CanvasPersistence.ts` and ADR-006. Native round-trip and user-confirmed IME/S-Pen/Undo/Redo checks have evidence; alternative keyboards and overlapping/large-document scenarios remain outside the fixture acceptance. Group labels edit inline; file paths and URLs use native dialogs. File/link body taps select; Detail badges/double-tap and toolbar entries open links.
  3. Keep performance investigation deferred under **PERF-001** until reprioritized. P90 still exceeds 8.33ms; no stable-120fps acceptance or performance fix is claimed. Keep future performance work separate from the completed Issue `#4` functional scope.
  4. Overview emoji duplicate-dot polish is implemented with regression coverage. Ink visibility is available in the S-Pen side-button menu; actual freehand drawing remains reserved for a future milestone.

---

## 3. Repository Map
- `src/main.ts` — Plugin lifecycle, view registration, tablet auto-open hook, toggle command
- `src/view/Canvas2DView.ts` — Obsidian `TextFileView` hosting the `<canvas>` surface & overlay layer
- `src/core/types.ts` — Lossless JSON Canvas 1.0 types + `InkLayer` reserved schema
- `src/core/CanvasDataStore.ts` — Parse / serialize with unknown-field passthrough
- `src/core/EditingSession.ts` — Gesture transactions, bounded lossless Undo/Redo, move/resize/create/connect operations
- `src/core/AlignmentEngine.ts` — Zoom-independent edge/center drag snapping and transient guide geometry
- `src/view/CardPropertiesModal.ts` — On-demand native group name / file path / link URL editor
- `docs/FOLLOW_UP.md` — Deferred performance investigation and editing acceptance checklist
- `src/render/InkLayer.ts` — Reserved S-Pen freehand ink layer contract
- `src/settings/PluginSettings.ts` — User settings & Settings Tab
- `tests/` — Vitest unit tests (must stay 100% green before any push)
- `scripts/deploy-adb.ps1` — Build + push `main.js`, `manifest.json`, `styles.css` to Tab S11
- `docs/ARCHITECTURE.md` — Deep technical architecture & rendering pipeline
- `docs/DECISIONS.md` — Architecture Decision Records (ADRs)
- `docs/DEVELOPMENT_PLAN.md` — Accepted independent-format and editable-article plan, dependencies, acceptance and TickTick mapping
- `docs/DEVLOG.md` — Chronological session-by-session engineering log
- `docs/HANDOFF.md` — Step-by-step setup guide for a brand-new machine

---

## 4. Essential Commands
> On Windows PowerShell with restricted execution policy, prefer `npm.cmd` over `npm`.

```powershell
# Install dependencies
npm.cmd ci

# Typecheck + unit tests + production bundle (CI gate)
npm.cmd run typecheck
npm.cmd test
npm.cmd run build

# Watch mode during development
npm.cmd run dev

# Build and deploy directly to Samsung Tab S11 over ADB
powershell -ExecutionPolicy Bypass -File scripts/deploy-adb.ps1 -RestartObsidian
```

---

## 5. Engineering & Git Rules
- **Branching**: Never develop large features directly on `main`. Use `feat/<phase>-<topic>` or `fix/<topic>`, verify `typecheck` + `test` + `build` pass, then merge via PR.
- **Commits**: Use Conventional Commits (`feat:`, `fix:`, `perf:`, `refactor:`, `test:`, `docs:`, `chore:`).
- **Continuity Hygiene**: Every merged PR MUST update:
  1. `docs/DEVLOG.md` (what changed, test/benchmark numbers, open items)
  2. `AGENTS.md` §2 ("Current Status & Next Tasks")
  3. `CHANGELOG.md` (under `[Unreleased]`)
  4. `docs/DECISIONS.md` if any architectural decision was made or changed
