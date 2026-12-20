import { Modal, type App, type TFile } from "obsidian";
import { createControlButton } from "./dom";

export class NewNoteModal extends Modal {
  private busy = false;

  constructor(
    app: App,
    private readonly folderPath: string,
    private readonly createNote: (name: string) => Promise<TFile>,
    private readonly onCreated: (file: TFile) => void,
  ) { super(app); }

  onOpen(): void {
    this.titleEl.setText("New Markdown note");
    const form = this.contentEl.createEl("form", { cls: "fjg-vcc-new-note-form" });
    form.createEl("p", { text: `Save in: ${this.folderPath || "Vault root"}`, cls: "fjg-vcc-new-note-location" });
    const label = form.createEl("label", { text: "Note name" });
    const input = label.createEl("input", { attr: { type: "text", placeholder: "Untitled note", required: "required" } });
    const error = form.createEl("div", { attr: { role: "alert" } });
    const actions = form.createDiv({ cls: "modal-button-container" });
    const cancel = createControlButton(actions, { text: "Cancel", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const create = createControlButton(actions, { text: "Create note", cls: "mod-cta", attr: { type: "submit" } });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (this.busy) return;
      this.busy = true;
      create.disabled = cancel.disabled = true;
      error.setText("");
      let file: TFile;
      try {
        file = await this.createNote(input.value);
      } catch (e) {
        error.setText(e instanceof Error ? e.message : "Could not create the note.");
        this.busy = false;
        create.disabled = cancel.disabled = false;
        input.focus();
        return;
      }
      this.close();
      this.onCreated(file);
    });
    input.focus();
  }

  onClose(): void { this.contentEl.empty(); }
}
