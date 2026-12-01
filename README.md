# Canvas 2D Pro (`obsidian-canvas-2d`)

An Obsidian board editor with its own HTML5 2D engine, designed for tablets (Samsung Galaxy Tab S11 + S-Pen) and Canvas Enhance collapse/overview workflows. Version 0.4.0 introduces independent `.llc2d` boards with shared Undo/Redo across tabs.

Create and edit `.llc2d` boards with Obsidian's Canvas core plugin disabled. Use the command palette to create a board or import a `.canvas` copy. Article editing in Reading view and Live Preview is planned for v0.5.0. See the [development plan](docs/DEVELOPMENT_PLAN.md).

## Key Features (Roadmap)
- **Canvas Exchange**: Import and export separate `.canvas` copies. The export report describes viewer differences and lists referenced vault files.
- **120Hz HTML5 2D Canvas Renderer**: HiDPI backing store, viewport culling, CJK text layout cache, and dirty-flag `requestAnimationFrame` loop (0% idle CPU/GPU).
- **Tablet-First Experience**: Automatically opens `.canvas` in 2D Engine on tablet/mobile (desktop remains native), with a one-tap header button to switch back to Native Canvas anytime.
- **Canvas Enhance Semantics**:
  - Collapsible Groups (`⊖` / `⊕`) with smooth 120fps spring animations
  - 4-direction Mindmap subtree collapse & expand
  - 3-tier Zoom LOD Overview Mode
- **S-Pen input**: Drag a card with the pen. On the tested Tab S11, hold the side button and tap the card with the tip to open the context menu. See [device acceptance](docs/QA-001-20261201.md).

## Roadmap Milestones
- **`v0.1.0` (Phase 1)**: MVP 2D Viewer, CJK text cache, inertial pan & pinch-zoom, note link navigation, Native ↔ 2D toggle
- **`v0.2.0` (Phase 2)**: Collapsible groups, 4-direction mindmap collapse animations, 3-tier LOD overview, Canvas Enhance state compatibility, 120Hz Tab S11 benchmark verification
- **`v0.3.0` (Phase 3)**: Drag/resize cards, on-demand DOM double-tap editor, edge creation, Undo/Redo, lossless debounced `.canvas` save, S-Pen interaction polish
- **`v0.4.0`**: Independent board entry points, `.llc2d`, shared document sessions, and separate `.canvas` import/export
- **`v0.5.0` (planned)**: Direct board editing inside articles in Reading view and Live Preview
- **Future versions (unassigned)**: Existing freehand InkLayer, additional side-button workflows and performance work; PERF-001 remains deferred

## Installation (via Obsidian BRAT)
Install via [BRAT](https://github.com/TfTHacker/obsidian42-brat) using `allen2123231/obsidian-canvas-2d`. For manual installation, copy `main.js`, `manifest.json` and `styles.css` from the [releases](https://github.com/allen2123231/obsidian-canvas-2d/releases) to the vault's `.obsidian/plugins/obsidian-canvas-2d/` directory.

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
