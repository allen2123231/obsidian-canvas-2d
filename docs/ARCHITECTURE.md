# Architecture — `obsidian-canvas-2d`

## 1. Design Philosophy
Obsidian's native Canvas renders every card as a full DOM subtree and every edge as an SVG element. On high-resolution Android tablets (e.g., Samsung Galaxy Tab S11 at `2960×1848`, 120Hz), 25+ Markdown cards + SVG dot grid + plugin `MutationObserver` hooks push frame times above the `8.33ms` 120Hz budget.

**Canvas 2D Pro** solves this with a **Canvas-first + On-Demand DOM Overlay** architecture (the same core principle used by Figma, Excalidraw, and tldraw), while keeping **100% file compatibility** with standard JSON Canvas 1.0 (`.canvas`).

```mermaid
flowchart TB
    subgraph Obsidian["Obsidian Host"]
        File[".canvas File (JSON Canvas 1.0)"]
        View["Canvas2DView (TextFileView)"]
        Settings["PluginSettings"]
    end

    subgraph Core["Core Data & Graph"]
        Store["CanvasDataStore\n(Lossless Parse / Serialize / Undo)"]
        Graph["GraphEngine\n(Group Membership / Mindmap Tree / Collapse State)"]
        Anim["AnimationEngine\n(120fps Spring Collapse + Inertial Pan)"]
    end

    subgraph Rendering["HTML5 2D Rendering Pipeline"]
        TextCache["CJK Text Layout Cache"]
        Renderer["Canvas2DRenderer\n(HiDPI / Viewport Culling / 3-Tier LOD)"]
        Ink["InkLayer (Reserved)\n(World-Space S-Pen Strokes)"]
    end

    subgraph Interaction["Input & Editing"]
        Input["InputController\n(Touch Pan/Pinch + S-Pen Pointer Routing + Hit Test)"]
        Overlay["DomOverlay\n(Double-Tap Editor + Floating Action Bar)"]
    end

    File <--> View
    View <--> Store
    Store --> Graph
    Graph --> Anim
    Anim --> Renderer
    TextCache --> Renderer
    Ink --> Renderer
    Input --> Anim
    Input --> Ink
    Input --> Overlay
    Overlay --> Store
    Settings --> View
    Settings --> Renderer
```

---

## 2. Coordinate Systems
- **World Space `(wx, wy)`**: Identical to JSON Canvas 1.0 node coordinates (`node.x`, `node.y`, `node.width`, `node.height`).
- **Screen Space `(sx, sy)`**: CSS pixels relative to the `<canvas>` bounding rect.
- **Transform**:
  - `sx = wx * scale + offsetX`
  - `sy = wy * scale + offsetY`
  - `wx = (sx - offsetX) / scale`
  - `wy = (sy - offsetY) / scale`
- **HiDPI Backing Store**: Physical canvas resolution = `Math.floor(cssWidth * dpr) × Math.floor(cssHeight * dpr)` with `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` before applying world transform.

---

## 3. Rendering Layers (Back-to-Front Order)
1. **Background Fill** (`--canvas-background`, optional ultra-light sparse dot grid)
2. **Group Containers** (rounded frames + colored header bars + `⊖`/`⊕` collapse toggles)
3. **Edges & Arrowheads** (cubic Bezier curves connecting `fromSide` → `toSide` + edge labels)
4. **Card Nodes** (`text`, `file`, `link` rendered via 3-tier LOD + cached CJK line breaks)
5. **Mindmap Collapse Toggles** (`⊖`/`⊕` badges positioned along outgoing edge direction)
6. **Reserved `InkLayer`** (world-space S-Pen strokes rendered cleanly above cards)
7. **Selection / Hover Affordances** (accent outline, resize handles, S-Pen hover cues)
8. **On-Demand DOM Overlay** (only mounted when actively editing a card or showing contextual toolbar)

---

## 4. 3-Tier Zoom LOD (Overview Mode)
| Tier | Zoom Range (default) | Rendered Detail |
|---|---|---|
| **Overview** | `scale < 0.45` | Soft tinted fill + centered bold heading (matches Canvas Enhance Overview Mode) |
| **Compact** | `0.45 ≤ scale < 0.80` | Card header + concise summary lines + link badge |
| **Detail** | `scale ≥ 0.80` | Full Markdown-lite layout (headings, bullets, inline code pills, interactive `[[wikilinks]]`) |

---

## 5. S-Pen & Touch Pointer Routing Contract
Using W3C `PointerEvent.pointerType`:
- **`touch`**:
  - 1 finger = pan canvas (with inertial decay)
  - 2 fingers = pinch-to-zoom around midpoint
  - Tap = follow `[[wikilink]]` / open `file` node / toggle `⊖`/`⊕` / select card
- **`pen` (S-Pen)**:
  - Hover (`pressure === 0`, `buttons === 0`) = precision hover highlight on links, cards, and collapse buttons
  - Primary tip (`buttons === 1`) = select/drag card, resize handle, drag edge, or draw on `InkLayer` when Ink Mode is active (with full palm rejection for `touch`)
  - Side button (`buttons === 2` or `32`) = context action / lasso select / instant eraser in Ink Mode
  - Coalesced events (`getCoalescedEvents()`) = 240Hz+ smooth stylus curves

---

## 6. Non-Destructive `.canvas` Storage Contract
- Standard `nodes` and `edges` remain 100% JSON Canvas 1.0 compliant.
- Any unknown keys (including `Canvas Enhance` properties) are preserved verbatim by `CanvasDataStore`.
- Future `InkLayer` strokes live under optional top-level `"x-canvas-2d": { "version": 1, "inkStrokes": [...] }`, which native Obsidian Canvas safely ignores.
