# Follow-up Work

## v0.4.0 / v0.5.0 — Custom format and editable article boards

- **Status (2026-12-01):** User accepted direction; implementation pending. Follow [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) and ADR-010 for dependencies, acceptance and TickTick mapping.
- **Required outcome:** Custom primary storage, separate `.canvas` import/export, clean-vault independence, and direct board editing inside both Reading view and Live Preview. The extension remains to be selected. Prior EDIT-001 evidence does not certify these new workflows.
- **Scope:** User-approved release sequence: v0.4.0 independent board, v0.5.0 editable article boards. Existing S-Pen/performance tasks move to future versions without a number/date; PERF-001 stays deferred. No freehand drawing implementation is claimed.

## PERF-001 — WebView / Android rendering tail latency

- **Status:** Deferred by user request on 2026-11-30. Retain as unresolved; prioritize Phase 3 alignment and card editing now. Do not resume device tracing automatically during feature work.
- **Scope:** `v0.3.0` performance follow-up associated with Issue `#4`; local tracker entry, not a newly created GitHub issue.
- **Evidence:** See [Tab S11 Phase 3 benchmark](benchmarks/tab-s11-phase3.md). Native isolated pan/drag system P90 is 11ms, while JS renderer P90 is 0.9/1.0ms and edit-delta P90 is 0.1ms. Last-frame-window submission-to-GPU-completion P90 is ~9.3–12.9ms. This narrows the stage without proving a specific visual-effect bottleneck or GPU saturation.
- **Measurement limits:** Synthetic pinch is not native-touch acceptance; manual attempts were contaminated. Frozen-renderer run produced no frames and no valid latency comparison. Existing measurements describe the older deployed build, not later alignment/editor additions.
- **Resume work:** Collect time-correlated WebView/RenderThread/GPU traces and a clean physical pinch sample, then test targeted changes on a fixed document and matched viewport/LOD. Preserve V1 Nord Frost styling, unknown JSON fields, native-toggle behavior, and InkLayer contracts.
- **Acceptance:** On real Tab S11 input, separately bounded pan/pinch/drag samples meet the target P90 <8.33ms and current jank <1%; include actual renderer cadence and method/scene/build details. Do not infer actual 120fps from display mode or app-wide counters alone.

## EDIT-001 — Alignment and card actions device acceptance

- **Status (2026-12-01):** **Tab S11 functional fixture acceptance completed**; **105/105 tests**, typecheck and production build pass. Fixed native persistence and selected-edge endpoint hit priority; width/height hints use numeric-only dimension brackets. See [initial evidence](EDIT-001-20261201.md) and [completed remaining workflow evidence](EDIT-001-remaining-20261201.md) for scope and input methods. Release closeout completed: PR #7 merged, Issue #4 closed and 0.3.0 published; see [release verification](RELEASE-0.3.0.md). Release source gate is 113 tests; physical evidence remains tied to the original deployment. PERF-001 remains deferred.
- **Passed on device via host APIs:** Native Canvas / Canvas Enhance 1.0.13 load/edit/save/2D reopen retains full fixture data, both internal/external edges, unknown fields and nonempty ink. Native group expand/collapse also retains the graph. Expanded/collapsed frame removal and exact Undo/Redo restoration passed. File/link property-dialog Cancel leaves data unchanged (native modal DOM checks).
- **Passed by user:** Actual Chinese input + save/reopen, S-Pen card selection/drag/palm rejection/side-button menu; Overview functionality, Compact same-height/paired lines, final Detail numeric width/height hints and all requested drag/resize checks. Physical second-finger cancellation returned group/child together. Subsequent physical IME Undo/Redo was captured through native header-click history traces, with saved/redone/reopened text matching exactly.
- **Passed via native ADB input:** 15 drag/four-corner snap/escape/guide-clear scenarios across Overview/Compact/Detail, persisted Settings/context-menu toggle and actual disabled/enabled snapping; node/edge toolbars, endpoint reconnect, color strips, incident-edge delete/Undo, marquee batch move/color/delete/Undo and transform fade. File/link first-tap selection, toolbar navigation and multi-link popovers passed at all LODs; Detail badges/double-tap and inline-link gating passed with real note/browser targets.
- **Additional coverage not claimed by this acceptance:** Windows hardware Alt (Android CDP mouse+Alt passed), alternative keyboards and large/overlapping real documents. Hidden/offscreen targets, group-member exclusions and composition guards have automated coverage. These limits are retained for follow-up; this fixture run is not a performance certificate. Group labels edit inline, file path/URL use native dialogs, and inline wikilinks activate at Detail (`scale >= 0.72`).
- **Later source review:** Before publication, fixed node/edge order, strict native folding bounds and prototype-like ID metadata handling. Current source suite is **111/111** with typecheck/build passing; this does not change the recorded 105-test device-build hash or expand the physical acceptance scope.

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
