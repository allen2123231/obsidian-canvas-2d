# EDIT-001 — Remaining device acceptance, 2026-12-01

**Disposition: Tab S11 functional fixture acceptance completed.** Native injection, host APIs, visual inspection and user-performed input are identified separately below. Issue #4 remains open for review/publication; no broader device/performance certification is implied.

## Build and scope

- Tab S11 / SM-X930, Canvas Enhance 1.0.13, ADB `192.168.1.23:43743`.
- Continued from [persistence and initial IME/S-Pen acceptance](EDIT-001-20261201.md).
- Latest deployed bundle SHA-256: `a354e212e039e616d586da650d6174d57aef67157ccca4289bf547ca217c0160` (119,057 bytes); device/local match. Intermediate height-only build was `6114a9952720e890f327fdf7cbc23e9e0e1c3ee0e255397ea78cd80ac92bbcfe`; endpoint-only build was `e733ef7a6ad99e5d9a67c7056318759f36b1048532f522208186f40a99e938cf`. Prior bundles are backed up under ignored `.tmp/edit001/`.
- **105 tests / 14 files pass**, typecheck and production build pass. Coverage includes endpoint priority, symmetric width/height snapping, paired guides, and numeric-only, zoom-independent dimension rendering. Failing regression runs established the missing behavior before each fix.
- Test files are isolated in vault folder `EDIT-001 remaining 20261201`; `interactions.canvas`, `physical.canvas`, `Note A.md`, `Note B.md`. Original canvases were not used for test edits.
- No performance collection or stable-120fps claim. PERF-001 remains deferred. No commit/push/PR/merge/release this session.

## Native ADB input results

Native ADB `input touchscreen motionevent` / `input tap` goes through Android's input path into the running WebView. Scene setup and state readback use CDP. Native injection verifies input routing and state changes; user confirmations below cover physical hand feel.

| Workflow | Result |
| --- | --- |
| Overview 0.3, Compact 0.6, Detail 1.0 | **Pass**, 15 gesture scenarios: edge/center drag snapping on both axes, natural escape beyond the 6-screen-pixel tolerance, and NW/NE/SW/SE resize snapping in each LOD. Active corner coordinates and guide counts asserted. Guides empty after release. Cards retain a 240px projected width so handles are intentionally visible. |
| Same-height feedback (user follow-up) | **Pass via native input**, 15 additional cases: all four corners snap to a vertically offset card's height within the same 6-screen-pixel tolerance, emit paired same-height brackets, escape naturally and clear on release; same-height drag alignment emits both top and bottom lines at every LOD. Device screenshots were visually checked; bracket labels sit outside branch dots. |
| Same-width and numeric feedback (second user follow-up) | **Pass via native input**, 12 four-corner/LOD width cases plus simultaneous width+height matching. Width matching uses the existing tolerance, opposite corner stays fixed, escape and release clear the hint. Both dimension brackets display actual canvas-world size as numbers only (e.g. `300`, `200.5`), rounded to one decimal with no trailing `.0`, units or text prefix. Numeric rendering stays 11 CSS pixels across zoom. Final device screenshot shows `300` horizontally and `200` vertically on both cards without overlapping branch dots. Same-height matrix also reran successfully on this build. |
| Settings and context menu | **Pass.** Tap Settings → Align while dragging off, verify runtime and persisted settings false, native drag at 396px stays unsnapped. Tap context-menu item on, verify both settings true, repeat drag and assert 400px snap. |
| Node toolbar | **Pass.** Native taps select shape, open inline editor, Done, header Undo/Redo, color strip, duplicate/Undo and More menu. Text insertion uses CDP `Input.insertText` because ADB text key injection is interpreted by the current Chinese IME; this is not physical keyboard acceptance. |
| Edge toolbar | **Pass after fix.** Native curve selection, label Save, color, arrow-style cycle, endpoint-center drag to another card, delete and toast Undo. Edge vendor data retained. Label text insertion uses CDP. |
| Card deletion | **Pass.** Native toolbar deletion removes card and incident edge; native toast Undo restores exact serialized pre-delete state. |
| Marquee / batch actions | **Pass.** Native dock activation + box drag selects two cards, batch drag moves both with one header Undo, color changes both, deletion removes both and incident edge, toast Undo restores exact colored state. Toolbar fades during transform. |
| File/link selection and toolbar navigation | **Pass** at all three LODs: body first tap selects without navigation, file toolbar opens actual note, text multi-link picker opens second note, link toolbar opens Samsung Internet. Actual target leaf paths / foreground browser activity asserted. |
| Inline links | **Pass.** Same inline-link location selects without opening at Overview/Compact; Detail opens the note. |
| Detail open badges and double-tap | **Pass.** File badge and body double-tap open actual note; URL badge and fast native double-tap open Samsung Internet. Double-tap coordinates are precomputed with a 50ms tap gap to avoid exceeding the 300ms window through tool overhead. |

## Other input routes

- **Two-touch cancellation: pass via CDP touch injection on the device.** Move an expanded group and its child, add a second touch, assert exact restoration of the document including edge metadata; end touch sequence and assert zero pointers and no guides. Physical confirmation remains separate below.
- **Alt bypass: pass via CDP mouse events with Alt on Android.** Near-snap drag remains at the unsnapped position with no guides. This verifies the mouse/modifier path in the deployed runtime; no physical Windows Obsidian acceptance is claimed.
- Settings dialog layout/close animation is allowed to settle before native input. Initial harness attempts without that wait were excluded. Floating-point device coordinate errors use a subpixel tolerance; serialized Undo assertions remain exact.

## Fixed defect

The selected edge endpoint circle overlaps its attached card boundary. `Canvas2DRenderer.hitTest` previously returned the card body before checking selected endpoints, so dragging the exact endpoint center panned the canvas instead of reconnecting. Native device reproduction failed to change `toNode`; renderer regressions returned `file` instead of `edge-endpoint` at all three scales.

Selected, visible edge endpoints now take priority over node/group bodies. Ordinary unselected/hidden-edge card selection is unchanged. Final-build native dragging from the exact endpoint center enters `reconnect`, changes the target card and retains edge metadata; deletion/Undo then passes.

## Physical user confirmation

- Overview drag / four corners / guide escape and release: **user reported the current functionality normal**, then requested same-height resize hints and both top/bottom guides on moving equal-height cards. The requested additions were implemented and passed the native-input matrix; physical confirmation of the new hints is being collected at Compact.
- Compact same-height hints and paired top/bottom guides: **user confirmed normal**, then requested width matching and numeric-only labels. This does not independently certify every Compact workflow or the later numeric UI.
- Detail drag / four corners / numeric width+height hints / guide escape and release: **user confirmed all normal** on the final numeric build.
- Physical second-finger group cancellation: **user confirmed group and child return together**. Touch events observed real group/child motion and two-touch contact; final relative placement and edge metadata were preserved. User performed multiple gestures, including committed moves between attempts, so an exact return to the entire session's initial coordinates is not claimed. The earlier bounded CDP cancellation comparison provides exact per-gesture document restoration evidence.
- Physical Chinese IME / Undo / Redo: **user confirmed all normal**, with native header-click trace independently showing Undo to `原始文字` (`canUndo=false`, `canRedo=true`), then Redo to the actual entered `原始文字歷史測測試` (`canUndo=true`, `canRedo=false`). Final editor was closed. Saved text and text after Native/2D reopen exactly match the redone input, vendor field retained and history reset at reopen. The sample text is recorded verbatim; no exact prescribed spelling is claimed.

## Evidence and disposition

- Ignored local results: `.tmp/edit001/gesture-matrix-result.json`, `equal-height-result.json`, `equal-width-result.json`, `settings-cancel-result.json`, `workflow-result.json`, `navigation-result.json` and `physical-final-result.json` (physical stages, user input and native history trace). Visual evidence: `numeric-dimensions.png`, `equal-height.png` and `paired-guides.png`.
- Helpers and data are local acceptance evidence, not a portable CI/device runner. Temporary page listeners/helpers were removed; snap setting restored to its original enabled state and the ADB debug forward removed. Custom-view tab identities affected by hot reload were restored from their known file paths. The final acceptance file remains open with the user's saved Chinese input.
- The scoped Tab S11 checklist is complete and ready for code review. Windows hardware Alt testing, alternative keyboards, large/overlapping documents and performance work are not certified by these tablet fixtures. No commit, push, PR, merge or release was performed.
