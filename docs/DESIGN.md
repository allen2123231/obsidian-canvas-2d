# Design System: Canvas 2D Pro — MCP Toolkit Architecture Board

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
