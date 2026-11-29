# Development Log (`DEVLOG.md`)

> Chronological record of engineering sessions, real-device benchmarks, and handoff state.
> Append a new dated entry at the top (or bottom—keep consistent; newest-first below) after every meaningful milestone or session.

---

## 2026-11-29 — Session 3: Phase 1 Merged (`#5`) & Phase 2 Canvas Enhance Collapse (`feat/p2-canvas-enhance-collapse`)

### Completed Today
- Merged PR `#5` (`feat/p1-mvp-2d-viewer`) into `main` with GitHub Actions CI green (closing Issues `#1` and `#2`).
- Improved `src/main.ts` with per-leaf `nativePreferredLeaves` / `seenLeaves` tracking so users can keep a Native Canvas tab and a 2D Engine tab open side-by-side without the Native tab being bounced back.
- Implemented **Phase 2 (`v0.2.0` — Issue `#3`)** on branch `feat/p2-canvas-enhance-collapse`:
  - `src/core/GraphEngine.ts`:
    - Collapsible Groups (`⊖` / `⊕`) using exact `canvas-enhance` v1.0.13 schema (`collapsed: true` + `collapsedData` with relative coordinates, ADR-006), plus external edge routing to collapsed group anchors.
    - Cycle-safe 4-direction Mindmap subtree collapse (`mindmapCollapsed: EdgeSide[]`) with descendant count badges (`+N`).
  - `src/render/AnimationEngine.ts`: 240ms quintic ease-out 120fps animations for group height transitions and card fade-in on expand (0% idle CPU).
  - Wired collapse toggles & S-Pen hover states across `Canvas2DRenderer.ts`, `InputController.ts`, and `Canvas2DView.ts` with debounced lossless `.canvas` persistence (`requestSave()`).
- Refined visual design to **V1. 冰藍微光 (Nord Frost — Apple × Antigravity)** and fixed group collapse discoverability/hit-testing:
  - Authored `docs/DESIGN.md` and generated a matching 11-inch tablet reference screen in Google Stitch (`projects/716278935427476617`, saved to `.stitch/designs/mcp-toolkit-tablet.png`).
  - Contextual-reveal UX: 0 collapse buttons during idle reading; pure-icon non-white circular V1 Nord Frost buttons (`⌃` immediately beside group title, `−` at mindmap anchors) appear only on select or S-Pen hover; collapsed groups render as V1 Nord Frost **iOS Notification Stack**.
  - Synced `groupToggleRects` / `groupHeaderRects` directly from rendered coordinates in `Canvas2DRenderer.ts` so wide groups (`2760px` timeline) collapse/expand reliably on tablet touch.
  - Unified all cards (`text`, `file`, `link`) across Overview / Compact / Detail LOD (`r = 14`, Frost vertical gradient, `1px` top specular sheen, subtle cyan `[[wikilink]]` pills, full-pill edge labels).
- Added unit tests (`tests/graphEngine.test.ts`): **4 test files, 13/13 tests passing**, `typecheck` 0 errors, `main.js` bundle `45.4 KB`.
- Deployed to Samsung Tab S11 and verified live V1 Nord Frost rendering + group collapse/expand.

### Next Session Plan (Milestone `v0.3.0` — Phase 3: Issue `#4`)
1. Minor visual polish: skip drawing the extra Overview status dot when a card title already starts with a color-circle emoji (`🟢`/`🔵`/`🟣`/`🟡`/`⚪`/`🎯`).
2. Cut branch `feat/p3-editing-spen` and implement card/group drag & resize, double-tap on-demand DOM text editor, bottom creation dock, drag-to-connect edges, Undo/Redo stack, and S-Pen precision editing polish.

---

## 2026-11-29 — Session 2: Phase 1 MVP 2D Viewer (`feat/p1-mvp-2d-viewer`) & Tab S11 Live Benchmark

### Completed Today
- Reconnected wirelessly to **Samsung Galaxy Tab S11** via ADB, pulled real vault canvas `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas` (35 nodes, 15 edges), and inspected `canvas-enhance` v1.0.13 collapse metadata (`collapsed` / `collapsedData` / `mindmapCollapsed`).
- Recorded **ADR-006** in `docs/DECISIONS.md` for 100% `canvas-enhance` schema compatibility.
- Implemented Phase 1 core modules (Issues `#1` & `#2`):
  - `src/core/Viewport.ts`: World↔Screen transforms, cursor-anchored `zoomAt`, `fitToBounds`, and bounding-box viewport culling.
  - `src/render/ThemePalette.ts`: Live Obsidian CSS variable extraction (handling RGB triplets) with Antigravity Nord fallbacks.
  - `src/render/TextLayoutCache.ts`: Markdown-lite parser (`#`–`###`, bullets, `**bold**`, `` `code` ``, `[[wikilinks|alias]]`) + CJK/Latin line-wrap cache + wikilink hitboxes (0 `measureText` calls during pan/zoom).
  - `src/render/Canvas2DRenderer.ts`: HiDPI backing store (`desynchronized: true`, `alpha: false`), dirty-flag RAF loop, viewport culling, groups, cubic Bezier edges + arrowheads + edge labels, 3-tier Zoom LOD (Overview / Compact / Detail), and reserved `IInkLayer` render hook.
  - `src/input/InputController.ts`: 1-finger inertial pan (120Hz frame-rate independent friction), 2-finger midpoint pinch-zoom, S-Pen hover & palm-rejection routing, tap navigation for `[[wikilinks]]` / `file` / `link` nodes, and double-tap background to fit-to-view.
  - `src/view/Canvas2DView.ts` + `styles.css`: Wired `ResizeObserver`, `css-change` palette sync, Fit-to-View header action, and bottom-right `+` / `−` / `⊡` HUD.
- Added unit tests (`tests/viewport.test.ts`, `tests/textLayoutCache.test.ts`): **3 test files, 11/11 tests passing**, `typecheck` 0 errors, `main.js` bundle **`32.8 KB`**.
- Deployed to Samsung Galaxy Tab S11 via `scripts/deploy-adb.ps1`, verified live auto-open in Overview & Detail LOD modes, and recorded `dumpsys gfxinfo` benchmark (`docs/benchmarks/tab-s11-phase1.md`):
  - **Total frames rendered**: `1,182`
  - **Janky frames**: **`0 (0.00%)`**
  - **50th percentile**: **`6ms`** (down from `10–11ms`, inside 120Hz `8.33ms` budget)

### Next Session Plan (Milestone `v0.2.0` — Phase 2: Canvas Enhance & 120Hz)
1. Merge `feat/p1-mvp-2d-viewer` PR into `main` (closing Issues `#1` and `#2`) and tag `v0.1.0` if ready.
2. Implement `GraphEngine` for Collapsible Groups (`⊖` / `⊕`, compatible with `canvas-enhance` `collapsed` + relative `collapsedData`) and 4-direction Mindmap subtree collapse (`mindmapCollapsed`) with 240ms spring animations.
3. Add optional offscreen bitmap caching / GPU profiling to push 90th percentile frame time below `8.3ms` on Tab S11.

---

## 2026-11-29 — Session 1: Tablet UX Audit & `obsidian-canvas-2d` Repo Initialization

### Context & Motivation
- Connected wirelessly via ADB to **Samsung Galaxy Tab S11** (`2960×1848`, 280 dpi / DPR `1.75`, Android 16 `targetSdk=36`, Obsidian `1.15.1`).
- Audited the vault `/sdcard/Documents/McpToolkit` (`AnuPpuccin` theme + `antigravity-nord.css` + `canvas-enhance-clean-toggles.css`).
- Fixed tablet CSS UX issues (status bar overlap, symmetrical 20px frame, 0ms Antigravity-style squeeze sidebars, Properties label width, codeblock flair overlap, toggle contrast, and removed mobile `backdrop-filter` & SVG `clip-path`).
- Measured real-device DOM Canvas performance after CSS optimizations via `dumpsys gfxinfo`:
  - Before GPU CSS cleanup: 95th percentile `24ms`, 90th `20ms`, 50th `11ms`.
  - After GPU CSS cleanup: 95th percentile `15ms`, 90th `14ms`, 50th `10ms` (still slightly above 120Hz `8.33ms` budget due to DOM+SVG Canvas + `Canvas Enhance` JS observers).
- Decided to build **Option 2**: a dedicated **JSON Canvas 2D Engine plugin (`obsidian-canvas-2d`)** combining 120Hz HTML5 2D Canvas rendering with `Canvas Enhance` collapse/LOD semantics and S-Pen readiness.

### Completed Today
- Installed GitHub CLI (`gh` v2.106.0) on Windows.
- Scaffolded `obsidian-canvas-2d` (`v0.1.0-alpha.1`) with:
  - TypeScript strict config + `esbuild` bundler + `vitest` unit test runner
  - Lossless `CanvasDataStore` + JSON Canvas 1.0 types + reserved `IInkLayer` / `x-canvas-2d.inkStrokes` schema
  - `Canvas2DView` skeleton + `autoOpenOnTablet: true` hook + Native ↔ 2D toggle command
  - GitHub Actions CI (`ci.yml`) and BRAT-compatible Release (`release.yml`)
  - ADB deployment script (`scripts/deploy-adb.ps1`)
  - Continuity docs (`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DEVLOG.md`, `docs/HANDOFF.md`)

### Next Session Plan (Milestone `v0.1.0` — Phase 1)
1. Reconnect ADB to Tab S11, pull `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas`, and inspect exact `canvas-enhance` metadata keys (document as ADR-006).
2. Implement `Canvas2DRenderer` (HiDPI, viewport culling, CJK text layout cache, groups, cards, Bezier edges & labels, Antigravity Nord theme colors).
3. Implement `InputController` (1-finger inertial pan, 2-finger pinch-zoom, tap-to-open `[[wikilinks]]` and `file` nodes, S-Pen pointer separation).
4. Deploy to Tab S11 and record first `dumpsys gfxinfo` 120Hz benchmark comparison vs native DOM Canvas.
