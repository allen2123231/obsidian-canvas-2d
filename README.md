# Canvas 2D Pro (`obsidian-canvas-2d`)

High-performance **HTML5 2D Canvas engine** for native Obsidian `.canvas` (JSON Canvas 1.0) files, designed for silky **120Hz** navigation on tablets (Samsung Galaxy Tab S11 + S-Pen) while integrating **Canvas Enhance** collapse & overview workflows.

## Key Features (Roadmap)
- **100% Native `.canvas` Compatibility**: Directly reads and writes standard JSON Canvas 1.0 files with lossless unknown-field passthrough.
- **120Hz HTML5 2D Canvas Renderer**: HiDPI backing store, viewport culling, CJK text layout cache, and dirty-flag `requestAnimationFrame` loop (0% idle CPU/GPU).
- **Tablet-First Experience**: Automatically opens `.canvas` in 2D Engine on tablet/mobile (desktop remains native), with a one-tap header button to switch back to Native Canvas anytime.
- **Canvas Enhance Semantics**:
  - Collapsible Groups (`⊖` / `⊕`) with smooth 120fps spring animations
  - 4-direction Mindmap subtree collapse & expand
  - 3-tier Zoom LOD Overview Mode
- **S-Pen Native Architecture**: W3C Pointer Events (`pointerType === "pen"` vs `"touch"`) with reserved `InkLayer` architecture for pressure-sensitive annotations and palm rejection.

## Roadmap Milestones
- **`v0.1.0` (Phase 1)**: MVP 2D Viewer, CJK text cache, inertial pan & pinch-zoom, note link navigation, Native ↔ 2D toggle
- **`v0.2.0` (Phase 2)**: Collapsible groups, 4-direction mindmap collapse animations, 3-tier LOD overview, Canvas Enhance state compatibility, 120Hz Tab S11 benchmark verification
- **`v0.3.0` (Phase 3)**: Drag/resize cards, on-demand DOM double-tap editor, edge creation, Undo/Redo, lossless debounced `.canvas` save, S-Pen interaction polish

## Installation (via Obsidian BRAT)
Once `v0.1.0` is released, install via [BRAT](https://github.com/TfTHacker/obsidian42-brat) using this repository URL.

## Development Quickstart
See [docs/HANDOFF.md](docs/HANDOFF.md) for full cross-machine setup and ADB deployment instructions, or [AGENTS.md](AGENTS.md) for AI-assisted workflow guidelines.

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## License
MIT
