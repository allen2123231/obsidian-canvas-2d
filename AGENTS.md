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

- **Current Version**: `0.1.0-alpha.1` (Phase 1 & Phase 2 merged into `main`; Issues `#1`, `#2`, `#3` closed)
- **Active Milestone**: **`v0.3.0` — Phase 3: Editing & S-Pen Polish** (Issue `#4`)
- **Locked Visual Design System (V1 Nord Frost — Apple × Antigravity)**:
  - Single source of truth: `docs/DESIGN.md` + Google Stitch reference screen `.stitch/designs/mcp-toolkit-tablet.png` (Stitch Project ID: `716278935427476617`, Screen ID: `aa9c571b667a46dca2ab113054c2d791`).
  - **Idle Reading**: 0 collapse buttons visible; frameless Apple group labels (`● Title`); unified `r = 14` Frost cards with vertical gradient & `1px` top specular highlight.
  - **Contextual Reveal (Tap-to-Select / S-Pen Hover)**: Pure-icon non-white V1 Nord Frost circular buttons (`#2E3847` fill + `accent` rim) — `⌃` immediately beside group title (zero Chinese text) and `−` at mindmap outgoing edge anchors.
  - **Collapsed States**: Groups fold into V1 Nord Frost **iOS Notification Stack** (1 delicate recessed stack sheet behind + frost gradient + muted count + circular `›`); mindmap subtrees fold into a V1 Nord Frost circular count orb.
- **Immediate Next Steps for Next AI**:
  1. *(Quick polish)* In `src/render/Canvas2DRenderer.ts`, skip drawing the extra Overview status dot when a card title already begins with a colored circle emoji (`🟢`/`🔵`/`🟣`/`🟡`/`⚪`/`🎯`).
  2. Begin **Milestone `v0.3.0` (Phase 3 — Issue `#4`)** on a new branch `feat/p3-editing-spen`:
     - Card & group drag/resize (S-Pen precision + touch selection handles)
     - Double-tap `text` card → mount single lightweight on-demand DOM editor in `.canvas-2d-overlay-layer`
     - Bottom floating creation dock (add text/file/group cards) + drag-to-connect edges
     - Undo/Redo stack + debounced lossless `.canvas` write-back (`CanvasDataStore`)
     - S-Pen side-button actions & `InkLayer` toggle readiness (`src/render/InkLayer.ts`)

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
