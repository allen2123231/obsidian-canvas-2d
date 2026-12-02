import { Editor, FuzzySuggestModal, MarkdownRenderChild, MarkdownView, Notice, Platform, TFile, TFolder, setIcon, type MarkdownPostProcessorContext } from "obsidian";
import { BOARD_PREVIEW_DEFAULT_HEIGHT, BOARD_PREVIEW_MIN_HEIGHT, boardEmbedEditTransaction, boardEmbedMarkdown, boardEmbedPathEdits, clampBoardPreviewHeight, parseBoardEmbed, relocatedBoardPath, updateBoardEmbedPaths, type BoardDisplay, type BoardEmbedReference } from "../core/BoardEmbedReference";
import { BOARD_EXTENSION, PrimaryBoard } from "../core/PrimaryBoard";
import type Canvas2DPlugin from "../main";
import { BoardPreview } from "./BoardPreview";

class BoardEmbed extends MarkdownRenderChild {
  private preview: BoardPreview | null = null;
  private file: TFile | null = null;
  private host!: HTMLElement;
  private label!: HTMLElement;
  private openButton!: HTMLButtonElement;
  private displayButton!: HTMLButtonElement;
  private framing = false;
  private visible = false;
  private generation = 0;
  private lastPointerType = "";

  constructor(el: HTMLElement, private readonly plugin: Canvas2DPlugin,
    private readonly reference: BoardEmbedReference,
    private source: string,
    private readonly context: MarkdownPostProcessorContext,
    private readonly active: Set<BoardEmbed>) {
    super(el);
  }

  override onload(): void {
    this.active.add(this);
    this.containerEl.addClass("canvas-2d-embed");
    this.containerEl.setAttribute("contenteditable", "false");
    const header = this.containerEl.createDiv({ cls: "canvas-2d-embed-header" });
    this.label = header.createSpan();
    this.displayButton = header.createEl("button", { cls: "canvas-2d-embed-settings", attr: {
      type: "button", title: "Adjust framing", "aria-label": "Adjust framing", "aria-pressed": "false",
    } });
    setIcon(this.displayButton, "scan");
    this.openButton = header.createEl("button", { cls: "canvas-2d-embed-open", attr: {
      type: "button", title: "Open board", "aria-label": "Open board",
    } });
    setIcon(this.openButton, "external-link");
    const remove = header.createEl("button", { cls: "canvas-2d-embed-remove", attr: {
      type: "button", title: "Remove board from note", "aria-label": "Remove board from note",
    } });
    setIcon(remove, "trash-2");
    // This header is a widget, so pointer hits in the gutter between icons must not
    // set a Markdown caret inside the hidden code block.
    this.registerDomEvent(header, "pointerdown", event => {
      if (!(event.target instanceof Element && event.target.closest("button"))) event.preventDefault();
      event.stopPropagation();
    });
    this.registerDomEvent(header, "mousedown", event => {
      if (!(event.target instanceof Element && event.target.closest("button"))) event.preventDefault();
      event.stopPropagation();
    });
    this.registerDomEvent(header, "click", event => event.stopPropagation());
    let removePointerStartedInside = false;
    this.registerDomEvent(remove, "pointerdown", event => {
      const rect = remove.getBoundingClientRect();
      removePointerStartedInside = event.clientX >= rect.left && event.clientX < rect.right
        && event.clientY >= rect.top && event.clientY < rect.bottom;
    });
    this.registerDomEvent(remove, "click", event => {
      event.stopPropagation();
      // Mobile can redirect a nearby tap to a button. Only a real button hit should remove the block.
      const activate = event.detail === 0 || removePointerStartedInside;
      removePointerStartedInside = false;
      if (!activate) return;
      try { this.displayWriter()?.(); }
      catch (error) { new Notice(String(error)); }
    });
    this.host = this.containerEl.createDiv({ cls: "canvas-2d-embed-host" });
    this.host.style.height = `${this.reference.height}px`;
    this.installResizeHandle();
    this.registerDomEvent(this.openButton, "click", event => {
      event.stopPropagation();
      this.open();
    });
    this.registerDomEvent(this.openButton, "mousedown", event => event.stopPropagation());
    this.registerDomEvent(this.displayButton, "mousedown", event => event.stopPropagation());
    this.registerDomEvent(this.displayButton, "click", event => {
      event.stopPropagation();
      try { this.setFraming(!this.framing); }
      catch (error) { new Notice(String(error)); }
    });
    this.installFramingControls(header);
    this.installPreviewPenScroll();
    this.registerDomEvent(this.host, "pointerdown", event => {
      this.lastPointerType = event.pointerType;
    });
    this.registerDomEvent(this.host, "mousedown", event => {
      if (!Platform.isMobile && this.lastPointerType === "mouse") event.stopPropagation();
    });
    this.registerDomEvent(this.host, "dblclick", event => {
      if (this.framing || Platform.isMobile || this.lastPointerType !== "mouse" || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.open();
    });
    const vault = this.plugin.app.vault;
    this.registerEvent(vault.on("rename", (file, oldPath) => {
      this.reference.path = relocatedBoardPath(this.reference.path, oldPath, file.path, file instanceof TFolder);
      this.refreshFile();
    }));
    this.registerEvent(vault.on("delete", file => { if (file === this.file) this.refreshFile(); }));
    this.registerEvent(vault.on("create", file => { if (!this.file && file.path === this.reference.path) this.refreshFile(); }));
    this.registerEvent(vault.on("modify", file => { if (file === this.file) this.updatePreview(); }));
    this.registerEvent(this.plugin.app.workspace.on("css-change", () => this.preview?.refreshTheme()));
    const observer = new IntersectionObserver(entries => {
      this.visible = entries.at(-1)?.isIntersecting ?? false;
      this.updatePreview();
    }, { rootMargin: "180px" });
    observer.observe(this.containerEl);
    this.register(() => observer.disconnect());
    this.refreshFile();
  }

  private installPreviewPenScroll(): void {
    if (!Platform.isMobile) return;
    let pen: { id: number; y: number; scrolling: boolean; scroller: HTMLElement } | undefined;
    this.registerDomEvent(this.host, "pointerdown", event => {
      if (this.framing || event.pointerType !== "pen" || event.button !== 0 || pen) return;
      const scroller = this.host.closest<HTMLElement>(".cm-scroller");
      if (!scroller) return;
      event.preventDefault();
      event.stopPropagation();
      this.host.setPointerCapture(event.pointerId);
      pen = { id: event.pointerId, y: event.clientY, scrolling: false, scroller };
    });
    this.registerDomEvent(this.host, "pointermove", event => {
      if (pen?.id !== event.pointerId) return;
      const delta = pen.y - event.clientY;
      if (!pen.scrolling && Math.abs(delta) < 5) return;
      pen.scrolling = true;
      pen.y = event.clientY;
      pen.scroller.scrollTop += delta;
      event.stopPropagation();
    });
    const end = (event: PointerEvent) => {
      if (pen?.id === event.pointerId) pen = undefined;
    };
    this.registerDomEvent(this.host, "pointerup", end);
    this.registerDomEvent(this.host, "pointercancel", end);
    this.registerDomEvent(this.host, "lostpointercapture", end);
    this.registerDomEvent(this.host, "click", event => {
      if (this.framing || !(event instanceof PointerEvent) || event.pointerType !== "pen"
        || !this.host.closest(".cm-scroller")) return;
      event.preventDefault();
      event.stopPropagation();
    });
  }

  private displayWriter() {
    const view = this.plugin.app.workspace.getLeavesOfType("markdown").map(leaf => leaf.view)
      .find(candidate => candidate instanceof MarkdownView && candidate.contentEl.contains(this.containerEl));
    if (!(view instanceof MarkdownView) || view.getMode() !== "source" || view.file?.path !== this.context.sourcePath) return;
    const note = view.file;
    const editor = view.editor;
    const locate = (display?: BoardDisplay) => {
      const cm = (editor as Editor & { cm?: { posAtDOM(node: HTMLElement): number } }).cm;
      let offset: number | undefined;
      try { offset = cm?.posAtDOM(this.containerEl); } catch { /* The widget may have been replaced. */ }
      const section = this.context.getSectionInfo(this.containerEl);
      if (offset === undefined && section) offset = editor.posToOffset({ line: section.lineStart, ch: 0 });
      return boardEmbedEditTransaction(editor.getValue(), this.source, offset, {
        start: editor.posToOffset(editor.getCursor("from")), end: editor.posToOffset(editor.getCursor("to")),
      }, display);
    };
    if (!locate(this.reference)) throw new Error("Could not locate this board block. Move the cursor outside the block and try again.");
    return (display?: BoardDisplay) => {
      const change = this.containerEl.isConnected && view.file === note && view.getMode() === "source"
        ? locate(display) : null;
      if (!change) throw new Error("This board block changed. Reopen the controls and try again.");
      const changes = [{ text: change.text, from: editor.offsetToPos(change.start), to: editor.offsetToPos(change.end) }];
      if (change.caret === undefined) {
        editor.transaction({ changes });
      } else {
        const updated = editor.getValue().slice(0, change.start) + change.text + editor.getValue().slice(change.end);
        const lines = updated.slice(0, change.caret).split("\n");
        editor.transaction({ changes, selection: { from: { line: lines.length - 1, ch: lines.at(-1)!.length } } });
      }
      if (display && change.savedSource !== undefined) {
        this.source = change.savedSource;
        Object.assign(this.reference, display);
      }
    };
  }

  private setFraming(active: boolean): void {
    if (active) {
      if (!this.preview || !this.displayWriter()) return;
      this.preview.freeze();
    } else {
      this.preview?.reset(this.reference);
    }
    this.framing = active;
    this.containerEl.toggleClass("is-framing", active);
    this.displayButton.setAttribute("aria-pressed", String(active));
    if (active) {
      this.host.tabIndex = 0;
      this.host.setAttribute("aria-label", "Board framing");
      this.host.focus({ preventScroll: true });
    } else {
      this.host.removeAttribute("tabindex");
      this.host.removeAttribute("aria-label");
    }
  }

  private installFramingControls(header: HTMLElement): void {
    const controls = header.createDiv({ cls: "canvas-2d-framing-controls" });
    const action = (icon: string, label: string, callback: () => void) => {
      const button = controls.createEl("button", { attr: { type: "button", title: label, "aria-label": label } });
      setIcon(button, icon);
      this.registerDomEvent(button, "mousedown", event => event.stopPropagation());
      this.registerDomEvent(button, "click", event => {
        event.stopPropagation();
        if (!this.framing) return;
        try { callback(); } catch (error) { new Notice(String(error)); }
      });
    };
    const zoomAtCenter = (factor: number) => {
      const x = this.host.clientWidth / 2, y = this.host.clientHeight / 2;
      this.preview?.reframe(x, y, x, y, factor);
    };
    const exit = () => {
      this.setFraming(false);
      this.displayButton.focus({ preventScroll: true });
    };
    action("maximize-2", "Fit whole board", () => { this.preview?.reset(); this.preview?.freeze(); });
    action("x", "Cancel framing", exit);
    action("check", "Apply framing", () => {
      if (!this.preview) return;
      const write = this.displayWriter();
      if (!write) return;
      write({ camera: this.preview.camera(), region: undefined });
      exit();
    });
    this.registerDomEvent(this.containerEl, "keydown", event => {
      if (!this.framing) return;
      if (event.key === "Escape") exit();
      else if (event.key === "+" || event.key === "=") zoomAtCenter(1.25);
      else if (event.key === "-") zoomAtCenter(1 / 1.25);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    const points = new Map<number, { x: number; y: number }>();
    const local = (event: { clientX: number; clientY: number }) => {
      const rect = this.host.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * this.host.clientWidth / rect.width,
        y: (event.clientY - rect.top) * this.host.clientHeight / rect.height };
    };
    const measure = () => {
      const [a, b] = points.values();
      return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size: Math.hypot(a.x - b.x, a.y - b.y) }
        : { ...a, size: 0 };
    };
    this.registerDomEvent(this.host, "pointerdown", event => {
      if (!this.framing || event.button !== 0 || points.size >= 2) return;
      event.preventDefault();
      event.stopPropagation();
      this.host.setPointerCapture(event.pointerId);
      points.set(event.pointerId, local(event));
    });
    this.registerDomEvent(this.host, "pointermove", event => {
      if (!this.framing || !points.has(event.pointerId)) return;
      const before = measure();
      points.set(event.pointerId, local(event));
      const after = measure();
      this.preview?.reframe(before.x, before.y, after.x, after.y,
        before.size > 1 && after.size > 1 ? after.size / before.size : 1);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      this.registerDomEvent(this.host, type, event => { points.delete(event.pointerId); });
    }
    this.registerDomEvent(this.host, "wheel", event => {
      if (!this.framing) return;
      event.preventDefault();
      event.stopPropagation();
      const { x, y } = local(event);
      this.preview?.reframe(x, y, x, y, event.deltaY > 0 ? 1 / 1.1 : 1.1);
    }, { passive: false });
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
      this.registerDomEvent(this.host, type, event => { if (this.framing) event.stopPropagation(); }, { passive: true });
    }
  }

  private installResizeHandle(): void {
    const handle = this.containerEl.createDiv({ cls: "canvas-2d-embed-resize", attr: {
      role: "spinbutton", tabindex: "0", "aria-label": "Resize board preview",
      "aria-valuemin": String(BOARD_PREVIEW_MIN_HEIGHT),
    } });
    handle.createSpan({ cls: "canvas-2d-embed-grip", attr: { "aria-hidden": "true" } });
    let height = this.reference.height ?? BOARD_PREVIEW_DEFAULT_HEIGHT;
    let drag: { id: number; anchor: number; y: number; height: number; scale: number; scroller: HTMLElement | null;
      write: NonNullable<ReturnType<BoardEmbed["displayWriter"]>> } | null = null;
    let frame = 0;
    const stopScrolling = () => { window.cancelAnimationFrame(frame); frame = 0; };
    this.register(stopScrolling);
    const resize = (next: number) => {
      height = clampBoardPreviewHeight(Math.round(next));
      this.host.style.height = `${height}px`;
      handle.setAttribute("aria-valuenow", String(height));
      handle.setAttribute("aria-valuetext", `${height} px`);
    };
    resize(height);
    const persist = (previous: number, write: NonNullable<ReturnType<BoardEmbed["displayWriter"]>>) => {
      if (height === previous) return;
      try { write({ height, camera: this.preview!.camera(), region: undefined }); }
      catch (error) { resize(previous); this.preview?.reset(this.reference); new Notice(String(error)); }
    };
    this.registerDomEvent(handle, "mousedown", event => event.stopPropagation());
    this.registerDomEvent(handle, "pointerdown", event => {
      if (drag || this.framing || !this.preview || event.button !== 0) return;
      try {
        const write = this.displayWriter();
        if (!write) return;
        event.preventDefault();
        event.stopPropagation();
        const scale = this.host.getBoundingClientRect().height / (this.host.offsetHeight || 1) || 1;
        handle.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, anchor: event.clientY - this.host.getBoundingClientRect().top,
          y: event.clientY, height, scale, scroller: handle.closest(".cm-scroller"), write };
        handle.addClass("is-dragging");
      } catch (error) { new Notice(String(error)); }
    });
    const trackPointer = () => {
      if (!drag) return;
      const delta = drag.y - this.host.getBoundingClientRect().top - drag.anchor;
      const next = clampBoardPreviewHeight(Math.round(drag.height + delta / drag.scale));
      if (next === height) return;
      this.preview?.freeze();
      resize(next);
    };
    const scrollNearEdge = () => {
      frame = 0;
      if (!drag?.scroller) return;
      const scroller = drag.scroller;
      const rect = scroller.getBoundingClientRect();
      const bottom = Math.min(rect.bottom, window.visualViewport?.height ?? window.innerHeight);
      const speed = Math.round(18 * Math.min(1, Math.max(0, (drag.y - bottom + 56) / 56)));
      if (speed === 0) return;
      const before = scroller.scrollTop;
      scroller.scrollTop += speed;
      if (scroller.scrollTop === before) {
        this.preview?.freeze();
        resize(height + speed / drag.scale);
        scroller.scrollTop += speed;
        if (scroller.scrollTop === before) return;
      }
      trackPointer();
      frame = window.requestAnimationFrame(scrollNearEdge);
    };
    this.registerDomEvent(handle, "pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      event.stopPropagation();
      drag.y = event.clientY;
      trackPointer();
      if (!frame) frame = window.requestAnimationFrame(scrollNearEdge);
    });
    this.registerDomEvent(handle, "pointerup", event => {
      if (drag?.id !== event.pointerId) return;
      event.stopPropagation();
      stopScrolling();
      drag.y = event.clientY;
      trackPointer();
      const { height: previous, scroller, write } = drag;
      const scrollTop = scroller?.scrollTop;
      drag = null;
      handle.removeClass("is-dragging");
      if (height === previous) {
        this.preview?.reset(this.reference);
        return;
      }
      persist(previous, write);
      if (scroller && scrollTop !== undefined) {
        // CodeMirror replaces the widget after the edit. Keep the grip near the release point.
        window.requestAnimationFrame(() => { scroller.scrollTop = scrollTop; });
      }
    });
    const cancel = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return;
      stopScrolling();
      resize(drag.height);
      this.preview?.reset(this.reference);
      drag = null;
      handle.removeClass("is-dragging");
    };
    this.registerDomEvent(handle, "pointercancel", cancel);
    this.registerDomEvent(handle, "lostpointercapture", cancel);
    this.registerDomEvent(handle, "keydown", event => {
      const next = { ArrowUp: height + 20, ArrowDown: height - 20,
        Home: BOARD_PREVIEW_MIN_HEIGHT }[event.key];
      if (next === undefined || drag || this.framing || !this.preview) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        const write = this.displayWriter();
        if (!write) return;
        const previous = height;
        if (clampBoardPreviewHeight(next) === previous) return;
        this.preview.freeze();
        resize(next);
        persist(previous, write);
      } catch (error) { new Notice(String(error)); }
    });
  }

  private open(): void {
    if (this.framing) this.setFraming(false);
    const file = this.file;
    if (!file) return;
    const workspace = this.plugin.app.workspace;
    const origin = workspace.getLeavesOfType("markdown")
      .find(leaf => leaf.view instanceof MarkdownView && leaf.view.contentEl.contains(this.containerEl));
    const note = origin?.view instanceof MarkdownView ? origin.view.file : null;
    const state = origin?.getViewState();
    const ephemeral = origin?.getEphemeralState();
    const scroller = this.containerEl.closest<HTMLElement>(".markdown-preview-view, .cm-scroller");
    const scrollTop = scroller?.scrollTop;
    const scrollSelector = scroller?.classList.contains("cm-scroller") ? ".cm-scroller" : ".markdown-preview-view";
    const back = origin && note && state ? async () => {
      const stillOpen = workspace.getLeavesOfType("markdown")
        .find(leaf => leaf === origin && leaf.view instanceof MarkdownView && leaf.view.file === note);
      if (!this.plugin.app.vault.getFileByPath(note.path)) throw new Error("The original article is unavailable.");
      const leaf = stillOpen ?? workspace.getLeaf("tab");
      if (!stillOpen) await leaf.setViewState({ ...state, state: { ...state.state, file: note.path } });
      await workspace.revealLeaf(leaf);
      workspace.setActiveLeaf(leaf, { focus: false });
      if (!stillOpen && ephemeral) leaf.setEphemeralState(ephemeral);
      if (scrollTop !== undefined && leaf.view instanceof MarkdownView) {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const target = leaf.view.contentEl.querySelector<HTMLElement>(scrollSelector);
        if (target) target.scrollTop = scrollTop;
      }
    } : undefined;
    void this.plugin.openBoard(file, back).catch(error => new Notice(String(error)));
  }

  private refreshFile(): void {
    const next = this.plugin.app.vault.getFileByPath(this.reference.path);
    const file = next?.extension === BOARD_EXTENSION ? next : null;
    if (this.file !== file) {
      this.setFraming(false);
      this.unmount();
      this.file = file;
    }
    this.openButton.disabled = !file;
    this.displayButton.disabled = !file;
    this.label.setText(file?.basename ?? `Board unavailable: ${this.reference.path}`);
    this.updatePreview();
  }

  private updatePreview(): void {
    const file = this.file;
    if (!file || (!this.visible && !this.framing)) {
      this.unmount();
      return;
    }
    const generation = ++this.generation;
    void this.plugin.app.vault.read(file).then(raw => {
      if (generation !== this.generation) return;
      if (this.preview) this.preview.update(raw);
      else this.preview = new BoardPreview(this.host, raw, this.plugin.settings, this.reference);
      this.label.setText(file.basename);
    }).catch(error => {
      if (generation !== this.generation) return;
      this.unmount();
      this.label.setText(String(error));
    });
  }

  private unmount(): void {
    this.generation++;
    this.preview?.destroy();
    this.preview = null;
  }

  override onunload(): void {
    this.active.delete(this);
    this.unmount();
  }
}

export function installBoardEmbeds(plugin: Canvas2DPlugin): void {
  const active = new Set<BoardEmbed>();
  plugin.register(() => { for (const embed of active) embed.unload(); });
  plugin.registerMarkdownCodeBlockProcessor("canvas-2d", (source, el, ctx) => {
    try {
      ctx.addChild(new BoardEmbed(el, plugin, parseBoardEmbed(source), source, ctx, active));
    } catch (error) {
      el.setText(`Canvas 2D: ${String(error)}`);
    }
  });

  const insert = (editor: Editor, note: TFile | null, board: TFile) => {
    if (!note || plugin.app.workspace.activeEditor?.file !== note || plugin.app.workspace.activeEditor.editor !== editor) {
      new Notice(`Return to the note to insert ${board.path}.`);
      return;
    }
    editor.replaceSelection(boardEmbedMarkdown(board.path));
  };
  plugin.addCommand({
    id: "insert-board-embed", name: "Insert existing Canvas 2D board",
    icon: "layout-grid",
    editorCallback: (editor, view) => {
      const note = view.file;
      new class extends FuzzySuggestModal<TFile> {
        getItems() { return plugin.app.vault.getFiles().filter(file => file.extension === BOARD_EXTENSION); }
        getItemText(file: TFile) { return file.path; }
        onChooseItem(file: TFile) { insert(editor, note, file); }
      }(plugin.app).open();
    },
  });
  plugin.addCommand({
    id: "insert-new-board-embed", name: "Create and insert Canvas 2D board",
    icon: "square-plus",
    editorCallback: (editor, view) => {
      const note = view.file;
      if (!note) return;
      void plugin.createBoardCopy(note.parent?.path, `${note.basename} board`, BOARD_EXTENSION,
        PrimaryBoard.create(crypto.randomUUID()).serialize())
        .then(file => insert(editor, note, file)).catch(error => new Notice(String(error)));
    },
  });

  let renames = Promise.resolve();
  plugin.registerEvent(plugin.app.vault.on("rename", (file, oldPath) => {
    const folder = file instanceof TFolder;
    if (!folder && (!(file instanceof TFile) || file.extension !== BOARD_EXTENSION)) return;
    const newPath = file.path;
    renames = renames.then(async () => {
      for (const note of plugin.app.vault.getMarkdownFiles()) {
        const open = plugin.app.workspace.getLeavesOfType("markdown")
          .map(leaf => leaf.view).find(view => view instanceof MarkdownView && view.file === note && view.getMode() === "source");
        if (open instanceof MarkdownView) {
          const editor = open.editor;
          const changes = boardEmbedPathEdits(editor.getValue(), oldPath, newPath, folder);
          if (changes.length) editor.transaction({ changes: changes.map(({ start, end, text }) => ({
            from: editor.offsetToPos(start), to: editor.offsetToPos(end), text,
          })) });
          continue;
        }
        const raw = await plugin.app.vault.cachedRead(note);
        if (!boardEmbedPathEdits(raw, oldPath, newPath, folder).length) continue;
        await plugin.app.vault.process(note, current => updateBoardEmbedPaths(current, oldPath, newPath, folder));
      }
    }).catch(error => { new Notice(`Could not update Canvas 2D references: ${String(error)}`); });
  }));
}
