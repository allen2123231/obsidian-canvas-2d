# v0.3.0 release closeout — 2026-12-01

- [PR #7](https://github.com/allen2123231/obsidian-canvas-2d/pull/7) merged into main at `88b843c46b25f88afc1c77f8907bd43c4df50217`.
- [Issue #4](https://github.com/allen2123231/obsidian-canvas-2d/issues/4) and milestone 3 are closed.
- [Release 0.3.0](https://github.com/allen2123231/obsidian-canvas-2d/releases/tag/0.3.0) is published, not draft/prerelease. Unprefixed tag matches manifest version for BRAT.
- Final local gate: 113 tests / 15 files, typecheck, production build and whitespace checks pass. Added two isolated version-script regressions for unchanged/changed minimum Obsidian versions.
- CI passed on [PR](https://github.com/allen2123231/obsidian-canvas-2d/actions/runs/46588659545), [merged main](https://github.com/allen2123231/obsidian-canvas-2d/actions/runs/46588744209) and [release](https://github.com/allen2123231/obsidian-canvas-2d/actions/runs/46588781911).
- Downloaded all three release assets and compared bytes against the local production JavaScript build and tagged manifest/CSS Git blobs (LF). Windows working-tree CRLF conversion is excluded.
- TickTick v0.3.0 parent and REL-001 are completed; EDIT-001/COMPAT-001 were already completed against the scoped device evidence.

| Asset | Bytes | SHA-256 |
| --- | --- | --- |
| main.js | 119623 | `323d823d565477b1e2b20299b7803449d7cdfbf9bfc0cecb315821e4c2d36be5` |
| manifest.json | 375 | `b80b7f9855943a0a67ad8c54a88ffa68435e1ea6bd0853df6f7d9ea3664653b3` |
| styles.css | 20770 | `5ab04e3e98e3dc63e7afd0360814fe74b75528bdcae6395655f94913bfb7867c` |

The [dated tablet acceptance](EDIT-001-remaining-20261201.md) remains tied to its 105-test deployed build. Later source-only corrections and this release have not been redeployed/reaccepted on hardware. Large/overlapping scenes, alternative keyboards and stable 120fps are not broadly certified. PERF-001 remains deferred.

Independent custom primary storage and directly editable article boards remain the v0.4.0/v0.5.0 targets in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md). Freehand ink remains future work. This release was published for BRAT/manual installation; no community directory submission was performed.
