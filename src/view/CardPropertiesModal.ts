import { App, Modal, Notice, Setting } from "obsidian";

/** Native Obsidian dialog; edits are applied only on Save, never during composition. */
export class CardPropertiesModal extends Modal {
  constructor(app: App, private label: string, private value: string, private apply: (value: string) => void,
    private allowEmpty = false) { super(app); }

  override onOpen(): void {
    this.titleEl.setText(this.label);
    let value = this.value;
    new Setting(this.contentEl).setName(this.label).addText(text => {
      text.setValue(value).onChange(next => { value = next; });
      text.inputEl.setAttribute("aria-label", this.label);
      text.inputEl.focus();
    });
    new Setting(this.contentEl)
      .addButton(button => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton(button => button.setButtonText("Save").setCta().onClick(() => {
        if (!this.allowEmpty && !value.trim()) { new Notice("Enter a value before saving."); return; }
        this.apply(value);
        this.close();
      }));
  }

  override onClose(): void { this.contentEl.empty(); }
}

/**
 * Native Obsidian Modal for multiline Markdown text card editing on tablet/mobile.
 * Mounts inside document.body > .modal-container so Android soft keyboard & visualViewport
 * resizing never distort, scroll, or clip the underlying 2D Canvas surface.
 */
export class TextCardEditorModal extends Modal {
  private committed = false;

  constructor(
    app: App,
    private initialValue: string,
    private onSave: (value: string) => void,
    private onCancel?: () => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("canvas-2d-text-modal");
    this.titleEl.setText("編輯卡片內容");
    let value = this.initialValue;

    const textarea = this.contentEl.createEl("textarea", {
      cls: "canvas-2d-modal-textarea",
      attr: { "aria-label": "Edit card text", spellcheck: "false", placeholder: "輸入 Markdown 內容..." },
    });
    textarea.value = value;
    textarea.addEventListener("input", () => { value = textarea.value; });
    textarea.addEventListener("keydown", ev => {
      if (ev.isComposing) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
        ev.preventDefault();
        this.committed = true;
        this.onSave(value);
        this.close();
      }
    });

    const footer = this.contentEl.createDiv({ cls: "canvas-2d-modal-actions" });
    const cancelBtn = footer.createEl("button", {
      cls: "canvas-2d-editor-cancel-btn",
      text: "取消",
      attr: { type: "button" },
    });
    cancelBtn.addEventListener("click", () => this.close());

    const saveBtn = footer.createEl("button", {
      cls: "canvas-2d-editor-done-btn",
      text: "完成 ✓",
      attr: { type: "button" },
    });
    saveBtn.addEventListener("click", () => {
      this.committed = true;
      this.onSave(value);
      this.close();
    });

    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 50);
  }

  override onClose(): void {
    this.contentEl.empty();
    if (!this.committed) this.onCancel?.();
  }
}
