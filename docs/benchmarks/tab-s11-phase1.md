# Samsung Galaxy Tab S11 — Phase 1 (`v0.1.0`) Benchmark

- **Date**: 2026-11-29
- **Device**: Samsung Galaxy Tab S11 (`2960×1848`, DPR `1.75`, 120Hz, Android 16, Obsidian `1.15.1`)
- **Test Document**: `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas` (35 nodes: 5 groups + 30 text cards, 15 edges)
- **Workload**: 10 rapid back-and-forth touch pan swipes (`input swipe` 900px @ 320ms) in Detail LOD mode

## `dumpsys gfxinfo md.obsidian` Comparison

| Metric | Native DOM Canvas (Before CSS Fix) | Native DOM Canvas (After CSS Fix) | Canvas 2D Pro (`v0.1.0` Phase 1) |
|---|---:|---:|---:|
| **Total frames rendered** | — | — | **1,182** |
| **Janky frames** | — | — | **0 (0.00%)** |
| **50th percentile** | `11ms` | `10ms` | **`6ms`** (within 120Hz `8.33ms` budget) |
| **90th percentile** | `20ms` | `14ms` | **`13ms`** |
| **95th percentile** | `24ms` | `15ms` | **`15ms`** |
| **99th percentile** | — | — | **`22ms`** |
| **Bundle size (`main.js`)** | — | — | **`32.8 KB`** |

## Observations
- 50th percentile dropped from `10–11ms` down to **`6ms`** with **0.00% jank** across 1,182 rendered frames.
- 90th/95th percentile spikes (`13–15ms`) occur mainly during Chromium WebView compositor handoff; Phase 2 will further optimize by pre-caching offscreen card bitmaps / reducing per-frame path allocations if needed.
