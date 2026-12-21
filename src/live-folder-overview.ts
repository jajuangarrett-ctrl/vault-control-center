import type { DashboardFileItem } from "./data";
import { createButton, createIcon } from "./dom";
import type { VaultFolderListing } from "./vault-browser";

interface LiveFolderOverviewOptions {
  path: string;
  openSections: Set<string>;
  listFolder: (path: string) => VaultFolderListing | null;
  renderFiles: (parent: HTMLElement, files: DashboardFileItem[]) => void;
  newNote: (path: string) => void;
  folderAction?: (parent: HTMLElement, path: string) => void;
}

/** Closed folders are rendered as one header; only expanded branches mount files. */
export function renderLiveFolderOverview(parent: HTMLElement, options: LiveFolderOverviewOptions): void {
  const root = options.listFolder(options.path);
  if (!root) return;
  const tree = parent.createDiv({ cls: "fjg-vcc-live-tree" });
  const section = (parent: HTMLElement, path: string, label: string, topLevelFiles = false): void => {
    const item = parent.createDiv({
      cls: topLevelFiles ? "fjg-vcc-live-section" : "fjg-vcc-live-section fjg-vcc-live-subfolder",
      attr: { "data-folder-path": path },
    });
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
      if (!topLevelFiles) options.folderAction?.(tools, path);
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

/** Portable Obsidian Markdown using the same visible inventory as the live tree. */
export function buildFolderMarkdownIndex(
  title: string,
  rootPath: string,
  listFolder: LiveFolderOverviewOptions["listFolder"],
): string {
  const escape = (s: string) => s.replace(/[\\[`*\]_<>&]/g, "\\$&").replace(/[\r\n]+/g, " ");
  const lines = ["# " + escape(title) + " · Folder Index", ""];
  const visit = (path: string, depth: number, name?: string): void => {
    const folder = listFolder(path);
    if (!folder) return;
    const indent = "  ".repeat(depth);
    if (name) lines.push(indent + "- **" + escape(name) + "**");
    const fileIndent = name ? indent + "  " : indent;
    for (const f of folder.files) {
      const dest = f.path.split("/").map(segment => encodeURIComponent(segment).replace(/[()]/g, ch => ch === "(" ? "%28" : "%29")).join("/");
      lines.push(fileIndent + "- [" + escape(f.name) + "](" + dest + ")");
    }
    for (const child of folder.folders) visit(child.path, name ? depth + 1 : depth, child.name);
  };
  visit(rootPath, 0);
  return lines.join("\n") + "\n";
}
