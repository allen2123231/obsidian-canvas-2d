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

- **Status:** Implemented, unit-tested (`65/65` passing), and verified on Samsung Tab S11 (`192.168.1.23:33607`) on 2026-11-30.
- **Completed Items:**
  1. **Safe touch pan + 180ms long-press drag**: Touch sliding across unselected cards/groups safely pans the canvas; pointerup selects cleanly; 180ms hold arms direct drag without lifting. S-Pen and mouse retain immediate direct drag.
  2. **Tap-outside during inline editing consumed**: Tapping outside an active inline text/group editor finishes editing gracefully and consumes the touch without triggering selection, pan, or double-tap Fit.
  3. **Group double-tap inline editing**: Double-tapping a group opens inline label editing, matching text card double-tap symmetry.
  4. **Detail LOD (`scale ≥ 0.72`) link activation + multi-link toolbar entry (Option 4B)**: Below `0.72` (Overview/Compact), card links are locked against accidental jumps and accessible via the toolbar's `↗` (single link) / `🔗` popover (multi-link for File, Link, and Text cards). At `scale ≥ 0.72` (Detail), inline `[[wikilink]]` underlines activate for direct tapping and File/Link cards show a top-right `↗` badge; double-tapping File/Link cards also opens directly.
  5. **Toolbar auto-fade during transforms**: Floating toolbars fade out (`is-transforming`) during drag, resize, marquee, or pinch gestures and reappear smoothly on release.
  6. **Color picker Scheme 1 (Figma Band 08 `45:190`)**: Replaced native color `Menu` with an in-place 7-swatch color strip (`[ < ]` + Default + Canvas 1–6) inside single-node, multi-select, and edge toolbars, with drawer-swipe prevention (`touch-action: none` + `touchmove` interception).
  7. **Marquee multi-select + batch actions**: Added the 4th `box-select` button to `BottomCreationDock`; marquee drag selects multiple cards with a dashed union frame and enables single-Undo batch move (with alignment snap), batch color (Scheme 1), and batch delete (4s Undo toast).
  8. **Double-tap blank canvas**: Confirmed by user to keep `Fit to View`.
- **Remaining / Optional**: Auto-edit after 4-way quick-branch tap (UX-001 #6) is already wired in `Canvas2DView.ts`; S-Pen side-button split (blank drag marquee vs selected radial wheel) remains a future polish item.
