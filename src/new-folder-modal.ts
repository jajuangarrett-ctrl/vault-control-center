import { Modal, type App, type TFolder } from "obsidian";
import { createControlButton } from "./dom";

export class NewFolderModal extends Modal {
  private busy = false;

  constructor(
    app: App,
    private readonly folderPath: string,
    private readonly createFolder: (name: string) => Promise<TFolder>,
    private readonly onCreated: (folder: TFolder) => void,
  ) { super(app); }

  onOpen(): void {
    this.titleEl.setText("New folder");
    const form = this.contentEl.createEl("form", { cls: "fjg-vcc-new-note-form" });
    form.createEl("p", { text: `Create in: ${this.folderPath || "Vault root"}`, cls: "fjg-vcc-new-note-location" });
    const label = form.createEl("label", { text: "Folder name" });
    const input = label.createEl("input", { attr: { type: "text", placeholder: "New folder", required: "required" } });
    const error = form.createEl("div", { attr: { role: "alert" } });
    const actions = form.createDiv({ cls: "modal-button-container" });
    const cancel = createControlButton(actions, { text: "Cancel", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const create = createControlButton(actions, { text: "Create folder", cls: "mod-cta", attr: { type: "submit" } });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (this.busy) return;
      this.busy = true;
      create.disabled = cancel.disabled = true;
      error.setText("");
      let folder: TFolder;
      try {
        folder = await this.createFolder(input.value);
      } catch (e) {
        error.setText(e instanceof Error ? e.message : "Could not create the folder.");
        this.busy = false;
        create.disabled = cancel.disabled = false;
        input.focus();
        return;
      }
      this.close();
      this.onCreated(folder);
    });
    input.focus();
  }

  onClose(): void { this.contentEl.empty(); }
}
