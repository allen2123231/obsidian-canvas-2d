# Changelog

All notable changes to this project will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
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
