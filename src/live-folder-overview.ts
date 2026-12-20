import type { DashboardFileItem } from "./data";
import { createButton, createIcon } from "./dom";
import type { VaultFolderListing } from "./vault-browser";

interface LiveFolderOverviewOptions {
  path: string;
  openSections: Set<string>;
  listFolder: (path: string) => VaultFolderListing | null;
  renderFiles: (parent: HTMLElement, files: DashboardFileItem[]) => void;
  newNote: (path: string) => void;
}

/** Closed folders are rendered as one header; only expanded branches mount files. */
export function renderLiveFolderOverview(parent: HTMLElement, options: LiveFolderOverviewOptions): void {
  const root = options.listFolder(options.path);
  if (!root) return;
  const tree = parent.createDiv({ cls: "fjg-vcc-live-tree" });
  const section = (parent: HTMLElement, path: string, label: string, topLevelFiles = false): void => {
    const item = parent.createDiv({ cls: "fjg-vcc-live-section", attr: { "data-folder-path": path } });
    const key = topLevelFiles ? "" : path;
    const header = createButton(item, {
      label,
      icon: topLevelFiles ? "files" : "folder",
      className: "fjg-vcc-live-folder-toggle",
      onClick: () => {
        if (options.openSections.has(key)) options.openSections.delete(key);
        else options.openSections.add(key);
        sync();
      },
    });
    const expandedIcon = createIcon(header, "chevron-right", "fjg-vcc-live-chevron");
    const body = item.createDiv({ cls: "fjg-vcc-live-folder-content" });
    const sync = () => {
      const open = options.openSections.has(key);
      header.setAttribute("aria-expanded", String(open));
      expandedIcon.toggleClass("is-open", open);
      body.hidden = !open;
      body.empty();
      if (!open) return;
      const folder = options.listFolder(path);
      if (!folder) {
        body.createEl("p", { text: "This folder was moved or removed." });
        return;
      }
      const tools = body.createDiv({ cls: "fjg-vcc-live-folder-tools" });
      createButton(tools, { label: "New note", icon: "file-plus", onClick: () => options.newNote(path) });
      if (folder.files.length) options.renderFiles(body, folder.files);
      if (!topLevelFiles) {
        for (const child of folder.folders) section(body, child.path, child.name);
      }
      if (!folder.files.length && (topLevelFiles || !folder.folders.length)) {
        body.createEl("p", { cls: "fjg-vcc-live-empty", text: "No files here yet." });
      }
    };
    sync();
  };
  section(tree, root.path, "Files at the top level", true);
  for (const folder of root.folders) section(tree, folder.path, folder.name);
}
