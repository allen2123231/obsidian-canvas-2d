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
