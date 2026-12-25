import { bindFolderPathCopy } from "./folder-path-copy";
import type { DashboardFileItem } from "./data";
import { createButton, createControlButton, createIcon } from "./dom";
import type { VaultFolderListing } from "./vault-browser";

export interface FolderFocusSession {
  path: string;
  returnPath: string;
  returnScroll: [number, number];
  openSections: Set<string>;
}

interface LiveFolderOverviewOptions {
  path: string;
  openSections: Set<string>;
  listFolder: (path: string) => VaultFolderListing | null;
  renderFiles: (parent: HTMLElement, files: DashboardFileItem[]) => void;
  newNote: (path: string) => void;
  newFolder: (path: string) => void;
  folderAction?: (parent: HTMLElement, path: string) => void;
  openSavedHomepage?: (path: string) => Promise<boolean>;
  copyFullFolderPath: (path: string) => void;
  focusSession?: FolderFocusSession;
  onFocusChange: (session?: FolderFocusSession) => void;
  readScroll: () => [number, number];
  restoreScroll: (scroll: [number, number]) => void;
}

/** Closed folders are rendered as one header; only expanded branches mount files. */
export function renderLiveFolderOverview(parent: HTMLElement, options: LiveFolderOverviewOptions): void {
  const root = options.listFolder(options.path);
  if (!root) return;
  const tree = parent.createDiv({ cls: "fjg-vcc-live-tree" });
  let focus = options.focusSession;
  const focusFolder = (path: string) => {
    if (!options.listFolder(path)) return;
    focus = { ...focus, path, returnPath: focus?.returnPath ?? path,
      returnScroll: focus?.returnScroll ?? options.readScroll(),
      openSections: focus?.openSections ?? new Set() };
    render();
    tree.querySelector<HTMLElement>(".fjg-vcc-exit-folder-focus")?.focus({ preventScroll: true });
    options.restoreScroll([0, 0]);
  };
  const exitFocus = () => {
    const previous = focus;
    focus = undefined;
    render();
    if (!previous) return;
    const restored = Array.from(tree.querySelectorAll<HTMLElement>(".fjg-vcc-live-subfolder"))
      .find(el => el.dataset.folderPath === previous.returnPath);
    (restored?.querySelector<HTMLElement>(".fjg-vcc-live-folder-toggle") ??
      tree.querySelector<HTMLElement>(".fjg-vcc-live-folder-toggle"))?.focus({ preventScroll: true });
    options.restoreScroll(previous.returnScroll);
  };
  const contents = (body: HTMLElement, folder: VaultFolderListing, topLevelFiles: boolean) => {
    const tools = body.createDiv({ cls: "fjg-vcc-live-folder-tools" });
    createButton(tools, { label: "New note", icon: "file-plus", onClick: () => options.newNote(folder.path) });
    createButton(tools, { label: "New folder", icon: "folder-plus", title: "Create a subfolder in this folder", onClick: () => options.newFolder(folder.path) });
    if (!topLevelFiles) options.folderAction?.(tools, folder.path);
    if (folder.files.length) options.renderFiles(body, folder.files);
    if (!topLevelFiles) {
      for (const child of folder.folders) section(body, child.path, child.name);
    }
    if (!folder.files.length && (topLevelFiles || !folder.folders.length)) {
      body.createEl("p", { cls: "fjg-vcc-live-empty", text: "No files here yet." });
    }
  };
  const section = (parent: HTMLElement, path: string, label: string, topLevelFiles = false): void => {
    const item = parent.createDiv({
      cls: topLevelFiles ? "fjg-vcc-live-section" : "fjg-vcc-live-section fjg-vcc-live-subfolder",
      attr: { "data-folder-path": path },
    });
    const controls = item.createDiv({ cls: "fjg-vcc-live-folder-controls" });
    const key = topLevelFiles ? "" : path;
    const openSections = focus?.openSections ?? options.openSections;
    const header = createButton(controls, {
      label,
      icon: topLevelFiles ? "files" : "folder",
      className: "fjg-vcc-live-folder-toggle",
      title: topLevelFiles ? undefined : "Expand or collapse · Shift-click to focus",
      onClick: async event => {
        if (!topLevelFiles && event.shiftKey) {
          focusFolder(path);
          return;
        }
        if (!topLevelFiles && options.openSavedHomepage && await options.openSavedHomepage(path)) return;
        if (openSections.has(key)) openSections.delete(key);
        else openSections.add(key);
        sync();
      },
    });
    bindFolderPathCopy(header, path, options.copyFullFolderPath);
    const expandedIcon = createIcon(header, "chevron-right", "fjg-vcc-live-chevron");
    if (!topLevelFiles) {
      const focusButton = createControlButton(controls, {
        cls: "fjg-vcc-folder-focus-button",
        attr: { type: "button", "aria-label": "Focus on " + label, title: "Focus on " + label },
      });
      createIcon(focusButton, "focus");
      focusButton.addEventListener("click", () => focusFolder(path));
    }
    const body = item.createDiv({ cls: "fjg-vcc-live-folder-content" });
    const sync = () => {
      const open = openSections.has(key);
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
      contents(body, folder, topLevelFiles);
    };
    sync();
  };
  const render = (): void => {
    const focused = focus && options.listFolder(focus.path);
    if (!focused) focus = undefined;
    options.onFocusChange(focus);
    tree.empty();
    if (focused) {
      const bar = tree.createDiv({ cls: "fjg-vcc-folder-focus-bar" });
      createButton(bar, {
        label: "Exit Focus", icon: "arrow-left", className: "fjg-vcc-exit-folder-focus", onClick: exitFocus,
      });
      const item = tree.createDiv({
        cls: "fjg-vcc-live-section fjg-vcc-live-subfolder",
        attr: { "data-folder-path": focused.path },
      });
      const heading = item.createEl("h3", { cls: "fjg-vcc-focused-folder-title" });
      createIcon(heading, "folder");
      heading.createSpan({ text: focused.breadcrumbs.at(-1)?.name ?? focused.path });
      contents(item.createDiv({ cls: "fjg-vcc-live-folder-content" }), focused, false);
    } else {
      section(tree, root.path, "Files at the top level", true);
      for (const folder of root.folders) section(tree, folder.path, folder.name);
    }
  };
  render();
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
