# Development Log (`DEVLOG.md`)

> Chronological record of engineering sessions, real-device benchmarks, and handoff state.
> Append a new dated entry at the top (or bottom—keep consistent; newest-first below) after every meaningful milestone or session.

---

## 2026-12-02 — v0.5.0 Release Closeout

- Merged [PR #9](https://github.com/allen2123231/obsidian-canvas-2d/pull/9) at `5a6d00ed6502ae59f6c5f4e9d8377b8628ad68a2`. Branch CI, PR CI, and the tag release workflow passed. Downloaded and verified `main.js`, `manifest.json`, and `styles.css` from [release 0.5.0](https://github.com/allen2123231/obsidian-canvas-2d/releases/tag/0.5.0). JavaScript matched the QA-002 device build. Styles matched after normalizing Windows line endings. The manifest reports `0.5.0`.
- TickTick confirmed completed status for EMB-000, EMB-001 through EMB-004, and QA-002.
- The user confirmed physical S-Pen scrolling in Live Preview and reported that double-tapping a card shows the keyboard without direct handwriting anywhere on the board. The card editor focuses a text input for the device IME. Direct pen-to-text outside that input and freehand board annotation remain open.

## 2026-12-02 — v0.5.0 QA-002 and Reference Review

- Added pen-driven article scrolling inside passive Live Preview board previews. ADB and physical S-Pen input verified the fix. The user edited the test board and disk readback matched. An ADB touch tap verified return to the article within 1 CSS px of the prior scroll position. See [QA-002 evidence](QA-002-20261202.md).
- Review reproduced broken relocation and display edits for fenced boards in callouts and indented list items. The source scanner now preserves container prefixes on edit and skips indented examples outside lists. Typecheck, 129 tests and production build passed.

## 2026-12-02 — v0.5.0 Tall Article Previews

- Removed the fixed maximum height and added edge scrolling during resize. The frame retains its top-left camera and the note stays near the grip after release. Both preview modes allocate a canvas for the visible portion, with a small buffer.
- Tab S11 native ADB touch grew a disposable preview from 240 to 3871 CSS px. The note persisted the height and camera, the board bytes were unchanged, and Reading view reopened at the same height with a 1965-device-pixel canvas while scrolled. Production build and 125 tests passed.

## 2026-12-01 — v0.5.0 Read-Only Article UX

- Added distinct icons for the existing and new board insertion commands. Both previously configured buttons rendered their new icons on Tab S11 after reopening Obsidian. Production build and 125 tests passed.

- Added a Live Preview trash icon next to Open board. Tab S11 native touch input verified that it removes only the selected block among identical references, keeps the board bytes intact, and supports note Undo. Reading view hides the button. Hid Obsidian's overlapping Edit block shortcut on these embeds. Header gutter taps and Apply framing preserve the preview. The tablet bundle SHA-256 matched the local build. Typecheck, 125 tests and production build passed.

- Simplified the framing toolbar to Fit whole board, Cancel framing and Apply framing. Pan/pinch, wheel and keyboard handle zoom. English titles and accessible labels replace the prior inline text. Tab S11 verified the three active icons, the two idle icons and unchanged Markdown after cancel. 123 tests passed.

- Replaced the crop dialog with in-article framing. Each reference can save its own top-left world position and scale. Legacy region references still render. Native Tab S11 input panned and resized from 479 to 569 px with unchanged top pixels. CDP pinch redrew the preview. Done saved the camera and Cancel restored the prior pixels and Markdown. The board file remained byte-identical. 123 tests passed.

- Added a bottom grip for live vertical resize in Live Preview. Release writes one Markdown edit, cancel restores the previous height, and the selected crop stays the same. Tab S11 native ADB touch verified 500→640 px, source byte equality, and the grip hidden in Reading view.

- Replaced the Open board text with a labelled icon. Live Preview gained a height slider and a drag-to-crop dialog, scoped to the selected Markdown block. The preview clips beyond the selected region and Reading view hides the settings. Desktop verified two identical references were distinguished. Tab S11 native injected touch selected the crop, updated the height and confirmed the underlying board bytes were unchanged.

- Follow-up tablet header QA: Obsidian's mobile styles displayed the unavailable Native Canvas action despite its hidden attribute. Scoped the visibility rule to Canvas 2D header actions and replaced the return arrow with a document icon. Rebuilt and verified both actions and article return in the Tab S11 isolated vault. All 121 tests passed.

- User approved passive previews in Reading view and Live Preview. The preview creates neither an input controller nor a board edit session. The Open board button works across devices. Double-click is for desktop mouse input.
- Return to article commits and saves the full board, then restores the original note and scroll. Vault changes refresh visible previews. Existing references, display settings and insertion commands still apply.
- Windows isolated vault verified both modes, one explicit button, desktop double-click, ignored pen/touch double-taps, save, scroll restoration and preview refresh. Tab S11 isolated vault `Canvas2D-P5-QA` verified Live Preview, button opening and return through the host. Device bundle SHA-256 `14c25d3daf06d5532b0ef224de8479bda3752d0660ab0d0cdaf0b1222771c1ac` matched local. Physical tablet scroll/S-Pen checks and publication are pending.
- 121 tests, typecheck and production build passed.

---

## 2026-12-01 — v0.5.0 Article Board Implementation

- Extracted a shared canvas surface for full-page and Markdown hosts. Both article modes use Obsidian's Markdown code-block processor and the existing file-keyed board session. Board input is explicitly enabled within the article, and passive offscreen surfaces are released.
- Implemented new/existing board insertion, vault-relative references, height and region settings, board/folder move updates, missing-source handling, and full-page opening. Live Preview shortcut checks left Markdown unchanged.
- Windows Obsidian isolated-vault checks covered Reading view and Live Preview edits, full-page sync, Undo/Redo, open and closed note updates on file/folder moves, missing source, insertion and offscreen mount/unmount. Canvas core was disabled. 121 tests and the production build passed.
- Prepared and opened isolated Android vault `Documents/Canvas2D-P5-QA` with only Canvas 2D Pro enabled and Canvas core disabled. The Reading view embed and inline editor opened on the tablet. Bundle SHA-256 matched local `a5801a009561d9439df43be9cef869904967f0b8b3efac9650c99a5c250086a7`. Physical IME/S-Pen acceptance, Android Live Preview and publication remain pending.

---

## 2026-12-01 — v0.4.0 Shared Board History

- Added one board session per open `.llc2d` vault file. Tabs refresh on committed edits and share Undo/Redo and a serialized save queue. A text edit or drag owns its transaction until completion or cancellation. Last close flushes pending changes and attempts recovery if the disk revision diverged.
- Windows Obsidian isolated-vault host testing passed cross-tab edit, Undo/Redo, protection while another editor is active, history retention after one tab closes and disk persistence with Canvas core disabled. Unit regressions cover clean external reload in both tabs and preservation of the recovery path after a dirty external change.
- ADB connected to Tab S11 (SM-X930). Copied the build and fixture only into isolated vault `Documents/Canvas2D-P4-QA`. Local and tablet plugin bundle SHA-256 match (`15869b22aa30d81ae88ab6b124ea5e17cba55639b140b8003e60dacb453cd5dc`). The user opened the vault. With Canvas core disabled and this plugin as the sole community plugin, Android host API checks passed new/open, Undo/Redo, disk save, non-destructive Canvas import/export. Manual IME and S-Pen checks plus restart verification remain pending.
- 119 tests across 16 files, typecheck and production build passed.
- QA-001 completed within the isolated-vault scope. The user confirmed the S-Pen menu with side-button hold and tip tap. Hover-only press generated a native button signal without a distinguishable WebView event. Android restart restored the physical Chinese text, card position, and document ID. Device evidence is in [QA-001-20261201.md](QA-001-20261201.md).
- Published [release 0.4.0](https://github.com/allen2123231/obsidian-canvas-2d/releases/tag/0.4.0). PR #8 merged at `ca738623382ddfcecc81acaeeb3a5fdc4cd2a03f`, and PR, main and release workflows passed. All three downloaded assets matched the tagged or locally built bytes, including the tested Android JavaScript hash. The Windows version regression fixture now removes inherited case variants of `npm_package_version` before setting its test value. TickTick IND-000 and all eight subtasks are completed.

---

## 2026-12-01 — v0.4.0 Primary Extension Rename

- The user selected `.llc2d` for version 1. New boards, Canvas imports and recovery copies use the new suffix. Earlier `.c2d` development files can be renamed because the content schema is unchanged. Restored views reject unsupported suffixes before loading or saving data.
- Windows isolated vault verified the direct file association with Canvas core disabled, opening a renamed board without altering its bytes, and creating new, imported and recovery boards. Updated the format specification, roadmap and TickTick. Typecheck, production build and 118 tests passed.

---

## 2026-12-01 — Session 24: v0.4.0 Independent Board Implementation

- Started v0.4.0 on `feat/p4-independent-boards`. Selected `.c2d` with a versioned identity envelope and the existing graph codec. A single graph models logic shapes and content cards. Import/export create separate sibling files and the export report lists viewer limitations and referenced assets. Its collection action preserves direct vault-relative references, verified on the Windows host.
- Added atomic revision checking, automatic recovery on close when saving fails, and flushing on plugin disable. Windows Obsidian 1.15.1 used an isolated profile with Canvas core disabled and Canvas 2D Pro as the only community plugin. Host API checks covered create/open/import/export, Undo/Redo, source retention, restart/tab restore, stale save rejection, recovery and disable/re-enable. A smoke test caught pending edits lost on disable before the close flush was added. Rechecked successfully after the fix.
- Scope remaining: shared Undo state for simultaneously open views and Tab S11 physical checks. ADB listed no attached tablet. No claim of physical input acceptance or stable 120fps.
- Gates: 117 tests across 16 files, TypeScript, production build and whitespace checks.

---

## 2026-12-01 — Session 23: v0.3.0 Release Closeout

- User requested completing v0.3.0, including the remaining REL-001 PR/merge/Issue #4 closeout and version publication. Prepared version 0.3.0 across package, lockfile, manifest and versions map, dated the release changelog and refreshed installation/release instructions.
- Found that version-bump skipped a new release when its minimum Obsidian version already existed in the map. Changed registration to use the target release key and added isolated same-minimum/changed-minimum script regressions. Source suite now contains 113 tests across 15 files; final release gates and GitHub results are recorded in the closeout below.
- Preserve the existing dated Tab S11 fixture acceptance and distinguish it from later source review fixes. No new tablet deployment or physical acceptance is claimed. PERF-001 stays deferred; custom format/independent mode/article editing remain v0.4.0/v0.5.0 plans.
- Included the user's prior planning and TickTick organization documentation in this branch so the accepted direction survives merge. No future runtime functionality is claimed.
- Closeout completed: PR #7 merged (`88b843c`), Issue #4 and milestone 3 closed, tag/release `0.3.0` published. PR/main/release CI passed; all three downloaded assets matched production/tagged content. Hashes, run links and device limits are in [RELEASE-0.3.0.md](RELEASE-0.3.0.md). TickTick v0.3.0 and REL-001 completed. A small documentation-only main follow-up records the observed result; no runtime changed after the release tag.

---

## 2026-12-01 — Session 22: Whole-List Organization and Code-First Titles

- User requested codes first and organization of the entire project list, superseding Session 21's suffix naming. Updated all 28 existing tasks without creating/deleting tasks. Four roots now represent v0.3.0, v0.4.0 / IND-000, v0.5.0 / EMB-000 and FUT-000.
- Classified loose settings, publication, Miro comparison and MCP proposals under future work; retained the original menu proposal as UX-002 under SPEN-002 with explicit overlap notes. Added missing codes, useful content and deterministic sibling order.
- Marked EDIT-001 and COMPAT-001 completed against the existing dated Tab S11 fixture evidence, replacing the overly broad 100%-compatibility task wording. Completion does not certify later source builds, arbitrary scenes, independent mode or article embeds. REL-001 and version roots remain pending; PERF-001 remains deferred.
- Read back all 28 updated tasks (26 active + 2 completed) and verified titles, hierarchy, ordering, content and statuses. No dates assigned; existing task IDs retained. Updated AGENTS and development plan; documentation-only checks, no runtime tests or implementation changes.

---

## 2026-12-01 — Session 21: Version-Based Planning and Task Tag Cleanup

- User approved the proposed version structure and requested removing unnecessary tags. Reused existing TickTick roots: v0.3.0 editing closeout, v0.4.0 independent boards (IND-000), v0.5.0 editable article boards (EMB-000). Renamed the former S-Pen/performance v0.4.0 root to future versions unassigned, retaining its children; PERF-001 remains deferred.
- Updated 13 planned subtasks to Chinese-first titles with code suffixes and logical sibling ordering. Removed four redundant task-tag associations in this project: `4` from two Phase 3 tasks and 「待分配」 from two inbox tasks. Shared account tag definitions remain intact.
- Refreshed Phase 3 parent content from stale 66-test wording to the reviewed 111-test source snapshot with separately scoped 105-test device evidence. No tasks completed, dates assigned, runtime changes, release or GitHub milestone edits.
- Synchronized AGENTS, development plan, README, FOLLOW_UP and changelog. Documentation-only validation; runtime tests not rerun.

---

## 2026-12-01 — Session 20: Custom Primary Format and Editable Article Plan

- User explicitly accepted a custom primary format with `.canvas` import/export and direct article editing of boards/logic diagrams. Replaced the former no-custom-extension policy in AGENTS and recorded ADR-010; selected extension remains pending FMT-001.
- Added `DEVELOPMENT_PLAN.md`: model/schema, safe persistence, independent entry points, shared document sessions, Canvas exchange with conversion reports, Reading view and Live Preview inline editors, and clean-vault/multiple-reference acceptance. Articles reference one board source; preview/fullscreen alone does not satisfy the final outcome.
- Planning only: current runtime routing/storage remain unchanged. Existing 111-test source evidence and dated tablet acceptance remain scoped to their actual builds; no runtime tests rerun for this documentation change. PERF-001 remains deferred and existing v0.4.0 freehand tasks retain their scope.
- TickTick 「🎨Canvas 2D Pro」 synchronization completed and read back: reused two proposal roots as IND-000 / EMB-000, reused the existing model question as MODEL-001 under IND-000, and added 12 subtasks. All 15 items are planned/incomplete with no start/due dates; each has dependencies and acceptance criteria. Actual task IDs are recorded in DEVELOPMENT_PLAN. Existing Phase 3 and v0.4.0 performance/freehand tasks were not modified. No release versions assigned.

---

## 2026-12-01 — Session 19: Pre-Publication Review & Independence Discussion

- User requested inspecting current modifications, committing/pushing to GitHub and discussing a fully self-sufficient plugin workflow. Scope remains the existing `feat/p3-editing-spen` branch; no main merge, release or product-policy change is authorized by the discussion alone.
- Standards and Spec reviews of the working tree against `7c7d3bd` found three reproducible persistence defects: native node/edge array order changed during fold/unfold; partial-overlap/boundary-touch membership differed from Canvas Enhance's strict full-bounds rule; `__proto__` IDs lost opaque collapse metadata through ordinary object assignment.
- Fixed native order preservation in `CanvasDataStore`, strict folding using original full bounds before nested groups compact, and own-property-safe metadata store/take shared by codec and graph transitions. Added six regression cases; the original failing cases now pass. Both reviewers rechecked and found no remaining blockers. Optional width/height alignment duplication was left as non-blocking to avoid an unrelated refactor.
- **111 tests / 14 files**, typecheck, production build and whitespace checks pass. Source review fixes have regression coverage; the earlier 105-test device-build hash and fixture acceptance remain accurately recorded in the dated acceptance report rather than being relabeled as a new device deployment.
- Independence analysis: rendering/editing/storage do not call another community plugin's runtime API. Current auto-open/toggle entry depends on native `canvas` views, and no direct `.canvas` extension registration or new-canvas command exists. A self-sufficient workflow should add its own open/create entry points, make native switching optional, retain `.canvas` compatibility, then validate in a clean vault without Canvas Enhance. This is a proposal, not an accepted replacement of the locked tablet/native-toggle policy.
- Publication target: `origin/feat/p3-editing-spen`, Conventional Commit for the reviewed persistence/alignment/acceptance snapshot. No main merge, Issue #4 closure or stable-120fps claim; PERF-001 remains deferred.
- Publication completed: `2eb75ebc204e3e79f75c64e5e39f43a8fc325e97` pushed; GitHub CI [46572823551](https://github.com/allen2123231/obsidian-canvas-2d/actions/runs/46572823551) passed. User then explicitly selected full independence with the built-in Canvas and other Canvas community plugins disabled. Recorded ADR-009 and the domain vocabulary, replacing the mandatory native-route assumption. Implementation is pending; no routing behavior was changed during this discussion. Follow-up documentation is committed separately.

---

## 2026-12-01 — Session 18: Equal-Width Snapping & Numeric Dimension Hints

- User confirmed same-height hints and paired top/bottom lines normal, then requested same-width support and numbers instead of Chinese labels. Added symmetric width matching for all four resize corners within the existing 6-screen-pixel tolerance, preserving the opposite corner, natural escape, min-size constraints, bypass and gesture Undo.
- Dimension brackets are horizontal for width and vertical for height, displayed on both compared cards. Labels show only the actual canvas-world dimension, at most one decimal with trailing zeros removed (`300`, `200.5`), using constant screen-space text size. No Chinese/English prefix or invented unit is shown; alignment hints remain transient.
- **105 tests / 14 files**, typecheck and production build pass. Eight width/paired-guide/history cases and seven numeric rendering cases were added. Deployed 119,057-byte bundle SHA-256 `a354e212e039e616d586da650d6174d57aef67157ccca4289bf547ca217c0160`, device/local match; prior bundle backed up locally.
- Native ADB input passed 12 width snap/escape/clear cases (four corners × three LODs), simultaneous width+height matching, and the 15 height/paired-line cases. Visually inspected screenshot of paired numeric `300`/`200` labels. Physical Compact height/paired-line confirmation is recorded; final Detail numeric UI and remaining physical cancellation/IME history checks are pending in `docs/EDIT-001-remaining-20261201.md`.
- **Final acceptance:** User confirmed final Detail numeric hints/drag/resize normal, physical group+child second-finger cancellation normal, and Chinese input Undo/Redo normal. Native header-click trace showed exact baseline restoration and redo; disk and Native/2D reopen retained the actual input `原始文字歷史測測試`, vendor metadata and correct history reset. Physical group trace contained several separate gestures, so only user-confirmed return-to-gesture-origin and retained child-relative placement are claimed; bounded CDP cancellation supplies the exact document-restore comparison. Tab S11 fixture checklist is complete; see the dated report for Windows/keyboard/large-document limits.
- Removed temporary input listeners/page helpers and ADB forward, restored the original snap setting, and restored known custom-view tab file identities affected by hot reload. Left the independent physical test file open with the user's saved text. Continuity docs updated; no performance claim or publication added.
- Remain on `feat/p3-editing-spen`; no commit, push, PR or merge. PERF-001 remains deferred.

---

## 2026-12-01 — Session 17: Remaining Device Workflows & Edge Endpoint Hit Fix

- Continued remaining EDIT-001 checks on the existing Tab S11 connection and isolated `EDIT-001 remaining 20261201` fixture folder. Native ADB input passed drag snap/escape and all four resize corners at Overview 0.3 / Compact 0.6 / Detail 1.0 (15 scenarios), Settings-off/context-menu-on persistence and corresponding drag behavior, node/edge toolbars, incident-edge deletion, marquee batch move/color/delete/Undo and transform fade.
- Real file targets, inline-link LOD gating, two-entry link popovers, and external Samsung Internet navigation passed at all three LODs. Detail file/link badges and native double-taps also passed; tap coordinates were precomputed to keep the second tap inside the 300ms window. CDP text insertion was used inside real editors/dialogs because Android ADB key injection is interpreted by the active Chinese IME.
- Found and fixed selected-edge endpoint hit priority: endpoint-center touches returned the overlapping card body, causing canvas pan instead of reconnect. Three scale regressions failed before moving selected visible endpoint checks before card/group bodies. Final device native endpoint-center reconnect now changes target and preserves edge metadata.
- **82 tests / 13 files**, typecheck and production build pass. Final deployed bundle SHA-256 `e733ef7a6ad99e5d9a67c7056318759f36b1048532f522208186f40a99e938cf`, device/local match; previous bundle backed up locally. No performance investigation resumed.
- User's physical Overview report: functionality normal, but same-height resize should have a hint and moving equally tall cards should show both top/bottom guides. Implemented all coincident edge guides after snapping (deduplicated spans), plus zoom-independent equal-height resize snap with paired `同高` dimension brackets. Labels sit beyond the branch dots. Existing tolerance, escape, settings/Alt bypass and one-gesture Undo behavior remain covered. **90 tests** and production build/typecheck now pass. Final follow-up bundle SHA-256 `6114a9952720e890f327fdf7cbc23e9e0e1c3ee0e255397ea78cd80ac92bbcfe`, device/local verified. Fifteen additional native scenarios passed across all LODs; screenshots visually checked. Compact/Detail physical feedback is pending.
- CDP touch injection passed complete group/child/edge cancellation on second touch. CDP mouse+Alt passed bypass on the Android host; Windows hardware testing is not claimed. Physical LOD hand-feel/cancellation/IME-history confirmations are being collected separately; see `docs/EDIT-001-remaining-20261201.md` for current acceptance status.
- No commit, push, PR, merge, release or Issue #4 closure.

---

## 2026-12-01 — Session 16: EDIT-001 Device Acceptance & Native Persistence Fix

- Continued EDIT-001 on `feat/p3-editing-spen`; connected Tab S11 at `192.168.1.23:43743`. Initial installed bundle/manifest/styles hashes matched the checkout. Canvas Enhance is `1.0.13`.
- Built disposable fixtures in vault folder `EDIT-001 acceptance 20261201-1107`; original canvases were not used for test edits. Reproduced native migration clearing `collapsed` when `metadata.version` is absent, plus native import/save losing external edges whose endpoints were packed in `collapsedData`. Version stamping alone did not fix the edge loss.
- Corrected ADR-006's runtime/disk distinction. Added `CanvasPersistence`: native-compatible disk JSON contains absolute children, all edges, full group bounds and collapse flag; parse folds groups back into compact runtime snapshots. Saves clone the document, preserve existing metadata versions, and fill a missing version for current collapse state. Opaque collapse-container fields survive via the existing extension namespace, including expand/save/reopen/recollapse; reserved ink schema is unchanged.
- Added persistence/view/IME regressions and reusable legacy packed `.canvas` fixture: **78 tests / 12 files pass**, typecheck and production build pass. Initial regression failed before the codec fix; opaque collapse metadata also failed before transition preservation was added.
- Backed up the previous deployed bundle locally, deployed/reloaded the final plugin, and verified SHA-256 `240ff7d060db0e553a8b9cd8de2afda70d7eba4f126f9a2ef042f77e464e2374`. Final-build host-API tests passed exact whole-document comparisons through native load/save/2D reopen (only intended native color change), native expand/collapse, and expanded/collapsed frame deletion with Undo/Redo. Real file/link native dialogs cancelled without mutation.
- User physically entered Chinese and pressed Done; disk and reopened 2D view retain `中文輸入測試`. User closed that tab, so its physical IME Undo history was unavailable. User also confirmed S-Pen selection/drag, palm rejection and side-button menu normal. These are user confirmations, distinct from CDP host/API checks.
- Detailed evidence and remaining physical LOD snapping/toggle/cancellation/navigation/workflow checks: `docs/EDIT-001-20261201.md` and `docs/FOLLOW_UP.md`. EDIT-001 remains open; no commit, push, PR, merge, release or Issue #4 closure. PERF-001 remains deferred; no new performance measurement or stable-120fps claim.

---

## 2026-12-01 — Session 15: Resize Alignment Snapping & Tablet Markdown Reading Enhancer

- Implemented two user-requested polish features and verified live on Samsung Galaxy Tab S11 (`192.168.1.23:33607`, `:42525`, `:40007`), expanding test coverage to **66/66 passing tests** (typecheck & production build green):
  - **4-Corner Resize Alignment Snapping (`src/core/AlignmentEngine.ts`, `src/core/EditingSession.ts`, `src/view/Canvas2DView.ts`, `tests/alignmentEngine.test.ts`)**: Added `alignResizeRectangle` and `beginResize` so dragging any corner (`nw`/`ne`/`sw`/`se`) snaps the active edges within 6 screen pixels against visible neighbor edges/centers with transient 1px accent guides, clean escape past tolerance, and full Settings/Alt bypass support.
  - **Tablet Markdown Reading Enhancer (`src/view/MarkdownTabletEnhancer.ts`, `src/settings/PluginSettings.ts`, `src/main.ts`, `styles.css`)**:
    - **Wide Reading Column (`96%` default, configurable `56%–100%`)** + **125% Proportional Whole-Page Scale (`75%–180%`, `±5%` via floating `Aa` pill)** scaling body text, inline title, H1–H6 headings, Properties, callouts, code blocks, and tables cleanly with native reflow.
    - **120Hz GPU Reading-Mode Pinch-to-Zoom (`100%–300%`) + Inertial Pan**: Uses `translate3d + scale` camera transform (preserving Obsidian's virtual scroller so zoomed text never blanks out) with web-like `0.95` low-friction inertial momentum and seamless handoff to native vertical `scrollTop`, plus a floating `150% ↺` reset pill.
    - **Reading-View Double-Tap Edit Guard & Drawer-Swipe Shield**: Guards `view.toggleMode()` during a 900ms window after detected double-taps (verified across 7 CDP gap sweeps `60–350ms` while preserving explicit header toggle clicks), and stops horizontal swipe bubbling inside Markdown content so Obsidian Mobile side drawers never open accidentally.
  - **Device Vault Note**: Diagnosed and patched the user's tablet vault snippet (`antigravity-nord.css` lines 1000 & 1017) where `--safe-area-inset-bottom` wasn't subtracting `--keyboard-height` on Android 16, restoring full keyboard-aware Markdown height (outside this repo).

---

## 2026-11-30 — Session 14: UX-001 Basic Interaction Polish, Band 08 Scheme 1 Color Strip & Marquee Multi-Select

- Completed the UX-001 basic interaction refinement pass and verified live on Samsung Galaxy Tab S11 (`192.168.1.23:40069` & `:33607`), expanding test coverage to **65/65 passing tests** across 10 test files (typecheck & production build green):
  - **Safe Touch Pan + 180ms Long-Press Drag (`src/input/InputController.ts`)**: Touch sliding on unselected cards/groups pans the canvas safely; pointerup commits selection cleanly; holding 180ms arms direct drag without lifting. S-Pen and mouse preserve immediate drag.
  - **Non-Leaking Tap-Outside & Group Double-Tap Symmetry**: Tapping outside an active inline editor finishes editing gracefully and consumes the touch; double-tapping groups now opens inline label editing symmetrically with text cards.
  - **Detail LOD (`scale ≥ 0.72`) Link Interaction (Option 4B) + Toolbar `↗ / 🔗` Entry (`src/render/Canvas2DRenderer.ts`, `src/view/Canvas2DView.ts`)**: Aligned `COMPACT_THRESHOLD` and `LINK_INTERACTION_MIN_SCALE` at `0.72` so Overview/Compact lock card links against accidental jumps while Detail (`≥ 0.72`) activates underlined inline `[[wikilink]]` tapping and File/Link top-right `↗` badges. Added toolbar `↗` (1 link) / `🔗` multi-link popover for File, Link, and multi-link Text cards at any zoom.
  - **Color Picker Scheme 1 (Figma Band 08 `45:190`) & Drawer-Swipe Shield (`src/view/Canvas2DView.ts`, `styles.css`)**: Replaced native color menus on node, multi-select, and edge toolbars with an in-place 7-swatch color strip (`[ < ]` + Default + Canvas 1–6). Blocked horizontal swipe bubbling (`touch-action: none` + `touchmove` interception) so swiping across floating bars or color swatches never triggers Obsidian Mobile's left/right drawers.
  - **Transform Auto-Fade & Marquee Multi-Select (`src/core/EditingSession.ts`, `src/input/InputController.ts`, `src/render/Canvas2DRenderer.ts`, `src/view/Canvas2DView.ts`)**: Toolbars auto-fade (`is-transforming`) during drag/resize/marquee/pinch. Added the 4th `box-select` button to `BottomCreationDock` with single-Undo `beginMoveMany`, `updateNodesColor`, and `removeNodes`. Double-tap blank canvas remains `Fit to View`.

---

## 2026-11-30 — Session 13: V2 Tablet Implementation, Lark Inline Editing, Cinematic Camera Transitions & UX Audit

- Implemented the finalized V2 tablet interaction spec across core, renderer, input, and view layers (`60/60` unit tests passing, 10 test files, typecheck & production build green):
  - **4-Way Group Push-Aside & Memory Pull-Back (`src/core/GraphEngine.ts`, `src/core/types.ts`)**: Group expansion pushes overlapping neighbors (Down > Right > Up/Left, `24px` gap) using `ownedMemberIds` to prevent misclassifying overlapped neighbor groups; collapsing pulls back unmodified neighbors via `x-canvas-2d.groupPushMemory`.
  - **6 Lossless Shapes, 4-Corner Resize, 4-Way Lark Quick-Branch & Edge Selection (`src/core/EditingSession.ts`, `src/input/editingHandles.ts`, `src/render/Canvas2DRenderer.ts`, `src/input/InputController.ts`)**: Added `styleAttributes.shape` rendering/switching (2×3 `ShapePickerPopover`), 4-corner resize handles, 4-way blue quick-branch/connect dots (auto-hidden below `140px` projected width), selected edge highlighting with draggable reconnect endpoints, and `EdgeSelectedToolbar`.
  - **V2 `r = 16` 3D Floating Toolbars (`src/view/Canvas2DView.ts`, `styles.css`)**: Above-card 6-button bar, auto-fading bottom creation dock, persistent top-header `Undo / Redo`, and 4s Undo delete toast.
  - **Lark-Style True Inline Editing for Text Cards & Groups on Android**: Solved Obsidian Mobile's double-keyboard-inset canvas squash by temporarily reparenting `.canvas-2d-container` onto `document.body` (`.is-editing-pinned` via CSS custom properties `--canvas-2d-edit-top` / `--canvas-2d-edit-height`) strictly below `.view-header` and above the soft keyboard. Verified on Tab S11 via ADB screenshots (`192.168.1.23:33507` & `:33045`).
  - **Cinematic `easeOutQuint` Enter/Exit Camera Transitions (Option B)**: Added `animateCameraToAnchor` with distance-aware duration (`280–480ms`), keyboard-height prediction/memory (`lastKeyboardHeight`) to eliminate post-keyboard jump, unified scale+pan dolly-in, and 3-step exit (140ms fade-out, 360ms full-screen recenter at current zoom, 150ms delayed toolbar reveal).
- Added **Band 08 (`45:190`)** in Figma (`D56U3yJYnL8b54BsvQXc12`, Page 4) comparing 5 tablet color-picker designs for user selection.
- Completed a basic-interaction UI/UX audit (**UX-001** in `docs/FOLLOW_UP.md`) documenting 8 workflow conflicts/improvements (4 high priority, 3 medium priority, 1 user preference) prior to starting the high-priority UX refinement pass.

---

## 2026-11-30 — Session 12: Finalized V2 Tablet Interaction Spec in Figma

- Conducted a tablet UI/UX critique comparing live Lark Board captures (`192.168.1.23:33833`) against Canvas 2D Pro and finalized the V2 interaction blueprint in Figma (`D56U3yJYnL8b54BsvQXc12`, Pages 2 & 4):
  - **3D Tactile `r = 16` Floating Toolbars**: Upgraded `FollowCardToolbar` (`25:32`), `BottomCreationDock` (`13:6`), `ShapePickerPopover` (`25:60`), and added `EdgeSelectedToolbar` (`40:10`) with top inner bevel highlight, dual ambient shadows, frameless idle icons, and `44×44px` frosted ice-cyan active tiles (`r = 11`).
  - **Above-Card Single Focus & Persistent Undo/Redo**: `FollowCardToolbar` (`[Shape ▢⌄] | [Edit] [Color] [Duplicate] | [Coral Delete] [More]`) floats ABOVE the selected card (`120ms` fade-in) to avoid palm occlusion and downward branches; `BottomCreationDock` (4 buttons: Text/File/Group/Marquee) auto-fades on selection while `Undo / Redo` stays persistently in the top view header.
  - **Lark-Style 4-Way Quick-Branch Dots + 4-Corner Resize**: Demoted Mindmap `−` into `⋯` so card edges cleanly host 4-way blue quick-branch/connect dots (tap to spawn same-size connected card, drag to connect; auto-hidden when projected width `< 140px`).
  - **Lossless 6-Shape Switching (`styleAttributes.shape`)**: Added `CardShape` (`25:31`: Default, Pill, Diamond, Parallelogram, Database, Circle); File/Link stay rectangular; non-rectangles render centered compact text and open standard rectangular editor with Auto-Pan above Android soft keyboard.
  - **Edge Selection & 4-Way Group Push-Aside**: Added `EdgeSelectedToolbar` + draggable reconnect endpoints; upgraded Band 02 with `4-WAY PUSH` (group expansion pushes overlapping neighbors along priority Down > Right > Up/Left with `24px` gap and remembers `(-Δx, -Δy)` pull-back on collapse unless manually moved).
  - **Guardrails**: Optimistic delete with 4s Undo toast; S-Pen side-button split by target (blank drag = marquee, selected card = 0ms radial wheel).
- Pushing finalized spec docs to `feat/p3-editing-spen` before beginning V2 implementation.

---

## 2026-11-30 — Session 11: Figma 1:1 Design System, Tab S11 Runtime Screens & Interaction Matrix

- Created an editable Figma Design file **[Canvas 2D Pro — V1 Nord Frost (Tablet)](https://www.figma.com/design/D56U3yJYnL8b54BsvQXc12)** (`fileKey: D56U3yJYnL8b54BsvQXc12`, plan: `team::1278922493345961026`) via Figma MCP (`figma-create-new-file`, `figma-use`, `figma-generate-library`, `figma-generate-design`).
- **Page 1 (`01 · Foundations & Tokens`, `0:1`)**: Built `Primitives` (19 hidden color vars), `Semantic` (19 aliased color vars with explicit scopes and CSS `var(--...)` code syntax), `Metrics` (11 radius/spacing/size vars), 6 Text Styles (`Noto Sans TC`, `Geist`, `JetBrains Mono`), and a Foundations Specimen Board (`2:60`). Aligned `color/bg/canvas` to the actual Tab S11 runtime background `#2E3440`.
- **Page 2 (`02 · Components & Variants`, `1:2`)**: Built variable-bound component sets and components: `FrostControlButton` (`3:13`), `SpatialCard` (`3:60`), `GroupContainer` (`3:87`, with `STRETCH` constraints for resizing), `TabletHUD` (`3:88`), `EdgeLabelPill` (`3:99`), plus Phase 3 runtime components `BottomCreationDock` (`13:6`), `SelectionActionBar` (`13:25`), `SelectionHandle` (`13:44`), and `RuntimeCard` (`13:60`).
- **Page 3 (`03 · Tablet Screens (Tab S11)`, `1:3`)**: Connected to Tab S11 Ultra over wireless ADB (`192.168.1.23:36613`), launched Obsidian, captured the live Phase 3 screen, and cross-referenced `.stitch/designs/mcp-toolkit-tab-s11-runtime.png` and `.stitch/designs/phase3-runtime-specimens.png`. Rebuilt 3 editable `1691×1056` Tab S11 screens (`14:242` Overview full board, `14:437` Phase 3 live selection/editing, `14:631` Collapsed iOS Stack & 3-Tier LOD) with exact Android 16 status bar, Obsidian tab/view headers, dual-tier bottom toolbar, selection handles, and solid triangular arrowheads on all Bezier edges.
- **Page 4 (`04 · Interaction States & Flows`, `18:2`, board `18:3`)**: Added a 6-swimlane interaction state matrix mapping every implemented component and user interaction across Phase 1–3 (`Spatial Card` 5-state lifecycle including `6px` alignment snap & inline editor, `GroupContainer` expand/reveal/collapse stack, `Mindmap` collapse orb & drag-to-connect, `BottomCreationDock` + `SelectionActionBar` + `EditingSession` Undo/Redo, Viewport gestures + HUD `:active` + 3-Tier LOD, and S-Pen hardware split + Context Menu + Native Canvas toggle).
- Verified every page and screen visually via Figma MCP `get_screenshot` after targeted layout/contrast/arrowhead fixes. No plugin runtime code changed; documentation handoff pushed to `feat/p3-editing-spen`.

---

## 2026-11-30 — Session 10: GitHub Phase 3 Handoff Snapshot

- User requested uploading the updates to GitHub. Prepared the current `feat/p3-editing-spen` snapshot for a Conventional Commit and push to `origin`; publication is to the feature branch, not a main-branch merge or release.
- Included Phase 3 editing, alignment, contextual card actions, S-Pen routing, lossless history, tests/test runtime configuration, continuity/design/decision/benchmark/follow-up docs, and the two runtime screenshot references required by `docs/DESIGN.md`.
- Re-ran **55 tests in 9 files**, typecheck, production build, and diff whitespace checks successfully. Fetched origin before publication; no remote Phase 3 branch existed at preflight.
- Local `.tmp/` device backups, raw profiles, vault test documents, dependencies, and generated `main.js` remain ignored and are not part of the source handoff.
- EDIT-001 remains pending full manual functional acceptance; PERF-001 remains explicitly deferred. User's upload request authorizes this work-in-progress handoff; it does not certify acceptance, merge to `main`, or close Issue `#4`. GitHub Actions runs on the feature-branch push.

---

## 2026-11-30 — Session 9: Alignment & Card Actions Deployed to Tab S11

- User requested deployment/restart and an operation checklist while retaining performance deferral. Connected the existing SM-X930 over ADB; backed up the currently installed plugin and `Phase 3 驗證.canvas` under ignored `.tmp/phase3-alignment-deploy-20261130/backup/`.
- Re-ran **55 tests / 9 files**, typecheck (through production build), and production bundle successfully. Deployed `main.js` (63,491 bytes), `manifest.json`, and `styles.css` with the project deployment script, then restarted Obsidian.
- Verified all three device SHA-256 hashes against local files. Bundle hash: `c19201b27c97002dde87bee1bc928ccae74b194f703f598ae82e625faa9d447b`.
- Observed Obsidian foreground (PID 396), opened the existing `Phase 3 驗證.canvas` through its URI, and selected the existing smoke-test card using a tap. Screenshot confirmed new edit/color/delete toolbar above the original dock, selection border, resize and connection handles. No card content or positions were intentionally changed during this smoke check.
- A bounded startup log sample contained no matching fatal / uncaught JS errors. Screenshots retained under `.tmp/phase3-alignment-deploy-20261130/`; this is startup/entry-point verification, not full feature acceptance.
- Updated AGENTS and EDIT-001 to deployed / manual acceptance pending. Test edge/center alignment and escape, settings toggle, group movement/cancellation, text/IME and native property dialogs, color/delete, Undo/Redo, file/link selection/navigation, and save/reopen/native round-trip next.
- **PERF-001 stays deferred:** no gfxinfo reset, profiling, tracing, or new performance claims this session. No commit, push, or merge performed.

---

## 2026-11-30 — Session 8: Deferred Performance Follow-up, Drag Alignment & Card Actions

- User explicitly deferred the slow-frame investigation and prioritized alignment/card editing. Created local **PERF-001** and **EDIT-001** in `docs/FOLLOW_UP.md` with evidence, limits, resume steps, and acceptance criteria. No new GitHub issue, automation, or device tracing was started.
- Continued on `feat/p3-editing-spen`; preserved current runtime/Stitch design documentation and prior uncommitted work.
- Added `AlignmentEngine`: nearest card/group edge and center snapping within **6 CSS screen pixels**, translated to world space by zoom. Targets are snapshotted once per gesture, excluding moving group members, graph-hidden nodes, and nodes outside the viewport. The desired unsnapped location accumulates independently, allowing natural escape from a guide. Group members receive the same final translation.
- Added transient 1-screen-pixel accent dashed guides, cleared on finish/cancel/pinch. `Align while dragging` defaults on, can be changed through Settings or the context menu, and desktop Alt temporarily bypasses it. No alignment metadata is written into `.canvas`.
- Added one selection-only Nord Frost toolbar above the existing dock: edit, color, delete. Text reuses the single on-demand textarea; group label, file path, and link URL use a native Obsidian dialog and commit only on Save. Color updates use JSON Canvas `color` 1–6 or remove it for default.
- Card removal deletes its incident edges as one Undo operation. Removing a group removes its frame while retaining contained cards; collapsed groups expand their relative-coordinate children before frame removal. Undo restores the exact previous snapshot, including collapsed state and unknown metadata.
- File/link card first tap now selects so tablet users can reach editing actions; subsequent tap opens the target. Inline wikilinks keep direct navigation. Mouse right-click shares the existing S-Pen context menu.
- **Validation:** 9 test files / **55 passing tests**, typecheck passes, production build passes. Added coverage for snap tolerance/nearest targets/offscreen exclusions, group relative placement, bypass/escape/cancel, metadata-preserving property edits, card/edge deletion, collapsed-frame removal, and touch file/link selection.
- **Remaining:** new alignment, toolbar layout, native dialog, pen/touch feel, Android IME, and native round-trip device acceptance under EDIT-001. No new deployment, restart, commit, push, or merge this session; earlier benchmark/device smoke-test results belong to the previous build.

---

## 2026-11-30 — Session 7: Separated Gestures & Rendering-Stage Profiling

- Used the existing ADB connection and forwarded the active Obsidian WebView debugger. Installed temporary in-memory timing wrappers for renderer, text layout, pointer movement, and edit callbacks; no plugin source/deployment change.
- Valid native ADB background-pan sample: 1,496 frames, 1 janky (0.07%), P50/P90/P95/P99 5/11/13/19ms. Pointer classification confirmed 566 pan moves and no object edits. JS renderer P90 0.9ms.
- Valid native ADB card-drag sample: 1,070 frames, 0 janky, P50/P90/P95/P99 5/11/14/20ms. 525 edit-delta calls across 12 gesture transactions; renderer P90 1.0ms, edit-delta P90 0.1ms. Back-and-forth test motion has small coordinate rounding drift in the test copy.
- Two manual pinch attempts were not pure pinch: first had 2,732 pinch-move callbacks plus 58 edit-delta calls; repeat had no pinch callbacks and 1,682 edit-delta calls with unchanged zoom. Kept the raw samples, excluded them from isolated-pinch acceptance. A preliminary pan dry run also hit object geometry and was discarded using the same event classification check.
- Added a verified synthetic two-touch CDP sample through the ADB-forwarded WebView connection: 576 pinch-move callbacks, zero edit-delta calls; renderer P90 1.7ms; system 588 frames / 113 janky (19.22%), P50/P90/P95/P99 10/14/15/18ms. This is a different injection path and is **not native/manual pinch acceptance**.
- Last 120 valid frame records per sample show UI-to-sync P90 ~1.8–2.4ms and submission-to-GPU-completion P90 ~9.3–12.9ms. Intervals overlap; no percentile addition or exact per-frame linkage to the JS wrappers is claimed. Main-thread drawing/editing is not the demonstrated dominant cost in these samples; WebView/Android rendering submission/completion is the next trace target. No individual visual effect or GPU saturation is proven.
- A/B/A on the later collapsed-timeline scene: normal and restored panning each reported P90 12ms, while frozen renderer produced zero new system frames. Empty-run `4950ms` percentile values are invalid sentinels, not performance measurements. This confirms frame production is tied to redraws but does not alone locate a specific bottleneck.
- Removed temporary wrappers and restored the viewport. Benchmark scripts, CPU samples, stage analysis, and raw counters remain under ignored `.tmp/phase3-device-20261130/`; summary added to the benchmark report. Preserve concurrent user changes to `docs/DESIGN.md`. Issue `#4` stays open.

---

## 2026-11-30 — Session 6: Manual Pan / Pinch / Drag Performance Readout

- User reported completion of the manual pan, two-finger zoom, and card-drag workload. Read and saved app-wide `dumpsys gfxinfo md.obsidian` without resetting the accumulated sample; raw output is `.tmp/phase3-device-20261130/gfxinfo-manual.txt`.
- Same Obsidian PID `26374`, foreground app still Obsidian, active display mode approximately 120Hz. Stats-since marker `387152339594298ns` corresponds to the manual-test reset at the end of Session 5.
- **6,136 frames, 47 janky (0.77%), P50 6ms / P90 13ms / P95 16ms / P99 24ms**. Legacy jank: 707 (11.52%). GPU P50/P90/P95/P99: 3/8/10/17ms; slow UI-thread counter 9, slow draw-command counter 42, missed Vsync 1, missed frame deadlines 47.
- Current jank percentage passes the <1% target, but P90 remains above 8.33ms. No stable-120fps acceptance; app-wide counters cannot separate gesture costs or reveal actual canvas FPS. Mixed manual workload is not a controlled regression comparison to synthetic Overview panning.
- Updated the benchmark report and AGENTS status. Next performance step is separate pan/pinch/drag sampling and frame-level profiling; pen/IME and other functional acceptance remain pending. No code or deployment changes in this session.

---

## 2026-11-30 — Session 6: Stitch Synced to the Deployed Tab S11 Interface

- Identified the mismatch: the former Stitch mockup showed a fabricated left sidebar, dashboard header and metadata cards; the actual plugin renders inside Obsidian's native shell with an edge-to-edge 2D canvas, centered five-button creation dock and bottom-right three-button zoom HUD.
- Updated `docs/DESIGN.md` with a runtime-first element inventory derived from `Canvas2DRenderer.ts`, `ThemePalette.ts`, `Canvas2DView.ts`, `styles.css`, and the 2960×1848 device capture. The older descriptive sections remain historical context where they conflict.
- In Stitch project `716278935427476617`, replaced the old main reference screen (`aa9c571b667a46dca2ab113054c2d791`) with the exact Tab S11 PNG and a matching image-backed HTML reference. Download verification confirmed the uploaded image bytes equal the local capture (2960×1848).
- Initially added an illustrative 16-specimen screen (`ce75ffb167374b85896c672281af6f3f`), then replaced it after review with a 10-state board made only from Tab S11 screenshot crops: Overview and Detail cards, selected card controls, text editor, expanded and collapsed group states, dock, zoom HUD, and connectors. No fabricated component pixels remain on the board. The 1780×2300 PNG was downloaded from Stitch and verified byte-for-byte against the local board. The HTML embeds four original 2960×1848 captures. Individual image-backed specimens cannot be edited as DOM/vector components; file/link, hover, and mindmap states await real captures.
- Created and displayed runtime design system `assets/16278668924264424601`, applied it to the specimen screen, placed both current screens together, and hid the superseded conceptual design/screens in the Stitch project. This was a design/documentation sync; no plugin code or tablet build changed.
- Updated the Stitch design system guidance to specify the sampled canvas background `#2E3440` and live Obsidian sans typography. Stitch's generated Material token still maps `background` to `#0d131e`; the exact image-backed screens and source code remain authoritative for visual fidelity. Restored the collapsed test group on the Tab S11 after taking specimens.
- Corrected the main Stitch reference after noticing its image came from `Phase 3 驗證.canvas`, not the original `MCP Toolkit 總覽.canvas`. Opened the original in 2D Engine on Tab S11, captured its fitted 2960×1848 display, and replaced both screenshot and self-contained HTML on screen `aa9c571b667a46dca2ab113054c2d791`. Downloaded the Stitch screenshot and verified exact byte equality with `.stitch/designs/mcp-toolkit-tab-s11-runtime.png`; saved the 10-state board at `.stitch/designs/phase3-runtime-specimens.png`. The tablet's wireless ADB connection dropped after capture; no further device changes were made.
- Original acceptance tasks remain: manual S-Pen/IME, Native Canvas interoperability and performance follow-up (P90 currently 11ms in the initial synthetic pan sample).

---

## 2026-11-30 — Session 5: Phase 3 Tab S11 Deployment & Initial Device Smoke Test

- Connected SM-X930 via wireless ADB, backed up the installed plugin and original canvas, built Phase 3, deployed all three plugin files, verified SHA-256 equality, and restarted Obsidian.
- Observed the 2D view with the new dock and the Overview emoji-dot fix. Display service reports approximately 120Hz active mode.
- Created and opened `Phase 3 驗證.canvas` as the editing test copy. Verified dock text creation, Escape cancellation, double-tap editing, ASCII text save, dragging, resizing, Undo and Redo through injected device input and saved-file pulls.
- Initial background-pan measurement: **888 frames**, **1 janky frame (0.11%)**, **P50 5ms / P90 11ms / P95 13ms / P99 20ms**. P90 misses the 8.33ms target; app-wide gfxinfo is not direct canvas FPS. See `docs/benchmarks/tab-s11-phase3.md` for workload, limits, evidence, and manual tests.
- Original canvas re-pull showed a timeline group position change relative to the pre-deployment backup, with 30 nodes / 15 edges retained. Cause not established; kept both snapshots and did not restore over possible user edits. Automated editing used the visibly confirmed test copy.
- Manual Android Chinese IME, S-Pen/palm/side-button, multi-touch, edge/file/group workflows, Native Canvas round-trip, and a separate manual performance sample remain pending. Issue `#4` remains open; no push/merge performed.

---

## 2026-11-30 — Session 4: Phase 3 Editing Implementation (`feat/p3-editing-spen`)

### Confirmed Starting State
- Read `AGENTS.md`, `docs/DESIGN.md`, and this log. Local `main` was clean at `58dca5c` (Phase 2 PR `#6`); GitHub Issues `#1`–`#3` are closed and Issue `#4` is open.
- Created `feat/p3-editing-spen` from `main`, retaining the locked V1 Apple × Nord Frost visual system and reserved ink contracts.

### Implemented Locally
- Overview text cards suppress their additional accent dot and its spacing when the title starts with a colored-circle emoji or `🎯`.
- `EditingSession`: one history entry per gesture, 100-entry snapshot limit, no-op detection, branching redo, cancellation, and history reset on file reload. JSON snapshots preserve document/node/edge/vendor metadata and `x-canvas-2d.inkStrokes`.
- Drag cards and groups in world coordinates; expanded group members move once, and collapsed group children retain their relative coordinates. Selected cards/groups expose a screen-sized bottom-right resize handle (minimum 120×80); collapsed stacks cannot be resized.
- Selected nodes expose a separate bottom `+` handle for drag-to-connect, with a live edge preview. Dropping on a different visible node creates a standard JSON Canvas arrow edge; cancelled/self/missing-target drops create nothing.
- Double-tap a text card to mount one textarea in `.canvas-2d-overlay-layer`. Input uses Obsidian's 2-second debounced `requestSave`; blur / Ctrl or Cmd + Enter commits one text transaction, Escape restores the original. The editor follows viewport transforms and commits before file unload / native switching.
- Nord Frost bottom dock adds text, vault-file, and group cards, plus Undo/Redo buttons. Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, and Ctrl/Cmd+Y work outside the textarea; textarea keeps native text undo and CJK composition behavior.
- Second-finger pinch cancels the current object gesture; pointer cancellation / lost capture restores the snapshot. Pen-first contacts reject touch palms; a pen arriving after a touch takes over without producing a mixed pinch.
- S-Pen side-button menu offers selection, text editing, Undo/Redo, and reserved ink visibility. No freehand ink implementation or schema change.
- Added Obsidian runtime test doubles because the npm package provides type declarations only.

### Validation & Remaining Acceptance
- Typecheck and production build pass; **8 test files / 41 tests pass**, covering history/metadata/ink preservation, group moves, pointer routing, text editor lifecycle, and Overview dot regression. `git diff --check` is clean.
- Automated pointer and editor tests use lightweight doubles; they do not validate actual Android input, layout, IME, file saving, or device frame times.
- **Not yet deployed or benchmarked on Tab S11.** Validate touch/pen feel, resize/connection handle discoverability, Android keyboard/CJK IME, dock file picker, save/reopen/Native Canvas round-trip, undoing collapse, and 120Hz frame times before accepting Issue `#4`.
- No commit, push, PR, or merge performed during this session. Version remains `0.1.0-alpha.1` until release preparation.

---

## 2026-11-29 — Session 3: Phase 1 Merged (`#5`) & Phase 2 Canvas Enhance Collapse (`feat/p2-canvas-enhance-collapse`)

### Completed Today
- Merged PR `#5` (`feat/p1-mvp-2d-viewer`) into `main` with GitHub Actions CI green (closing Issues `#1` and `#2`).
- Improved `src/main.ts` with per-leaf `nativePreferredLeaves` / `seenLeaves` tracking so users can keep a Native Canvas tab and a 2D Engine tab open side-by-side without the Native tab being bounced back.
- Implemented **Phase 2 (`v0.2.0` — Issue `#3`)** on branch `feat/p2-canvas-enhance-collapse`:
  - `src/core/GraphEngine.ts`:
    - Collapsible Groups (`⊖` / `⊕`) using exact `canvas-enhance` v1.0.13 schema (`collapsed: true` + `collapsedData` with relative coordinates, ADR-006), plus external edge routing to collapsed group anchors.
    - Cycle-safe 4-direction Mindmap subtree collapse (`mindmapCollapsed: EdgeSide[]`) with descendant count badges (`+N`).
  - `src/render/AnimationEngine.ts`: 240ms quintic ease-out 120fps animations for group height transitions and card fade-in on expand (0% idle CPU).
  - Wired collapse toggles & S-Pen hover states across `Canvas2DRenderer.ts`, `InputController.ts`, and `Canvas2DView.ts` with debounced lossless `.canvas` persistence (`requestSave()`).
- Refined visual design to **V1. 冰藍微光 (Nord Frost — Apple × Antigravity)** and fixed group collapse discoverability/hit-testing:
  - Authored `docs/DESIGN.md` and generated a matching 11-inch tablet reference screen in Google Stitch (`projects/716278935427476617`, saved to `.stitch/designs/mcp-toolkit-tablet.png`).
  - Contextual-reveal UX: 0 collapse buttons during idle reading; pure-icon non-white circular V1 Nord Frost buttons (`⌃` immediately beside group title, `−` at mindmap anchors) appear only on select or S-Pen hover; collapsed groups render as V1 Nord Frost **iOS Notification Stack**.
  - Synced `groupToggleRects` / `groupHeaderRects` directly from rendered coordinates in `Canvas2DRenderer.ts` so wide groups (`2760px` timeline) collapse/expand reliably on tablet touch.
  - Unified all cards (`text`, `file`, `link`) across Overview / Compact / Detail LOD (`r = 14`, Frost vertical gradient, `1px` top specular sheen, subtle cyan `[[wikilink]]` pills, full-pill edge labels).
- Added unit tests (`tests/graphEngine.test.ts`): **4 test files, 13/13 tests passing**, `typecheck` 0 errors, `main.js` bundle `45.4 KB`.
- Deployed to Samsung Tab S11 and verified live V1 Nord Frost rendering + group collapse/expand.

### Next Session Plan (Milestone `v0.3.0` — Phase 3: Issue `#4`)
1. Minor visual polish: skip drawing the extra Overview status dot when a card title already starts with a color-circle emoji (`🟢`/`🔵`/`🟣`/`🟡`/`⚪`/`🎯`).
2. Cut branch `feat/p3-editing-spen` and implement card/group drag & resize, double-tap on-demand DOM text editor, bottom creation dock, drag-to-connect edges, Undo/Redo stack, and S-Pen precision editing polish.

---

## 2026-11-29 — Session 2: Phase 1 MVP 2D Viewer (`feat/p1-mvp-2d-viewer`) & Tab S11 Live Benchmark

### Completed Today
- Reconnected wirelessly to **Samsung Galaxy Tab S11** via ADB, pulled real vault canvas `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas` (35 nodes, 15 edges), and inspected `canvas-enhance` v1.0.13 collapse metadata (`collapsed` / `collapsedData` / `mindmapCollapsed`).
- Recorded **ADR-006** in `docs/DECISIONS.md` for 100% `canvas-enhance` schema compatibility.
- Implemented Phase 1 core modules (Issues `#1` & `#2`):
  - `src/core/Viewport.ts`: World↔Screen transforms, cursor-anchored `zoomAt`, `fitToBounds`, and bounding-box viewport culling.
  - `src/render/ThemePalette.ts`: Live Obsidian CSS variable extraction (handling RGB triplets) with Antigravity Nord fallbacks.
  - `src/render/TextLayoutCache.ts`: Markdown-lite parser (`#`–`###`, bullets, `**bold**`, `` `code` ``, `[[wikilinks|alias]]`) + CJK/Latin line-wrap cache + wikilink hitboxes (0 `measureText` calls during pan/zoom).
  - `src/render/Canvas2DRenderer.ts`: HiDPI backing store (`desynchronized: true`, `alpha: false`), dirty-flag RAF loop, viewport culling, groups, cubic Bezier edges + arrowheads + edge labels, 3-tier Zoom LOD (Overview / Compact / Detail), and reserved `IInkLayer` render hook.
  - `src/input/InputController.ts`: 1-finger inertial pan (120Hz frame-rate independent friction), 2-finger midpoint pinch-zoom, S-Pen hover & palm-rejection routing, tap navigation for `[[wikilinks]]` / `file` / `link` nodes, and double-tap background to fit-to-view.
  - `src/view/Canvas2DView.ts` + `styles.css`: Wired `ResizeObserver`, `css-change` palette sync, Fit-to-View header action, and bottom-right `+` / `−` / `⊡` HUD.
- Added unit tests (`tests/viewport.test.ts`, `tests/textLayoutCache.test.ts`): **3 test files, 11/11 tests passing**, `typecheck` 0 errors, `main.js` bundle **`32.8 KB`**.
- Deployed to Samsung Galaxy Tab S11 via `scripts/deploy-adb.ps1`, verified live auto-open in Overview & Detail LOD modes, and recorded `dumpsys gfxinfo` benchmark (`docs/benchmarks/tab-s11-phase1.md`):
  - **Total frames rendered**: `1,182`
  - **Janky frames**: **`0 (0.00%)`**
  - **50th percentile**: **`6ms`** (down from `10–11ms`, inside 120Hz `8.33ms` budget)

### Next Session Plan (Milestone `v0.2.0` — Phase 2: Canvas Enhance & 120Hz)
1. Merge `feat/p1-mvp-2d-viewer` PR into `main` (closing Issues `#1` and `#2`) and tag `v0.1.0` if ready.
2. Implement `GraphEngine` for Collapsible Groups (`⊖` / `⊕`, compatible with `canvas-enhance` `collapsed` + relative `collapsedData`) and 4-direction Mindmap subtree collapse (`mindmapCollapsed`) with 240ms spring animations.
3. Add optional offscreen bitmap caching / GPU profiling to push 90th percentile frame time below `8.3ms` on Tab S11.

---

## 2026-11-29 — Session 1: Tablet UX Audit & `obsidian-canvas-2d` Repo Initialization

### Context & Motivation
- Connected wirelessly via ADB to **Samsung Galaxy Tab S11** (`2960×1848`, 280 dpi / DPR `1.75`, Android 16 `targetSdk=36`, Obsidian `1.15.1`).
- Audited the vault `/sdcard/Documents/McpToolkit` (`AnuPpuccin` theme + `antigravity-nord.css` + `canvas-enhance-clean-toggles.css`).
- Fixed tablet CSS UX issues (status bar overlap, symmetrical 20px frame, 0ms Antigravity-style squeeze sidebars, Properties label width, codeblock flair overlap, toggle contrast, and removed mobile `backdrop-filter` & SVG `clip-path`).
- Measured real-device DOM Canvas performance after CSS optimizations via `dumpsys gfxinfo`:
  - Before GPU CSS cleanup: 95th percentile `24ms`, 90th `20ms`, 50th `11ms`.
  - After GPU CSS cleanup: 95th percentile `15ms`, 90th `14ms`, 50th `10ms` (still slightly above 120Hz `8.33ms` budget due to DOM+SVG Canvas + `Canvas Enhance` JS observers).
- Decided to build **Option 2**: a dedicated **JSON Canvas 2D Engine plugin (`obsidian-canvas-2d`)** combining 120Hz HTML5 2D Canvas rendering with `Canvas Enhance` collapse/LOD semantics and S-Pen readiness.

### Completed Today
- Installed GitHub CLI (`gh` v2.106.0) on Windows.
- Scaffolded `obsidian-canvas-2d` (`v0.1.0-alpha.1`) with:
  - TypeScript strict config + `esbuild` bundler + `vitest` unit test runner
  - Lossless `CanvasDataStore` + JSON Canvas 1.0 types + reserved `IInkLayer` / `x-canvas-2d.inkStrokes` schema
  - `Canvas2DView` skeleton + `autoOpenOnTablet: true` hook + Native ↔ 2D toggle command
  - GitHub Actions CI (`ci.yml`) and BRAT-compatible Release (`release.yml`)
  - ADB deployment script (`scripts/deploy-adb.ps1`)
  - Continuity docs (`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DEVLOG.md`, `docs/HANDOFF.md`)

### Next Session Plan (Milestone `v0.1.0` — Phase 1)
1. Reconnect ADB to Tab S11, pull `/sdcard/Documents/McpToolkit/MCP Toolkit 總覽.canvas`, and inspect exact `canvas-enhance` metadata keys (document as ADR-006).
2. Implement `Canvas2DRenderer` (HiDPI, viewport culling, CJK text layout cache, groups, cards, Bezier edges & labels, Antigravity Nord theme colors).
3. Implement `InputController` (1-finger inertial pan, 2-finger pinch-zoom, tap-to-open `[[wikilinks]]` and `file` nodes, S-Pen pointer separation).
4. Deploy to Tab S11 and record first `dumpsys gfxinfo` 120Hz benchmark comparison vs native DOM Canvas.
