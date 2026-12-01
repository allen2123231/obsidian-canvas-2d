# Canvas 2D Pro (`obsidian-canvas-2d`)

An Obsidian board editor with its own HTML5 2D engine, designed for tablets (Samsung Galaxy Tab S11 + S-Pen) and Canvas Enhance collapse/overview workflows. The current runtime reads/writes JSON Canvas 1.0; stable 120fps remains unverified.

**Accepted next direction (implementation pending):** a custom primary format, `.canvas` import/export, operation with native/community Canvas plugins disabled, and directly editable boards inside articles in Reading view and Live Preview. See [development plan](docs/DEVELOPMENT_PLAN.md) for dependencies and acceptance. The extension will be selected before implementation.

## Key Features (Roadmap)
- **Canvas Exchange**: Current JSON Canvas read/write preserves unknown fields; the next format will retain separate `.canvas` import/export with explicit conversion reports for unsupported features.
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
- **`v0.4.0` (planned)**: Independent board entry points, custom primary format, shared document sessions, and separate `.canvas` import/export
- **`v0.5.0` (planned)**: Direct board editing inside articles in Reading view and Live Preview
- **Future versions (unassigned)**: Existing freehand InkLayer, additional side-button workflows and performance work; PERF-001 remains deferred

## Installation (via Obsidian BRAT)
Install the published [0.3.0 release](https://github.com/allen2123231/obsidian-canvas-2d/releases/tag/0.3.0) via [BRAT](https://github.com/TfTHacker/obsidian42-brat) using `allen2123231/obsidian-canvas-2d`. Manual installation uses the release's `main.js`, `manifest.json` and `styles.css` in the vault's `.obsidian/plugins/obsidian-canvas-2d/` directory. Community-plugin-directory submission is separate future work. See [release verification](docs/RELEASE-0.3.0.md).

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
