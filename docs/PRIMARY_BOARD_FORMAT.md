# Canvas 2D Pro primary format

Version 1 uses the `.llc2d` extension. Obsidian registers it to the Canvas 2D Pro view. Earlier development copies with the `.c2d` suffix can be renamed to `.llc2d`. Their version 1 contents can be used as-is.

```json
{
  "format": "canvas-2d-pro",
  "formatVersion": 1,
  "documentId": "ca97891a-c8fc-4282-9c32-f13924d36862",
  "canvas": {
    "nodes": [
      { "id": "decision", "type": "text", "text": "批准？", "x": 0, "y": 0, "width": 200, "height": 120, "styleAttributes": { "shape": "diamond" } },
      { "id": "note", "type": "file", "file": "流程/說明.md", "x": 280, "y": 0, "width": 200, "height": 120 }
    ],
    "edges": [
      { "id": "approved", "fromNode": "decision", "fromSide": "right", "toNode": "note", "toSide": "left", "label": "是" }
    ]
  }
}
```

One graph serves diagram elements and content cards. `type` identifies the content source. Shape changes the visual treatment of a text card. Edges join stable node IDs and can specify sides. Group bounds describe containment on disk, and the existing graph codec reconstructs collapsed runtime groups. The codec keeps extension fields and reserved `canvas["x-canvas-2d"].inkStrokes`. An article will store its reference and view settings separately.

New, imported and recovery boards receive new document IDs. Ordinary saves and field changes retain the ID. Version 1 has no earlier primary schema to migrate. A later migration must preserve a source copy before writing the upgraded format. Invalid or unfamiliar versions fail to load. Before saving, the plugin compares the disk revision atomically against the loaded content. If saving fails during close, it attempts to retain the local edits in a separate recovery board.

Open tabs for the same vault file share one graph, Undo/Redo history and save queue. Completed edits refresh every open tab. A drag or text edit reserves the transaction until it finishes or is canceled. A clean external change reloads all tabs and starts a new history. If the board has local changes, an external edit blocks the save and the last tab can retain the local work in a recovery copy. A tab keeps its own viewport, selection and editor focus.

Import creates a sibling `.llc2d` file. Export creates a sibling `.canvas` copy and rounds geometry to the nearest integer per [JSON Canvas 1.0](https://jsoncanvas.org/spec/1.0/). Shapes, custom ports, collapse state and ink can depend on viewer-specific extensions. The export report lists compatibility differences, vault paths and missing references. Its collection action creates a separate directory with the exported canvas and its directly referenced files in their original vault-relative layout. Transfer the directory contents to the destination vault root. Links inside copied Markdown files and other indirect dependencies are outside this collection.
