# Design System: Canvas 2D Pro — MCP Toolkit Architecture Board

## Runtime reference and Stitch sync (2026-11-30)

This section records the Phase 3 UI **actually deployed to Tab S11** and overrides older conceptual examples below when they differ. The Stitch main reference uses `.stitch/designs/mcp-toolkit-tab-s11-runtime.png`: the original `MCP Toolkit 總覽.canvas` opened in 2D Engine on Tab S11. The older `.tmp/phase3-device-20261130/current.png` shows a separate Phase 3 test copy and is not the main Stitch reference. Obsidian supplies its own application top bar; the plugin owns only the full-size canvas, bottom-centered creation dock, bottom-right zoom HUD, and one temporary text editor. The old Stitch mockup with a custom left sidebar, dashboard hero, badges, fabricated node data, serif typography, and a black `#0e131d` background does not represent the product.

### Runtime color and type source

- `ThemePalette.ts` reads live Obsidian variables (`--canvas-background`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--color-accent`, `--canvas-color-1` through `6`). The visual result varies with the active Obsidian theme. Its Nord fallbacks are canvas `#2E3440`, card base `#383D49`, border `#4C566A`, heading `#ECEFF4`, body `#D4DAE5`, muted `#9AA5B8`, accent `#88C0D0`. Use the actual tablet capture for the current theme rather than treating fallbacks as exact pixels.
- Rendered cards use a vertical `#373E4D` to `#2F3542` gradient, a `1.4px` clipped top sheen, and a `1.1px` idle hairline. Colored cards add a semantic wash (`11%` Overview; `7.5%` Compact/Detail) and an accent border. Selection draws a `2px` accent border and a separate rectangle/handles. Radius `14px`.
- Canvas card and group text use Obsidian theme typography through `ThemePalette.fontSans` (with CJK fallbacks). Current code fallback is Inter / Noto Sans TC; `Geist` is a design preference, **not** a guarantee of the deployed canvas font. Do not substitute serif fonts or large dashboard headings.
- In Overview, the title is centered and the body hidden. If the title begins with a colored-circle emoji or `🎯`, the renderer omits the extra status dot and its spacing. Compact shows title/summary; Detail shows Markdown-lite text and wikilinks.

### Element specimen inventory

| Element / state | Deployed geometry and appearance | Visibility / behavior |
|---|---|
| Canvas background | Full plugin view; current Obsidian theme's `--canvas-background`, Nord fallback `#2E3440` | Dot grid only when enabled and zoom ≥ 0.35 |
| Text, file, link card | Same `14px` gradient shell and top sheen; text card has three LOD presentations | Color wash and hairline follow Canvas color 1–6; file/link text is cyan |
| Selected card | Accent rectangle; circular `−`-style bottom-right resize grip and separate bottom `+` connection grip, both dark fill `#2E3847` with accent rim | Visible only on selection; grips keep screen-size geometry under zoom |
| Expanded group | `16px` rounded, 6% semantic tint, 1.6px top sheen, subtle accent outline; frameless `● Title` above container | Collapse chevron appears beside title on selection or S-Pen hover |
| Collapsed group | `64px` high foreground stack, `#384354`→`#2E3542`, one recessed sheet offset down 9px; left dot/title, muted count, right circular `›` | Entire collapsed stack is tappable to reopen |
| Mindmap control | Dark circular `−` on outgoing edge when context revealed; collapsed state is circular cyan-rim count orb | Hidden in idle expanded reading |
| Edges and label | Curved connectors; small dark pill at edge midpoint with compact muted text | New connection shows straight live preview while dragged |
| Creation dock | Fixed bottom center; `6px` inset, `4px` gap, `18px` rounded gradient island with cyan top edge; five `48×48px`, `12px` radius buttons | Text, file, group, Undo, Redo; unavailable history buttons at 35% opacity |
| Zoom HUD | Fixed bottom right, 18px from right / 22px from bottom; three vertical `48×48px` buttons, 8px gap | Plus, minus, fit-to-view |
| Text editor | Single overlay textarea at selected card bounds; `14px` radius, 18px padding, accent border, theme secondary background | Mounted only after double-tap; removed after commit/cancel |
| S-Pen context | Native Obsidian menu, not a custom canvas card | Side-button actions: edit selected text, Undo, Redo, reserved InkLayer visibility |

### Stitch use

Keep one **runtime screenshot reference** and one **real-device element specimen board** in the same Stitch project. The specimen board uses unscaled crops of Tab S11 screenshots for Overview and Detail cards, selected card controls, text editor, expanded and collapsed groups, creation dock, zoom HUD, and connector labels. Its HTML embeds the original PNGs; the visual elements are image references rather than individually editable DOM components. The source board is `.tmp/phase3-device-20261130/runtime-specimens.html`, with a standalone embedded version beside it. File/link cards, S-Pen hover, and mindmap collapse have no captured specimen yet. Stitch designs must not invent permanent left navigation, dashboard banners, unsupported metadata, or content not present in the current `.canvas` file.

The Stitch design system's generated Material palette currently maps `background` to `#0d131e`, even after specifying the tablet color and updating the theme. This palette field does not match the actual canvas pixel `#2E3440`; use the real-device screens and runtime code for visual comparison and do not use that generated background token to regenerate the canvas.

### Editing additions (2026-11-30; deployed, not yet synced to Stitch)

- During object drag only, nearby visible object edges/centers snap within 6 CSS screen pixels. Guides are `--color-accent` / palette accent, 1 CSS px dashed (4px dash / 4px gap), drawn on canvas with no DOM layer or persistent idle marks. Guides disappear on release, cancellation, or pinch transition. Settings and the native context menu can disable snapping; desktop Alt temporarily bypasses it.
- One selection-only action island sits above the existing creation dock (72px higher), with three 48×48px icon-only controls: edit, color, delete. It follows the dock's 18px island / 12px button geometry, live theme surfaces and accent top hairline. It is hidden without selection and while the textarea is mounted. Idle reading stays free of these controls; no sidebar or permanent property panel is introduced.
- Text edit reuses the existing single textarea; group name, file path, and link URL edit use native Obsidian dialogs with Save/Cancel. Colors use native menus and standard Canvas 1–6 values. Removing a group removes its frame and retains its contents. All actions integrate with Undo/Redo.
- File/link first tap selects and reveals actions; tapping the selected card opens it. Inline text wikilinks retain direct navigation. Right-click shares the S-Pen context actions.
- Existing runtime screenshot and Stitch board describe the previous build. New build was deployed/restarted and its selection toolbar visually confirmed (`.tmp/phase3-alignment-deploy-20261130/selected.png`); full snap/dialog/IME functional acceptance remains pending.

## 1. Visual Theme & Atmosphere
A calm, tactile, precision-crafted spatial workspace designed for high-refresh-rate tablets (Samsung Galaxy Tab S11, 2960x1848, 120Hz, S-Pen) running Obsidian Canvas. It fuses Apple Freeform's serene subtractive geometry with Antigravity Nord Frost's atmospheric depth: generous rounded corners, whisper-thin top specular highlights, zero visual clutter during idle reading, and contextual pure-icon controls that appear only on tap or stylus hover. Density is "Daily App Balanced" (5/10), Variance is "Structured Spatial" (5/10), and Motion is "Fluid 120Hz Spring" (7/10).

## 2. Color Palette & Roles
- **Deep Polar Slate** (#262B35) — Primary infinite canvas background surface (never pure black)
- **Frost Surface** (#323846) — Unified base card elevation surface across all text, file, and link cards
- **Elevated Frost** (#384354) — Top stop of collapsed iOS Notification Stack group gradient and hovered card elevation
- **Recessed Stack** (#222834) — Recessed single-layer shadow sheet behind collapsed iOS Notification Stack groups
- **Frost Control Fill** (#2E3847) — Deep non-white circular button fill for contextual collapse/expand pure-icon triggers
- **Snow White Ink** (#ECEFF4) — Primary headings, group labels, and active titles
- **Cool Silver Text** (#D4DAE5) — Primary card body copy
- **Muted Slate** (#9AA5B8) — Secondary descriptions, metadata, and collapsed card counters
- **Whisper Hairline** (rgba(212, 218, 229, 0.12)) — Standard 1px card and group container borders
- **Ice Cyan Accent** (#88C0D0) — Primary interactive accent for focus rings, wikilinks, top specular highlights, and V1 Nord Frost circular control rims (saturation < 45%)
- **Semantic Status Dots** (desaturated Nord palette, used exclusively as subtle 4px status dots, 8% surface tints, and hairline rims):
  - Sage Green (#A3BE8C) — Released versions and stable milestones
  - Ice Cyan (#88C0D0) — Architecture, main control-plane development, and primary links
  - Soft Lavender (#B48EAD) — Experiments and prototypes
  - Warm Amber (#EBCB8B) — Verification, test cases, and traceability
  - Muted Coral (#BF616A) — Next release gates and blockers
  - Terracotta (#D08770) — Parallel feature branches

## 3. Typography Rules
- **Display & Headings:** Geist / Noto Sans TC — Semibold (600), tight tracking, clear weight-driven hierarchy (H1 20px, H2 17px, H3 15px, Group Label 15.5px)
- **Body:** Geist / Noto Sans TC — Regular (400), 13.5px with relaxed 21px line height, comfortable CJK + Latin wrapping
- **Monospace:** JetBrains Mono — Regular (400), 12px for inline code pills, branch names, version tags, and technical identifiers
- **Banned:** Generic Inter, serif fonts in UI, loud oversized display titles

## 4. Component Stylings
- **Unified Spatial Cards (Text / File / Link):** Every card shares a single architectural language — 14px continuous rounded corners, Frost Surface (#323846) fill, 1px top specular highlight sheen, subtle 1px hairline border, and generous 18px internal padding. Colored cards never use harsh thick bars; instead they blend a 7% semantic wash, a soft tinted hairline border, and a 4px semantic indicator dot beside the card title. Inline wikilinks render in Ice Cyan (#88C0D0) with a subtle 10% pill tint on hover.
- **Expanded Group Containers:** 16px rounded corners, 5% semantic tint fill, 1.5px top ice-cyan specular highlight line, and a completely frameless Apple-style header above the top-left (`4px colored dot + Semibold title`). Zero visible buttons when idle.
- **Contextual Pure-Icon Triggers (V1 Nord Frost):** Selecting a group or card (or hovering with S-Pen) smoothly reveals non-white circular Frost Control buttons (#2E3847 fill, 1.5px Ice Cyan rim, rounded SF-style vector glyph): a `chevron-up` icon positioned immediately beside the group title (always within thumb reach), and a `minus` icon at outgoing mindmap edge anchors. Zero text labels on buttons.
- **Collapsed Group (iOS Notification Stack):** Folds smoothly into a compact 64px card with 1 delicate recessed stack sheet behind it (inset 12px, offset +9px), vertical Elevated Frost gradient (#384354 to #2E3542), 1.5px top ice specular highlight, left colored dot + title, muted numeric count, and right circular `chevron-right` Frost button.
- **Collapsed Mindmap Badge:** Renders as a clean non-white circular Frost orb (#2E3847 fill, Ice Cyan 1.6px rim, centered bold numeric count in Ice Cyan).
- **Floating Tablet HUD:** Minimal bottom-right vertical control cluster (48x48px Android touch targets, 12px radius, #323846 fill, 1px Whisper Hairline border) for zoom and fit-to-view.

## 5. Layout Principles
- Spatial canvas organized into a clear horizontal timeline band at the top (`開發脈絡：已發布版本 → 主開發分支 → 下一版門檻`) with downward sub-branches, and four balanced vertical domain columns below (`架構與決策`, `開發與實驗`, `測試與案例`, `使用與發布`).
- Clean spatial separation with generous gutters between groups so cubic Bezier cross-domain edges (`指導實作`, `實測驗證`, `路由基礎`, `實戰驗證`) remain legible with pill-framed midpoint labels.
- 3-Tier Zoom LOD (Overview < 0.45, Compact 0.45-0.80, Detail >= 0.80) preserves the exact same unified card surface language across all zoom levels.

## 6. Motion & Interaction
- 120Hz quintic ease-out transitions (240ms) for group stack fold/unfold height and child card opacity fade-in.
- Frame-rate independent inertial touch panning and midpoint-anchored two-finger pinch-zoom.
- S-Pen hardware pointer separation for zero-latency hover cues and future palm-rejected InkLayer annotations.

## 7. Anti-Patterns (Banned)
- No persistent collapse button clutter during idle reading
- No stark pure-white circular buttons on dark surfaces
- No Chinese or verbose text labels inside icon buttons
- No pure black (#000000) backgrounds or harsh neon/purple outer glows
- No inconsistent card borders (mixing thick flat top bars with bare borderless boxes)
- No CSS `backdrop-filter` blur on mobile/tablet canvas layers (maintains locked 120Hz frame budget)
