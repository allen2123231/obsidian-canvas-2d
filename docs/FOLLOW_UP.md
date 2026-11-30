# Follow-up Work

## PERF-001 — WebView / Android rendering tail latency

- **Status:** Deferred by user request on 2026-11-30. Retain as unresolved; prioritize Phase 3 alignment and card editing now. Do not resume device tracing automatically during feature work.
- **Scope:** `v0.3.0` performance follow-up associated with Issue `#4`; local tracker entry, not a newly created GitHub issue.
- **Evidence:** See [Tab S11 Phase 3 benchmark](benchmarks/tab-s11-phase3.md). Native isolated pan/drag system P90 is 11ms, while JS renderer P90 is 0.9/1.0ms and edit-delta P90 is 0.1ms. Last-frame-window submission-to-GPU-completion P90 is ~9.3–12.9ms. This narrows the stage without proving a specific visual-effect bottleneck or GPU saturation.
- **Measurement limits:** Synthetic pinch is not native-touch acceptance; manual attempts were contaminated. Frozen-renderer run produced no frames and no valid latency comparison. Existing measurements describe the older deployed build, not later alignment/editor additions.
- **Resume work:** Collect time-correlated WebView/RenderThread/GPU traces and a clean physical pinch sample, then test targeted changes on a fixed document and matched viewport/LOD. Preserve V1 Nord Frost styling, unknown JSON fields, native-toggle behavior, and InkLayer contracts.
- **Acceptance:** On real Tab S11 input, separately bounded pan/pinch/drag samples meet the target P90 <8.33ms and current jank <1%; include actual renderer cadence and method/scene/build details. Do not infer actual 120fps from display mode or app-wide counters alone.

## EDIT-001 — Alignment and card actions device acceptance

- **Status:** Deployed to Tab S11 on 2026-11-30 after 55 tests and production build passed. Restart and all three SHA-256 hashes verified; `Phase 3 驗證.canvas` opened and the selection-only edit/color/delete toolbar visually confirmed. Full manual functional acceptance remains pending. This deployment did not resume PERF-001.
- Check 6-screen-pixel edge/center snapping across Overview/Compact/Detail; guides only during drag, no stuck snapping, and second-touch cancellation restores the entire group.
- Check Settings / context-menu snap toggle and desktop Alt bypass; hidden/offscreen nodes and a moving group's own members must not attract the drag.
- Check selected-card edit/color/delete toolbar with touch and pen. Text double-tap retains one on-demand editor; group name/file path/link URL use native dialogs; cancelling a dialog leaves the file unchanged.
- Check first-tap selection / subsequent-tap opening for file/link cards; inline text wikilinks retain direct navigation.
- Check changing colors, deleting cards and incident edges, and removing an expanded/collapsed group frame while retaining contained cards. Undo/Redo and save/reopen / native Canvas must preserve unknown metadata and ink data.
- Current native dialogs, toolbar layout, Android IME behavior, and actual snap feel still need manual acceptance; core and pointer tests do not substitute for that.

## UX-001 — V2 Basic Interaction UI/UX Audit (2026-11-30)

- **Status:** Audited against live `InputController.ts` + `Canvas2DView.ts` on Tab S11; awaiting design decisions on high-priority items before implementation.
- **High Priority (Conflicts & Accidental Triggers):**
  1. **Single-finger pan accidentally drags unselected cards/groups**: `InputController` currently starts `move` whenever a pointer slides >10px on *any* card/group (`InputController.ts:264-266`). Proposed: unselected drag = safe canvas pan; require tap-to-select (on pointerup) first or short long-press before moving.
  2. **Tap-outside during inline editing leaks through to canvas gestures**: When `this.editor` is active, tapping outside calls `onBeforeGesture()` to close editing, but the same `pointerdown` still selects another card, pans, or triggers double-tap `fitToView()`. Proposed: consume the tap strictly to finish editing gracefully.
  3. **Group double-tap asymmetry**: Double-tapping text cards opens inline editing, but double-tapping groups does nothing (`InputController.ts:608`). Proposed: support double-tap on group header / collapsed group to open inline label editing.
  4. **File/Link accidental navigation when already selected**: Tapping an already-selected file/link card (<10px jitter) navigates away immediately (`InputController.ts:636-650`). Proposed: evaluate close-zoom LOD link activation + explicit toolbar Open button / double-tap vs single-tap.
- **Medium Priority (Flow Gaps):**
  5. **Floating toolbar visibility during drag/resize/pinch**: Fade out selection toolbar during active transform/pinch gestures and gently fade back in on release.
  6. **Quick-branch auto-edit**: Tapping a 4-way Lark blue dot spawns a card without automatically entering inline text editing.
  7. **Color picker upgrade & Marquee multi-select**: Replace native `Menu` color list with chosen Figma Band 08 scheme (`45:190`); add marquee multi-select tool to `BottomCreationDock`.
- **User Preference Pending:**
  8. **Double-tap blank canvas**: Keep `Fit to View` (already on HUD `⊡`) vs spawn new text card at tap point.
