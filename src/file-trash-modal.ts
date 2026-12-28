import { Modal, Notice, TFile, type App } from "obsidian";
import { createControlButton } from "./dom";

/** Explicitly trash one exact file. Never delete permanently, or silently
 * retarget to the file now occupying its former path. */
export class FileTrashModal extends Modal {
  private readonly path: string;
  private readonly ctime: number;
  private busy = false;
  private closed = false;
  constructor(
    app: App,
    private readonly file: TFile,
    private readonly stillSelected: () => boolean,
    private readonly beforeTrash: () => Promise<void> = async () => {},
    private readonly onTrashed: (path: string) => void | Promise<void> = () => {},
  ) {
    super(app);
    this.path = file.path;
    this.ctime = file.stat.ctime;
  }

  private assertLive(): void {
    if (this.closed || !this.stillSelected() || !(this.file instanceof TFile) ||
      this.file.path !== this.path || this.file.stat.ctime !== this.ctime ||
      this.app.vault.getAbstractFileByPath(this.path) !== this.file) {
      throw new Error("The selected file changed or moved. Cancel and select it again.");
    }
  }

  onOpen(): void {
    this.titleEl.setText("Delete file?");
    this.contentEl.createEl("p", { text: "Move only this file to the vault's .trash folder. You can recover it from there." });
    this.contentEl.createEl("p", { text: this.path, cls: "fjg-vcc-trash-path" }).style.overflowWrap = "anywhere";
    const error = this.contentEl.createDiv({ attr: { role: "alert" } });
    const actions = this.contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = createControlButton(actions, { text: "Cancel", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = createControlButton(actions, { text: "Move to trash", cls: "mod-warning", attr: { type: "button" } });
    confirm.addEventListener("click", async () => {
      if (this.busy || this.closed) return;
      this.busy = true;
      confirm.disabled = cancel.disabled = true;
      error.setText("");
      try {
        this.assertLive();
        await this.beforeTrash();
        this.assertLive();
        // false = Obsidian's recoverable local vault trash, even when
        // the user's global deletion preference is permanent deletion.
        await this.app.vault.trash(this.file, false);
      } catch (e) {
        if (!this.closed) {
          error.setText(e instanceof Error ? e.message : "Could not move the file to trash.");
          this.busy = false;
          confirm.disabled = cancel.disabled = false;
          cancel.focus();
        }
        return;
      }
      this.close();
      new Notice("File moved to vault trash.");
      try { await this.onTrashed(this.path); }
      catch { new Notice("File was moved to trash. Refresh to update the view."); }
    });
    // Do not default focus to the destructive button.
    cancel.focus();
  }

  onClose(): void { this.closed = true; this.contentEl.empty(); }
}
