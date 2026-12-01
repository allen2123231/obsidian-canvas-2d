# Canvas 2D Pro

An Obsidian canvas editor with its own 2D rendering and editing experience.

## Language

**Independent Canvas mode**:
Operation inside Obsidian with the built-in Canvas core plugin and other Canvas community plugins disabled. It is an Obsidian plugin workflow, not a separate application.

**Native Canvas**:
The canvas view supplied by Obsidian's built-in Canvas core plugin. It is distinct from the standard `.canvas` document format.

**Canvas interoperability**:
The ability to import and export standard `.canvas` documents with Native Canvas and other canvas tools. Export may require explicit degradation of features outside that format. Interoperability does not imply a runtime dependency on those tools.

**Primary board document**:
The authoritative, fully editable board saved in the plugin's own format. Its extension is pending selection.

**Board embed**:
An article's reference to a board document, with its own display area and view settings. Multiple articles can reference the same source.

**Inline board editing**:
Editing the referenced board directly within the article, including logic diagrams, without requiring a separate full-page view.

**Exchange copy**:
A separately exported representation for another tool. Its conversion report identifies unsupported or degraded content; it does not replace the primary document.
