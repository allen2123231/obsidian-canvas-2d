import { vi } from "vitest";

export class TextFileView {
  requestSave = vi.fn();
  async onUnloadFile(): Promise<void> {}
}
export class SuggestModal {}
export class Menu {}
export class Notice {}
export class Modal {}
export const setIcon = vi.fn();

export class Component { load() {} unload() {} }
