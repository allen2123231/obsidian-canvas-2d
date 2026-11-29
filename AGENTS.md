# AGENTS.md — AI & Developer Continuity Guide

> **Read this file first** whenever resuming this repository on a new machine or with a new AI coding agent (Antigravity, Claude Code, Codex, Cursor, Gemini CLI, etc.).

## 1. Project Mission
**Canvas 2D Pro (`obsidian-canvas-2d`)** is an Obsidian community plugin that renders standard **JSON Canvas 1.0 (`.canvas`)** files using a high-performance **HTML5 2D Canvas engine** targeting **120Hz** on tablets (primary test device: **Samsung Galaxy Tab S11**, `2960×1848`, DPR `1.75`, Android 16, S-Pen), while integrating **Canvas Enhance** features:
- Collapsible Groups (`⊖` / `⊕`) with 120fps spring animations
- Mindmap 4-direction subtree collapse/expand
- 3-tier Zoom LOD Overview Mode (matching Canvas Enhance Overview Mode)
- Reserved **S-Pen Freehand Annotation Layer (`InkLayer`)** with hardware palm rejection (`pointerType === "pen"` vs `"touch"`)

### Non-Negotiable Product Decisions (Locked)
1. **100% `.canvas` Interoperability**: Never invent a proprietary file extension. Read/write standard JSON Canvas 1.0 and preserve all unknown fields losslessly (`CanvasDataStore`).
2. **Tablet Auto-Open + Instant Toggle**: On tablet/mobile (`Platform.isMobile`), `.canvas` files open in **2D Engine by default** (`autoOpenOnTablet: true`). A header action button switches to Native Canvas at any time (`Switch to Native Canvas`) without fighting the auto-open hook. Desktop stays native unless toggled.
3. **S-Pen `InkLayer` Reserved From Day 1**: Keep `IInkLayer` (`src/render/InkLayer.ts`) and `x-canvas-2d.inkStrokes` (`src/core/types.ts`) clean and intact across all refactors.
4. **Antigravity Nord Aesthetic**: Derive colors dynamically from Obsidian CSS variables (`--canvas-background`, `--text-normal`, `--color-accent`, Canvas 1–6 palette) with Antigravity Nord fallbacks (`#2E3440`, `#383D49`, `#D4DAE5`, `#88C0D0`).

---

## 2. Current Status & Next Tasks
> **ALWAYS update this section AND `docs/DEVLOG.md` before finishing any coding session or merging a PR.**

- **Current Version**: `0.1.0-alpha.1` (Repository Scaffold Complete)
- **Active Milestone**: **`v0.1.0` — Phase 1: MVP 2D Viewer & Core Navigation**
- **Immediate Next Steps**:
  1. Connect to Samsung Tab S11 over ADB and pull `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas` + inspect `canvas-enhance` collapse metadata schema (record findings in `docs/DECISIONS.md` ADR-006).
  2. Implement `src/render/Canvas2DRenderer.ts` (HiDPI backing store, viewport culling, CJK text layout cache, rounded cards, group headers, cubic Bezier edges + arrowheads + edge labels).
  3. Implement `src/input/InputController.ts` (1-finger inertial pan, 2-finger pinch-zoom around midpoint, tap hit-testing for `file` nodes and `[[wikilinks]]`, S-Pen pointer separation).
  4. Deploy to Tab S11 via `npm run deploy:adb` and record `dumpsys gfxinfo` benchmark in `docs/benchmarks/`.

---

## 3. Repository Map
- `src/main.ts` — Plugin lifecycle, view registration, tablet auto-open hook, toggle command
- `src/view/Canvas2DView.ts` — Obsidian `TextFileView` hosting the `<canvas>` surface & overlay layer
- `src/core/types.ts` — Lossless JSON Canvas 1.0 types + `InkLayer` reserved schema
- `src/core/CanvasDataStore.ts` — Parse / serialize with unknown-field passthrough
- `src/render/InkLayer.ts` — Reserved S-Pen freehand ink layer contract
- `src/settings/PluginSettings.ts` — User settings & Settings Tab
- `tests/` — Vitest unit tests (must stay 100% green before any push)
- `scripts/deploy-adb.ps1` — Build + push `main.js`, `manifest.json`, `styles.css` to Tab S11
- `docs/ARCHITECTURE.md` — Deep technical architecture & rendering pipeline
- `docs/DECISIONS.md` — Architecture Decision Records (ADRs)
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
