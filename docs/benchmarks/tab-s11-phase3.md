# Samsung Galaxy Tab S11 — Phase 3 Initial Device Validation

> Follow-up status (2026-11-30): user deferred further slow-frame investigation. Track unresolved performance work under **PERF-001** in `../FOLLOW_UP.md`; prioritize alignment/card editing. All measurements below describe the previously deployed build, not the later local editing additions.

- Date: 2026-11-30 (Asia/Taipei)
- Branch: `feat/p3-editing-spen`, uncommitted local Phase 3 implementation
- Device: SM-X930, Android 16; landscape screenshot 2960×1848; display service reports active mode 1 at approximately 120Hz.
- Plugin bundle: 57,164 bytes; SHA-256 `803bddf5a3f72518aaa0a93d72e2a2e96d696055a3af8217c04a16170330f0bc`.
- Deployment: pushed `main.js`, `manifest.json`, `styles.css` into the McpToolkit vault; all three device hashes match local files. Obsidian was force-stopped and relaunched; 2D view and new creation dock observed.
- Backups/raw results/screenshots: local ignored `.tmp/phase3-device-20261130/`. Previous plugin and pre-deployment original canvas backed up there.

## Automated Device Smoke Test

Used a separate vault file `Phase 3 驗證.canvas`, copied from `MCP Toolkit 總覽.canvas` (30 nodes, 15 edges in this actual input, rather than the older Phase 1 fixture count).

- Creation dock added a new text card and mounted the textarea.
- Escape cancelled initial text entry. Double-tapping the new card reopened editing; `Phase3-ADB-smoke` was entered through Android input injection and persisted to disk after blur and the save debounce.
- Dragging the new card changed its world position from approximately `(1177.12, 473)` to `(1313.97, 527.74)`.
- Bottom-right handle resized it from `320×200` to approximately `402.93×269.11`.
- Undo persisted `320×200` again without reverting the preceding move. Redo restored `402.93×269.11`; both verified by pulling and parsing the saved canvas.
- A bounded startup log sample contained no matching uncaught JS / fatal exception entries. This is not comprehensive error monitoring.
- The original canvas was also re-pulled: node/edge counts remain 30/15, but its timeline group had moved between the pre-deployment backup and the post-test pull (before-copy screenshots also showed selection/zoom changes). Cause was not established. Preserve both snapshots; do not overwrite the original with a backup without user instruction. Automated injected editing actions were performed after the test-copy title was observed.

## Initial Pan Measurement

Reset `dumpsys gfxinfo md.obsidian`, then injected 10 alternating horizontal background swipes (900 physical pixels, 320ms each, y=260 below the header and above content) in the test copy's initial Overview view. Captured the app-wide counters immediately after the workload.

| Metric | Result |
|---|---:|
| Total frames rendered | 888 |
| Janky frames | 1 (0.11%) |
| Legacy janky frames | 14 (1.58%) |
| P50 frame time | 5ms |
| P90 frame time | 11ms |
| P95 frame time | 13ms |
| P99 frame time | 20ms |
| Missed Vsync counter | 0 |
| Frame deadline missed counter | 1 |
| GPU P50 / P90 | 2ms / 8ms |

The current jank counter is below 1%, but P90 exceeds the 120Hz 8.33ms frame budget. This is **not a stable-120fps acceptance pass**. Android gfxinfo measures app/window rendering and does not directly report the canvas JavaScript RAF cadence. Display mode alone also does not establish actual application FPS. The Overview workload differs from the old Phase 1 Detail benchmark, so the numbers are not a controlled before/after comparison.

## Manual Mixed-Gesture Measurement

Read after the user reported completing pan, two-finger pinch-zoom, and card dragging. Counters cover the interval from the prior explicit reset to this readout, including any other Obsidian rendering during that interval; the exact active gesture duration was not independently measured. Same Obsidian process (`26374`); display remains in approximately 120Hz mode. Raw output: `.tmp/phase3-device-20261130/gfxinfo-manual.txt`, stats-since `387152339594298ns`.

| Metric | Synthetic Overview pan | Manual pan / pinch / drag |
|---|---:|---:|
| Frames | 888 | 6,136 |
| Janky frames (current) | 1 (0.11%) | 47 (0.77%) |
| Janky frames (legacy) | 14 (1.58%) | 707 (11.52%) |
| P50 | 5ms | 6ms |
| P90 | 11ms | 13ms |
| P95 | 13ms | 16ms |
| P99 | 20ms | 24ms |
| GPU P50 / P90 / P95 / P99 | 2 / 8 / 10 / 17ms | 3 / 8 / 10 / 17ms |
| Slow UI-thread counter | 0 | 9 |
| Slow draw-command counter | — | 42 |
| Missed Vsync counter | 0 | 1 |
| Missed frame deadlines (current) | 1 | 47 |

**Result:** the current jank counter passes the <1% threshold, but P90 13ms fails the <8.33ms goal. Median cost fits the budget, while the slower tail still exceeds it. Legacy jank is a separate system counter and should not be mixed with the current percentage. The different workloads and sample lengths prevent a controlled regression claim. Neither the display mode nor these app-wide percentiles establish actual canvas FPS, and the aggregate cannot identify whether panning, zooming, or dragging caused slow frames. The slow UI/draw-command counters are clues for profiling, not proof of a specific bottleneck.

Next: collect separate reset-bounded samples for each gesture and use frame-level tracing / renderer timings to attribute tail latency. Do not approve stable 120fps yet.

## Separated Gestures and Runtime Timing

Temporary WebView runtime wrappers measured `renderNow`, pointer processing, text-layout retrieval, and edit callbacks. Native ADB runs used 12 back-and-forth swipes (400ms each), starting at zoom 0.9 around the same card in the test copy. A 500µs CPU sampling profiler was active during native pan/drag; instrumentation adds overhead and timings have finite browser timer resolution. Pure pan classification required no edit callbacks; drag required actual edit callbacks. The first pan dry run hit object geometry and was discarded.

| Metric | Native ADB pan | Native ADB card drag | CDP-synthetic pinch |
|---|---:|---:|---:|
| System frames | 1,496 | 1,070 | 588 |
| Current jank | 1 (0.07%) | 0 (0.00%) | 113 (19.22%) |
| System P50 / P90 / P95 / P99 | 5 / 11 / 13 / 19ms | 5 / 11 / 14 / 20ms | 10 / 14 / 15 / 18ms |
| JS renderer calls | 586 | 392 | 294 |
| JS renderer P90 / max | 0.9 / 1.7ms | 1.0 / 2.0ms | 1.7 / 3.1ms |
| Gesture move handler P90 | 0.1ms | 0.1ms | 0.1ms |
| Edit-delta P90 | no edits | 0.1ms | no edits |
| GPU system P90 | 8ms | 7ms | 8ms |

The synthetic pinch used six 70→142→70 CSS-pixel half-span cycles, dispatched as two simultaneous browser touch points over the ADB-forwarded debugger. Verified 576 pinch callbacks and no edits. It tests the real WebView pointer/zoom/render path, but bypasses native touch delivery and has remote command pacing; its jank percentage must **not** be presented as physical-touch performance or compared as a controlled regression against native swipe injection.

Manual pinch evidence is retained separately: the first run had 2,732 pinch moves plus 58 edit-delta calls (P90 12ms); the repeat had no pinch callbacks, 1,682 edit-delta calls, and unchanged scale (P90 13ms). Neither is a clean isolated native pinch sample. Input source/cause of the repeat was not established; do not treat the user's completion response as proof of the event classification.

### Where the Recorded Slow Frames Spend Time

From the latest 120 valid Android frame records for each run:

| P90 interval | Pan | Drag | Synthetic pinch |
|---|---:|---:|---:|
| UI handling start → sync queued | 2.22ms | 1.77ms | 2.43ms |
| Sync queue → sync start | 0.12ms | 0.11ms | 0.43ms |
| Issue draw commands → swap buffers | 4.61ms | 3.72ms | 6.73ms |
| Issue draw commands → GPU completion | 9.47ms | 9.32ms | 12.86ms |

These intervals overlap; do not add percentile columns. They are a bounded tail of each sample, not all recorded frames, and are not individually matched to JS timing records. The last interval includes submission, queuing, scheduling, and GPU completion latency: it is **not pure GPU execution time**.

**Finding:** JS rendering and per-move editing costs are below the 8.33ms budget in these samples, while the system's submission-to-GPU-completion interval reaches/exceeds it. Prioritize tracing the shared WebView/Android rendering path. This narrows the stage, but does not establish GPU saturation, a driver problem, a particular gradient/clip/text effect, or a single faulty function. CPU samples show native `fillText` among plugin drawing work and host `_sync` activity, without evidence that either is the cause of the slow tail.

### Frozen-Renderer Control

On a later scene with the timeline collapsed, ran normal/frozen/restored background panning without the CPU sampler. Normal and restored each produced 1,504 frames, 0.07% jank, P90 12ms (JS renderer P90 0.5/0.4ms). The frozen `renderNow` run had 566 pan events and zero new Android frames. Its `4950ms` percentile output is an empty-histogram sentinel and must be ignored. This verifies redraws are associated with new frame production, but yields no valid frozen-run frame latency for a speedup claim. The changed collapsed scene prevents combining these samples with the earlier expanded scene as a controlled visual-effect comparison.

All temporary runtime wrappers were removed and the viewport restored after measurement. No production code, device settings, or design tokens were changed. Raw outputs, CPU profiles, and `isolated-frame-stages.json` live in `.tmp/phase3-device-20261130/`. Native isolated pinch acceptance and deeper WebView/RenderThread/GPU tracing remain open.

## Manual Functional Acceptance Still Needed

1. On `Phase 3 驗證.canvas`, drag cards and expanded/collapsed groups; expanded group children should follow once, and expanded collapsed children should appear at the group's new location.
2. Resize via the selected bottom-right handle. Drag the lower `+` onto another card to create an edge; release on empty space to cancel.
3. Double-tap text; enter Chinese, punctuation, and line breaks using the Android IME. Tap outside, wait at least 3 seconds, close/reopen, then inspect in Native Canvas.
4. Use the dock to add text, vault-file, and group cards. Verify Undo/Redo for creation, edits, movement, resize, edges, and collapse.
5. Add a second finger during dragging: object edits should roll back and navigation should become pinch-zoom.
6. Test S-Pen hover/precision, palm-first and pen-first contacts, and the side-button menu. Ink visibility is reserved; freehand drawing is not implemented.
7. The first manual mixed-gesture performance sample is recorded above. Separate gesture profiling remains pending; keep keyboard/IME testing separate from navigation performance.
