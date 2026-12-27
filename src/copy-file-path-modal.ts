import { App, FuzzySuggestModal, Notice, TFile, TFolder, type TAbstractFile } from "obsidian";
import { pathIsWithin } from "./data";

/** Exclude Objective Manager companion notes from this copy-only picker.
 * Keep real Markdown documents and all other file types available. */
const isCopyableDocument = (name:string):boolean =>
  name !== "_folder-home-summary.json" && !/\s[-–—]\s*(?:objective|updates)\.md$/i.test(name);

/** Offer only actual files belonging to the folder captured when the button
 * was clicked. Display the full vault-relative name to disambiguate duplicates. */
export class CopyFilePathModal extends FuzzySuggestModal<TFile> {
  private readonly folderPath: string;
  private readonly originalPaths = new Map<TFile, string>();
  constructor(app: App, private folder: TFolder, private live: (entry:TAbstractFile)=>boolean,
    private copy: (file:TFile)=>Promise<void>) {
    super(app);
    this.folderPath = folder.path;
    for (const file of app.vault.getFiles()) {
      if (this.inFolder(file)) this.originalPaths.set(file,file.path);
    }
    this.setPlaceholder("Choose a file to copy its full system path");
    this.setInstructions([{command:"↑↓",purpose:"Choose file"},{command:"↵",purpose:"Copy File System Path"},{command:"esc",purpose:"Cancel"}]);
  }
  private inFolder(file: TFile): boolean {
    return this.live(this.folder) && this.folder.path === this.folderPath &&
      this.live(file) && (this.folder.isRoot() || pathIsWithin(file.path,this.folderPath)) &&
      isCopyableDocument(file.name);
  }
  getItems(): TFile[] {
    return [...this.originalPaths.keys()].filter(file=>file.path===this.originalPaths.get(file)&&this.inFolder(file))
      .sort((a,b)=>a.path.localeCompare(b.path,undefined,{numeric:true}));
  }
  getItemText(file:TFile):string { return file.path; }
  onChooseItem(file:TFile):void {
    if (!(file instanceof TFile) || file.path !== this.originalPaths.get(file) || !this.inFolder(file)) {
      new Notice("That file or folder changed. Open Copy File System Path again.");
      return;
    }
    void this.copy(file);
  }
}
