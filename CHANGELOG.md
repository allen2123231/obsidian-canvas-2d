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
