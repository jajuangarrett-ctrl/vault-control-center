import { FileView, ItemView, Modal, Notice, Platform, Plugin, TFile, TFolder, setIcon, type TAbstractFile, type WorkspaceLeaf } from "obsidian";
import { DASHBOARD_VIEW_TYPE } from "./types";
import { COMPANION_AVAILABILITY_EVENT, COMPANION_CONTEXT_EVENT, COMPANION_VIEW, type CompanionSelection, type CompanionShortcut, type CompanionFolderAction, type VaultCompanionBridge } from "./companion-contract";
import { exactNoteLink, FolderHistory } from "./companion-navigation";
import { isExcludedPath, isSensitivePath } from "./data";
import { isSystemAbsolutePath } from "./folder-path-copy";
import { FileTrashModal } from "./file-trash-modal";

const HOME_LABEL = "Vault Control Center Home";
const OBJECTIVES = "fjg-task-manager:open-dashboard";
const AGENDA = "agenda-capture:open-agenda-center";
type OmniSearchAPI = { search(query: string): Promise<{ path: string }[]> };
type NavigatorAPI = { openFolderNavigatorAtPath?(path: string, preview: (path: string) => Promise<void>): boolean };
const CAPTURE = "fjg-task-manager:quick-capture";
type Host = {
  plugins?: { getPlugin(id: string): { companionBridge?: VaultCompanionBridge; api?: OmniSearchAPI } & NavigatorAPI | null };
  commands?: { commands?: Record<string, unknown>; executeCommandById(id: string): boolean };
};
type Source = { leaf: WorkspaceLeaf; bridge: VaultCompanionBridge };
type SidebarLayout = { shortcuts: boolean; filesCollapsed: boolean; actionGroups: Set<"folder" | "note"> };
let nextFolderHeadingId = 0;

export default class CompanionPlugin extends Plugin {
  private sourceLeaf: WorkspaceLeaf | null = null;
  private readingLeaf: WorkspaceLeaf | null = null;
  private panels = new Set<ActionPanel>();
  private pending = false;
  private quickModal: CompanionModal | null = null;
  private opening = false;
  private enabled = false;
  private readonly sidebarLayout: SidebarLayout = { shortcuts:false, filesCollapsed:false, actionGroups:new Set() };

  get quickActionsAvailable(): boolean { return this.enabled; }

  private notifyAvailability(): void {
    this.app.workspace.trigger(COMPANION_AVAILABILITY_EVENT);
  }

  private get host(): Host { return this.app as unknown as Host; }
  get canCapture(): boolean { return Boolean(this.host.commands?.commands?.[CAPTURE]); }

  get canAgenda(): boolean { return Boolean(this.host.commands?.commands?.[AGENDA]); }
  private get omni(): OmniSearchAPI | undefined { return this.host.plugins?.getPlugin("omnisearch")?.api; }
  private get navigator(): NavigatorAPI | null | undefined { return this.host.plugins?.getPlugin("fjg-note-navigator-toolbar"); }
  get canSearch(): boolean { return typeof this.omni?.search === "function"; }
  get canNavigate(): boolean { return typeof this.navigator?.openFolderNavigatorAtPath === "function"; }

  launchAgenda(): void {
    if (!this.host.commands?.executeCommandById(AGENDA)) new Notice("Enable Agenda Capture to open Agenda Center.");
  }

  async previewResult(source: Source, path: string, fromNavigator = false): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!this.enabled || this.bridge !== source.bridge || !(file instanceof TFile) || !this.liveEntry(file)) return false;
    if (!fromNavigator) return source.bridge.preview(source.leaf, file);
    if (source.bridge.previewFromNavigator) return source.bridge.previewFromNavigator(source.leaf, file);
    // Compatible fallback for a companion that updates before its dashboard.
    const folder = source.bridge.parent(source.leaf, file);
    return Boolean(folder && await source.bridge.preview(source.leaf, file) && await source.bridge.reveal(source.leaf, folder));
  }

  async copyPath(text: string, doc: Document): Promise<void> {
    try {
      await doc.defaultView!.navigator.clipboard.writeText(text);
      new Notice("Copied vault-relative path.");
    } catch {
      new Notice("Clipboard unavailable. No text was copied.");
    }
  }

  /** Open the real OS folder, or select the real file in the OS file manager.
   *  Never route through the Obsidian explorer or use an unrelated editor. */
  get canRevealInFinder(): boolean {
    return Platform.isDesktopApp && !Platform.isMobile;
  }

  get finderLabel(): string { return Platform.isMacOS ? "Reveal in Finder" : "Reveal in File Manager"; }

  async revealInFinder(item: TAbstractFile, doc: Document): Promise<void> {
    if (!this.canRevealInFinder) return;
    const vault = this.app.vault;
    const live = item instanceof TFolder && item.isRoot() ? vault.getRoot() : vault.getAbstractFileByPath(item.path);
    if (live !== item) { new Notice("That item is no longer available."); return; }
    const adapter = vault.adapter;
    if (!("getFullPath" in adapter) || typeof adapter.getFullPath !== "function") {
      new Notice("The local file path is not available."); return;
    }
    type Shell = { openPath(path: string): Promise<string>; showItemInFolder(path: string): void };
    type WithRequire = Window & { require?: (name: string) => { shell?: Shell } };
    try {
      const requireFn = (doc.defaultView as WithRequire | null)?.require ?? (window as WithRequire).require;
      const shell = requireFn?.("electron")?.shell;
      if (!shell) { new Notice("System file manager is not available."); return; }
      const path = item instanceof TFolder && item.isRoot() ? "" : item.path;
      const fullPath = String(adapter.getFullPath(path));
      if (item instanceof TFolder) {
        const error = await shell.openPath(fullPath);
        if (error) { new Notice("Couldn't open the folder in the system file manager."); return; }
      } else if (item instanceof TFile) {
        // Verify the item still exists on disk before Finder is asked to select it.
        if (!await adapter.exists(item.path)) { new Notice("That file is no longer available on disk."); return; }
        shell.showItemInFolder(fullPath);
      }
    } catch { new Notice("Couldn't reveal the selected item in the system file manager."); }
  }

  chooseSource(origin?: WorkspaceLeaf): Source | null {
    const bridge = this.bridge;
    const leaf = origin ?? this.app.workspace.activeLeaf;
    return bridge && leaf && this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE).includes(leaf)
      ? { bridge, leaf } : null;
  }

  openQuickActions(origin?: WorkspaceLeaf, trigger?: HTMLElement): void {
    if (!this.enabled || this.quickModal) return;
    this.quickModal = new CompanionModal(this, this.chooseSource(origin), trigger, () => { this.quickModal = null; });
    this.quickModal.open();
  }

  launchNavigator(source: Source, folder: TFolder): void {
    const navigator = this.navigator;
    if (!navigator?.openFolderNavigatorAtPath) { new Notice("Enable or update FJG Note Navigator Toolbar."); return; }
    if (source.bridge.list(source.leaf, folder) === null ||
        !navigator.openFolderNavigatorAtPath(folder.path, async (path) => {
          if (!await this.previewResult(source, path, true)) new Notice("That file is not available in Vault Control Center.");
        })) {
      new Notice("That folder is no longer available.");
    }
  }

  launchSearch(source: Source | null): void {
    if (!source) {
      if (!this.host.commands?.executeCommandById("omnisearch:show-modal")) new Notice("Enable Omnisearch to search the vault.");
      return;
    }
    const api = this.omni;
    if (!api?.search) { new Notice("Enable Omnisearch to search the vault."); return; }
    new CompanionSearchModal(this, source, (query) => api.search(query)).open();
  }

  onload(): void {
    this.enabled = true;
    this.registerView(COMPANION_VIEW, (leaf) => new CompanionView(leaf, this));
    this.addRibbonIcon("panel-left", "Toggle Vault Center Quick Actions", () => void this.toggleActions());
    this.addCommand({ id: "open-actions", name: "Toggle Quick Actions", callback: () => void this.toggleActions() });
    this.addCommand({ id: "open-quick-actions-menu", name: "Open Vault Quick Actions menu", callback: () => this.openQuickActions() });
    this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
      this.trackReadingLeaf(leaf);
      this.refresh();
    }));
    this.registerEvent(this.app.workspace.on("file-open", () => { this.trackReadingLeaf(this.app.workspace.activeLeaf); this.refresh(); }));
    this.registerEvent(this.app.workspace.on("layout-change", () => { this.trackReadingLeaf(this.app.workspace.activeLeaf); this.refresh(); }));
    this.registerEvent(this.app.workspace.on(COMPANION_CONTEXT_EVENT as "layout-change", () => this.refresh()));
    this.registerEvent(this.app.vault.on("create", () => this.refresh()));
    this.registerEvent(this.app.vault.on("delete", () => this.refresh()));
    this.registerEvent(this.app.vault.on("rename", () => this.refresh()));
    this.app.workspace.onLayoutReady(() => {
      if (!this.enabled) return;
      this.trackReadingLeaf(this.app.workspace.activeLeaf);
      this.notifyAvailability();
      if (!this.app.workspace.getLeavesOfType(COMPANION_VIEW).length) {
        void this.openActions(false);
      }
      this.refresh();
    });
  }

  onunload(): void {
    this.enabled = false;
    this.quickModal?.close();
    this.notifyAvailability();
    this.app.workspace.detachLeavesOfType(COMPANION_VIEW);
    this.panels.clear();
  }

  private get bridge(): VaultCompanionBridge | null {
    const candidate = this.host.plugins?.getPlugin("vault-control-center")?.companionBridge;
    return candidate?.version === 1 ? candidate : null;
  }

  get source(): Source | null {
    const bridge = this.bridge;
    const leaves = this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE);
    const leaf = this.sourceLeaf && leaves.includes(this.sourceLeaf) ? this.sourceLeaf : leaves.length === 1 ? leaves[0] : null;
    return bridge && leaf ? { bridge, leaf } : null;
  }

  private isReadingLeaf(leaf: WorkspaceLeaf | null): boolean {
    if (!leaf) return false;
    let found = false;
    this.app.workspace.iterateRootLeaves(candidate => { if (candidate === leaf) found = true; });
    return found;
  }

  private trackReadingLeaf(leaf: WorkspaceLeaf | null): void {
    if (!this.isReadingLeaf(leaf)) return;
    this.readingLeaf = leaf;
    if (leaf?.view.getViewType() === DASHBOARD_VIEW_TYPE) this.sourceLeaf = leaf;
  }

  liveEntry(entry: TAbstractFile): boolean {
    return (entry === this.app.vault.getRoot() || this.app.vault.getAbstractFileByPath(entry.path) === entry) && !isExcludedPath(entry.path) && !isSensitivePath(entry.path);
  }

  /** Context belongs to the center reading leaf, never a sidebar or stale editor. */
  get sidebarSelection(): CompanionSelection | null {
    const leaf = this.readingLeaf;
    if (!this.isReadingLeaf(leaf) || !leaf) return null;
    if (leaf.view.getViewType() === DASHBOARD_VIEW_TYPE) {
      const selection = this.bridge?.context(leaf);
      if (!selection || !this.liveEntry(selection.folder)) return null;
      return selection.file && !this.liveEntry(selection.file) ? {file:null, folder:selection.folder} : selection;
    }
    const file = leaf.view instanceof FileView ? leaf.view.file : null;
    return file && file.parent && this.liveEntry(file) && this.liveEntry(file.parent) ? {file, folder:file.parent} : null;
  }

  requestCurrentFileTrash(file: TFile): void {
    const leaf = this.readingLeaf;
    const selected = () => this.readingLeaf === leaf && this.sidebarSelection?.file === file && this.liveEntry(file);
    if (!leaf || !selected()) { new Notice("Active note changed. Choose the item again."); return; }
    if (leaf.view.getViewType() === DASHBOARD_VIEW_TYPE) {
      if (!this.bridge?.trashPreview) { new Notice("Update Vault Control Center to delete from its reader."); return; }
      this.bridge.trashPreview(leaf, file);
    } else new FileTrashModal(this.app, file, selected, undefined, () => this.refresh()).open();
  }

  listFolder(folder: TFolder): TAbstractFile[] {
    if (!this.liveEntry(folder)) return [];
    return folder.children.filter(item => this.liveEntry(item)).sort((a,b)=>Number(b instanceof TFolder)-Number(a instanceof TFolder)||a.name.localeCompare(b.name,undefined,{numeric:true})||a.path.localeCompare(b.path));
  }

  async openBrowserFile(file: TFile): Promise<void> {
    if (!this.liveEntry(file)) return;
    const source = await this.globalSource();
    if (!source || !this.liveEntry(file)) return;
    const result = source.bridge.previewFromCompanion ? await source.bridge.previewFromCompanion(source.leaf,file) : await this.previewResult(source,file.path,true);
    if (!result) new Notice("That file is not available in Vault Control Center.");
  }

  async browserFolderAction(folder: TFolder, action: CompanionFolderAction | "reveal"): Promise<void> {
    if (!this.liveEntry(folder)) return;
    const source = action === "copy-index" ? this.source ?? await this.globalSource() : await this.globalSource();
    if (!source || !this.liveEntry(folder)) return;
    if (action === "reveal") await source.bridge.reveal(source.leaf,folder);
    else if (source.bridge.folderAction) await source.bridge.folderAction(source.leaf,folder,action);
    else new Notice("Update Vault Control Center to use this folder action.");
  }

  async openFolderSidebar(origin?: WorkspaceLeaf): Promise<void> {
    if (origin) this.trackReadingLeaf(origin);
    await this.toggleActions();
    this.refresh();
  }

  get hasBridge(): boolean { return Boolean(this.bridge); }

  private goingHome = false;

  async goHome(origin?: WorkspaceLeaf): Promise<void> {
    if (!this.enabled || this.goingHome) return;
    const bridge = this.bridge;
    if (!bridge?.home) {
      new Notice(bridge ? "Update Vault Control Center to 0.3.72 or later." : "Enable Vault Control Center to open Home.");
      return;
    }
    this.goingHome = true;
    try { await bridge.home(origin ?? this.source?.leaf); }
    catch { new Notice("Vault Control Center Home could not open."); }
    finally { this.goingHome = false; }
  }

  private async globalSource(origin?: WorkspaceLeaf): Promise<Source | null> {
    const bridge = this.bridge;
    if (!bridge?.open) { new Notice(bridge ? "Update Vault Control Center to 0.3.74 or newer." : "Enable Vault Control Center."); return null; }
    try {
      const leaf = await bridge.open(origin ?? this.source?.leaf);
      return leaf && this.bridge === bridge ? {leaf,bridge} : null;
    } catch { new Notice("Could not open Vault Control Center."); return null; }
  }

  async globalShortcut(action: CompanionShortcut | "home" | "navigator" | "omni" | "objectives" | "agenda", origin?: WorkspaceLeaf): Promise<void> {
    if (action === "home") { await this.goHome(origin); return; }
    if (action === "objectives") {
      if (!this.host.commands?.executeCommandById(OBJECTIVES)) new Notice("Enable FJG Objective Manager.");
      return;
    }
    if (action === "agenda") { this.launchAgenda(); return; }
    const context = origin ? this.chooseSource(origin)?.bridge.context(origin) : this.sidebarSelection;
    const source = await this.globalSource(origin);
    if (!source) return;
    if (action === "navigator") this.launchNavigator(source,this.app.vault.getRoot());
    else if (action === "omni") this.launchSearch(source);
    else if (source.bridge.shortcut) {
      try { await source.bridge.shortcut(source.leaf,action,context ?? {file:null,folder:this.app.vault.getRoot()}); }
      catch { new Notice("That Vault Control Center shortcut could not open."); }
    } else new Notice("Update Vault Control Center to 0.3.74 or newer.");
  }

  capture(): void {
    if (!this.host.commands?.executeCommandById(CAPTURE)) new Notice("Enable FJG Objective Manager to use Quick Capture.");
  }

  mount(host: HTMLElement, dismiss?: () => void): ActionPanel {
    const panel = new ActionPanel(this, host, this.sidebarLayout, dismiss);
    this.panels.add(panel);
    panel.render();
    return panel;
  }

  unmount(panel: ActionPanel): void { this.panels.delete(panel); }

  private refresh(): void {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      for (const panel of this.panels) panel.render();
    });
  }

  /** Toggle only a currently visible Quick Actions dock. If another native
   *  tab is selected, reveal Quick Actions instead of hiding that tab. Keep
   *  the sidebar leaf mounted so browser history, filters and pins survive. */
  async toggleActions(): Promise<void> {
    if (!this.enabled || this.opening) return;
    const workspace = this.app.workspace;
    const leaves = workspace.getLeavesOfType(COMPANION_VIEW);
    for (const leaf of leaves) {
      const root = leaf.getRoot();
      const dock = root === workspace.leftSplit || leaf.parent === workspace.leftSplit ? workspace.leftSplit
        : root === workspace.rightSplit || leaf.parent === workspace.rightSplit ? workspace.rightSplit : null;
      // A collapsed mobile drawer can retain a laid-out offscreen element.
      // A hidden sibling tab has no layout rectangle on desktop or mobile.
      const rect = leaf.view.containerEl.getBoundingClientRect();
      if (dock && !dock.collapsed && rect.width > 0 && rect.height > 0 &&
          leaf.view.containerEl.checkVisibility?.() !== false) {
        dock.collapse();
        return;
      }
    }
    await this.openActions();
  }

  async openActions(reveal = true): Promise<void> {
    if (this.opening) return;
    this.opening = true;
    try {
      let leaf = this.app.workspace.getLeavesOfType(COMPANION_VIEW)[0];
      if (!leaf) {
        const left = this.app.workspace.getLeftLeaf(false);
        if (!left) return;
        leaf = left;
        await leaf.setViewState({ type: COMPANION_VIEW });
        if (!this.enabled) { leaf.detach(); return; }
      }
      if (reveal) await this.app.workspace.revealLeaf(leaf);
    } finally {
      this.opening = false;
    }
  }
}

type GlobalAction = Parameters<CompanionPlugin["globalShortcut"]>[0];
const GLOBAL_SHORTCUTS: ReadonlyArray<[GlobalAction,string,string,string]> = [
  ["search","search","Search","Search all file and folder names and paths"],
  ["new-note","circle-plus","New note","Create a Markdown note in the selected Vault Control Center folder (or vault root)"],
  ["folders","folder-open","Folders","Browse all folders in Vault Control Center"],
  ["talk","mic","Talk to Vault","Open Talk to Vault with results routed to Vault Control Center"],
  ["objectives","list-checks","Objectives","Open FJG Objective Manager"],
  ["recent","history","Recent","Open Vault Control Center Recent"],
  ["bookmarks","bookmark","Bookmarks","Open Vault Control Center Bookmarks"],
  ["navigator","folder-search","Folder Navigator","Search or browse all folders and open file picks in Vault Control Center"],
  ["omni","search","Omnisearch","Search indexed file content"],
  ["agenda","calendar-days","Agenda Center","Open Agenda Center"],
];
function renderPersistentShortcuts(host: HTMLElement, dispatch: (action:GlobalAction)=>void, sheet=false, homeHost=host): HTMLElement {
  const home=homeHost.createEl("button",{cls:sheet?"fjg-vcca-sheet-home fjg-vcca-sheet-action":"fjg-vcca-global-home",attr:{type:"button","aria-label":HOME_LABEL,title:HOME_LABEL,"data-global-action":"home"}});
  setIcon(home.createSpan({attr:{"aria-hidden":"true"}}),"house");
  if (sheet) home.createSpan({text:HOME_LABEL});
  home.addEventListener("click",()=>dispatch("home"));
  const grid=host.createDiv({cls:"fjg-vcca-global-shortcuts",attr:{role:"toolbar","aria-label":"Persistent Vault Center shortcuts"}});
  for(const [action,icon,label,title] of GLOBAL_SHORTCUTS){
    const button=grid.createEl("button",{attr:{type:"button","aria-label":label,title,"data-global-action":action}});
    setIcon(button.createSpan({attr:{"aria-hidden":"true"}}),icon);
    button.createSpan({text:label});
    button.addEventListener("click",()=>dispatch(action));
  }
  return grid;
}

class CompanionView extends ItemView {
  private panel?: ActionPanel;
  constructor(leaf: WorkspaceLeaf, private readonly plugin: CompanionPlugin) { super(leaf); }
  getViewType(): string { return COMPANION_VIEW; }
  getDisplayText(): string { return "Vault Center Quick Actions"; }
  getIcon(): string { return "panel-left"; }
  async onOpen(): Promise<void> { this.panel = this.plugin.mount(this.contentEl); }
  async onClose(): Promise<void> {
    if (this.panel) this.plugin.unmount(this.panel);
    this.contentEl.empty();
  }
}

class CompanionModal extends Modal {
  private nextAction: (() => void) | undefined;
  constructor(private readonly plugin: CompanionPlugin, private readonly source: Source | null,
    private readonly trigger: HTMLElement | undefined, private readonly afterClose: () => void) { super(plugin.app); }

  private run(action: () => void): void {
    if (this.nextAction) return;
    this.nextAction = action;
    this.close();
  }

  onOpen(): void {
    this.modalEl.addClass("fjg-vcca-quick-sheet");
    this.setTitle("Quick Actions");
    const close = this.contentEl.createEl("button", {
      cls: "fjg-vcca-sheet-close",
      attr: { type: "button", "aria-label": "Close Quick Actions", title: "Close Quick Actions" },
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.close());
    const source = this.source;
    const picked = source?.bridge.context(source.leaf) ?? null;
    const path = picked ? (picked.file ?? picked.folder).path || "/" : null;
    const panel = this.contentEl.createDiv({ cls: "fjg-vcca-sheet-panel" });
    const persistent=panel.createDiv({cls:"fjg-vcca-sheet-persistent"});
    renderPersistentShortcuts(persistent, action=>this.run(()=>{void this.plugin.globalShortcut(action,source?.leaf);}), true);
    if (picked) {
      const context = panel.createDiv({ cls: "fjg-vcca-sheet-context" });
      context.createEl("strong", { text: picked.file?.name ?? (picked.folder.isRoot() ? "Vault root" : picked.folder.name) });
      context.createEl("small", { text: picked.folder.isRoot() ? "Vault root" : picked.folder.path });
    }
    const actions = panel.createDiv({ cls: "fjg-vcca-sheet-actions" });
    const button = (icon: string, label: string, action: () => void, missing?: string) => {
      const el = actions.createEl("button", { attr: { type: "button" }, cls: "fjg-vcca-sheet-action" });
      setIcon(el.createSpan({ attr: { "aria-hidden": "true" } }), icon);
      const caption = el.createSpan({ cls: "fjg-vcca-sheet-caption" });
      caption.createSpan({ text: label });
      if (missing) {
        caption.createEl("small", { text: missing });
        el.disabled = true;
      }
      el.addEventListener("click", action);
      return el;
    };
    const sameSelection = () => {
      if (!source || !picked || this.plugin.chooseSource(source.leaf)?.bridge !== source.bridge) return false;
      const live = source.bridge.context(source.leaf);
      return live?.file === picked.file && live?.folder === picked.folder &&
        ((live.file ?? live.folder).path || "/") === path;
    };
    const requireSelection = (action: () => void) => {
      if (sameSelection()) action();
      else { this.close(); new Notice("Vault Control Center changed selection. Open Quick Actions again."); }
    };
    if (source && picked && path !== null) button("folder-search", "Browse This Folder", () =>
      requireSelection(() => this.run(() => this.plugin.launchNavigator(source, picked.folder))),
      this.plugin.canNavigate ? undefined : "Enable or update Note Navigator Toolbar");
    if (picked && path !== null) button("copy", "Copy Relative Path", () => requireSelection(() => {
      void this.plugin.copyPath(path, this.contentEl.ownerDocument);
      this.close();
    }));
    if (picked && path !== null && this.plugin.canRevealInFinder) button("folder-open", this.plugin.finderLabel, () =>
      requireSelection(() => this.run(() => { void this.plugin.revealInFinder(picked.file ?? picked.folder, this.contentEl.ownerDocument); })));
    if (source && picked?.file) button("trash-2", "Delete file", () =>
      requireSelection(() => { const file = picked.file!; this.close(); source.bridge.trashPreview?.(source.leaf, file); }),
      source.bridge.trashPreview ? undefined : "Update Vault Control Center");
    button("square-pen", "Quick Capture", () => this.run(() => this.plugin.capture()),
      this.plugin.canCapture ? undefined : "Enable FJG Objective Manager");
  }

  onClose(): void {
    this.contentEl.empty();
    this.afterClose();
    const action = this.nextAction;
    this.nextAction = undefined;
    if (action) queueMicrotask(() => { if (this.plugin.quickActionsAvailable) action(); });
    else if (this.trigger?.isConnected && !Platform.isMobile) this.trigger.focus({ preventScroll: true });
  }
}

class CompanionSearchModal extends Modal {
  private timer?: number;
  private request = 0;
  private active = false;
  constructor(private readonly plugin: CompanionPlugin, private readonly source: Source,
    private readonly search: OmniSearchAPI["search"]) { super(plugin.app); }

  onOpen(): void {
    this.active = true;
    this.setTitle("Omnisearch");
    const home = this.contentEl.createEl("button", { cls: "fjg-vcca-search-home", text: HOME_LABEL, attr: { type: "button" } });
    home.addEventListener("click", () => { this.close(); void this.plugin.goHome(this.source.leaf); });

    const input = this.contentEl.createEl("input", { type: "search", cls: "fjg-vcca-search-input",
      attr: { placeholder: "Search the vault…", "aria-label": "Search with Omnisearch" } });
    const status = this.contentEl.createEl("p", { text: "Results open in Vault Control Center.", attr: { role: "status" } });
    const results = this.contentEl.createDiv({ cls: "fjg-vcca-panel fjg-vcca-search-results" });
    const win = input.ownerDocument.defaultView!;
    let opening = false;
    input.addEventListener("input", () => {
      win.clearTimeout(this.timer);
      const id = ++this.request;
      const query = input.value.trim();
      results.empty();
      status.setText(query ? "Searching…" : "Results open in Vault Control Center.");
      if (!query) return;
      this.timer = win.setTimeout(async () => {
        try {
          const matches = await this.search(query);
          if (!this.active || id !== this.request) return;
          let count = 0;
          const seen = new Set<string>();
          const visibleByFolder = new Map<TFolder, Set<unknown>>();
          for (const match of matches) {
            const file = this.plugin.app.vault.getAbstractFileByPath(match.path);
            if (!(file instanceof TFile) || !file.parent || !this.plugin.liveEntry(file) || seen.has(file.path)) continue;
            let visible = visibleByFolder.get(file.parent);
            if (!visible) {
              visible = new Set(this.source.bridge.list(this.source.leaf, file.parent) ?? []);
              visibleByFolder.set(file.parent, visible);
            }
            if (!visible.has(file)) continue;
            seen.add(file.path);
            count++;
            const row = results.createEl("button", { attr: { type: "button" } });
            const title = row.createDiv();
            title.createEl("strong", { text: file.name });
            title.createEl("small", { text: file.path });
            row.addEventListener("click", async () => {
              if (!this.active || opening) return;
              opening = true;
              try {
                if (await this.plugin.previewResult(this.source, file.path)) this.close();
                else status.setText("That file is no longer available in Vault Control Center.");
              } catch { status.setText("That file could not open in Vault Control Center."); }
              finally { opening = false; }
            });
            if (count >= 25) break;
          }
          status.setText(count ? "Enter opens the first result. Tab moves through results." : "No available matches.");
        } catch {
          if (this.active && id === this.request) status.setText("Omnisearch could not finish. Try again.");
        }
      }, 160);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); results.querySelector("button")?.click(); }
    });
    input.focus();
  }

  onClose(): void {
    this.active = false;
    this.request++;
    this.contentEl.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.contentEl.empty();
  }
}

class ActionPanel {
  private readonly history = new FolderHistory<TFolder>();
  private contextKey = "";
  private previousFolder: TFolder | null = null;
  private previousFile: TFile | null = null;
  private key = "";
  private pinned = false;
  private get collapsed(): boolean { return this.layout.filesCollapsed; }
  private set collapsed(value: boolean) { this.layout.filesCollapsed=value; }
  private filter = "";
  private readonly root: HTMLElement;
  private readonly header: HTMLElement;
  private readonly title: HTMLElement;
  private readonly folderButtons: HTMLElement;
  private folderControlsOpen = false;
  private readonly folderHeadingId = "fjg-vcca-folder-heading-" + ++nextFolderHeadingId;
  private get openActionGroups() { return this.layout.actionGroups; }
  private browserScroll = 0;

  constructor(private readonly plugin: CompanionPlugin, host: HTMLElement, private readonly layout: SidebarLayout, private readonly dismiss?: () => void) {
    host.addClass("fjg-vcca-sidebar-host");
    const frame = host.createDiv({ cls: "fjg-vcca-panel fjg-vcca-follow-panel" });
    const header = this.header = frame.createDiv({ cls: "fjg-vcca-home-bar" });
    const titleRow=header.createDiv({cls:"fjg-vcca-title-row"});
    this.title=titleRow.createEl("h3", { text: "Vault root", attr:{id:this.folderHeadingId,title:"Vault root"} });
    const shortcuts=renderPersistentShortcuts(header, action=>{this.dismiss?.();void this.plugin.globalShortcut(action);},false,titleRow);
    shortcuts.id=this.folderHeadingId+"-shortcuts";
    this.button(shortcuts,"square-pen","Quick Capture",()=>this.plugin.capture(),!this.plugin.canCapture);
    // Both global controls remain reachable in the title row, even when collapsed.
    const collapse = titleRow.createEl("button",{cls:"fjg-vcca-shortcut-toggle",attr:{type:"button","aria-expanded":"false","aria-controls":shortcuts.id}});
    setIcon(collapse.createSpan({attr:{"aria-hidden":"true"}}),"layout-grid");
    const showShortcuts=(visible:boolean)=>{
      this.layout.shortcuts=visible;
      shortcuts.hidden=!visible;
      const label=visible?"Collapse shortcuts":"Show shortcuts";
      collapse.setAttribute("aria-label",label);
      collapse.setAttribute("title",label);
      collapse.setAttribute("aria-expanded",String(visible));
    };
    // Start file-first at every size. The toggle stays at the top and manual
    // choices survive context changes and resizes for the lifetime of the panel.
    showShortcuts(this.layout.shortcuts);
    collapse.onclick=()=>showShortcuts(shortcuts.hidden);
    this.folderButtons=titleRow.createDiv({cls:"fjg-vcca-folder-toolbar"});
    this.root = frame.createDiv({ cls: "fjg-vcca-panel-body" });
    this.header.querySelector("[data-global-action=new-note] span:last-child")?.setText("New note · active");
  }

  private textFor(folder: TFolder): string { return folder.isRoot() ? "Vault root" : folder.path; }
  private button(host: HTMLElement, icon: string, label: string, action: () => void, disabled = false, description?: string): HTMLButtonElement {
    const button=host.createEl("button",{attr:{type:"button"}});button.disabled=disabled;
    if(description)button.title=description;
    setIcon(button.createSpan({attr:{"aria-hidden":"true"}}),icon);button.createSpan({text:label});button.addEventListener("click",action);return button;
  }
  private valid(item: TAbstractFile): boolean { return this.plugin.liveEntry(item); }
  private async copySystemPath(item:TFile|TFolder):Promise<void>{
    if(!this.valid(item)){new Notice("That item is no longer available.");return;}
    try{
      const adapter=this.plugin.app.vault.adapter;
      const full="getFullPath" in adapter&&typeof adapter.getFullPath==="function"
        ? adapter.getFullPath(item instanceof TFolder&&item.isRoot()?"":item.path):null;
      if(isSystemAbsolutePath(full)){
        await this.copy(full,item instanceof TFolder?"folder system path":"file system path");return;
      }
    }catch{/* No stable device path. */}
    new Notice("Full system paths are not available here. Nothing copied.");
  }
  private currentItem(selection: CompanionSelection): boolean {
    const now=this.plugin.sidebarSelection;
    if(now?.file===selection.file&&now?.folder===selection.folder&&this.valid(selection.file??selection.folder))return true;
    new Notice("Active note changed. Choose the item again.");this.render(true);return false;
  }
  private async copy(text: string,label: string):Promise<void>{
    try{await this.root.ownerDocument.defaultView!.navigator.clipboard.writeText(text);new Notice(`Copied ${label}.`);}catch{new Notice("Clipboard unavailable. No text was copied.");}
  }
  private visit(folder:TFolder,remember=true):void{
    if(!this.valid(folder)){new Notice("That folder is no longer available.");this.render(true);return;}
    if(remember)this.history.visit(folder);this.filter="";this.browserScroll=0;this.render(true);
  }
  private follow():void{
    this.pinned=false;this.collapsed=false;this.filter="";this.browserScroll=0;
    const selection=this.plugin.sidebarSelection;
    this.history.reset(selection?.folder??this.plugin.app.vault.getRoot());this.render(true);
  }
  render(force=false):void{
    const selection=this.plugin.sidebarSelection;
    const contextKey=selection?JSON.stringify([selection.file?.path,selection.folder.path]):"no-note";
    const contextChanged=contextKey!==this.contextKey;
    const changedFile=selection?.file!==this.previousFile||selection?.folder!==this.previousFolder;
    if(!this.history.current||!this.valid(this.history.current)){
      this.pinned=false;this.history.reset(selection?.folder??this.plugin.app.vault.getRoot());this.filter="";this.browserScroll=0;
    }else if(!this.pinned&&contextChanged&&changedFile&&selection&&selection.folder!==this.history.current){
      this.history.reset(selection.folder);this.filter="";this.browserScroll=0;
    }
    this.contextKey=contextKey;this.previousFolder=selection?.folder??null;this.previousFile=selection?.file??null;
    const folder=this.history.current!;const entries=this.plugin.listFolder(folder);
    const state=JSON.stringify([contextKey,folder.path,entries.map(e=>e.path),this.pinned,this.collapsed,this.history.canBack,this.history.canForward,this.plugin.hasBridge,this.plugin.canCapture]);
    if(!force&&state===this.key)return;this.key=state;this.root.empty();
    const activeTarget = selection?.folder ?? this.plugin.app.vault.getRoot();
    const newNote = this.header.querySelector<HTMLButtonElement>("[data-global-action=new-note]");
    if(newNote){
      newNote.title = "Create a note in the active note or selected folder: " + this.textFor(activeTarget);
      newNote.setAttribute("aria-label", "New note in active folder: " + this.textFor(activeTarget));
    }
    const browser=this.root.createEl("section",{cls:"fjg-vcca-browser",attr:{"aria-labelledby":this.folderHeadingId}});
    browser.toggleClass("is-collapsed",this.collapsed);
    browser.hidden=this.collapsed&&!this.folderControlsOpen;
    // The browsed folder names the single persistent toolbar, including while
    // the file list is hidden. Home and shortcuts stay mounted independently.
    this.title.setText(folder.isRoot()?"Vault root":folder.name);
    this.title.title=this.textFor(folder);
    const up=()=>{if(folder.parent&&this.valid(folder.parent))this.visit(folder.parent);};
    const cannotGoUp=folder.isRoot()||!folder.parent||!this.valid(folder.parent);
    const heading=this.folderButtons;
    heading.empty();
    const parent=this.button(heading,"corner-left-up","Parent folder",up,cannotGoUp,"Go to parent folder");
    parent.setAttribute("aria-label","Parent folder");
    const more=this.button(heading,"more-horizontal","Folder controls",()=>{
      this.folderControlsOpen=!this.folderControlsOpen;
      const focused=more.ownerDocument.activeElement===more;
      this.render(true);
      if(focused)this.folderButtons.querySelector<HTMLButtonElement>('[aria-controls$="-controls"]')?.focus({preventScroll:true});
    },false,this.pinned?"Folder controls · pinned folder":"Folder controls · following active note");
    more.setAttribute("aria-expanded",String(this.folderControlsOpen));
    more.setAttribute("aria-controls",this.folderHeadingId+"-controls");
    more.setAttribute("aria-label",this.pinned?"Folder controls (pinned)":"Folder controls (following active note)");
    if(this.pinned)more.addClass("is-pinned");
    const toggle=this.button(heading,this.collapsed?"panel-left-open":"panel-left-close",this.collapsed?"Show files":"Hide files",()=>{
      this.collapsed=!this.collapsed;
      if(this.collapsed)this.folderControlsOpen=false;
      this.render(true);
    });
    toggle.addClass("fjg-vcca-browser-toggle");
    toggle.setAttribute("aria-label",this.collapsed?"Show files":"Hide files");
    toggle.setAttribute("aria-expanded",String(!this.collapsed));
    const controls=browser.createDiv({cls:"fjg-vcca-browser-controls",attr:{id:this.folderHeadingId+"-controls"}});
    controls.hidden=!this.folderControlsOpen;
    controls.toggleClass("is-open",this.folderControlsOpen);
    if(this.folderControlsOpen){
      const context=controls.createDiv({cls:"fjg-vcca-current-context",attr:{"aria-live":"polite"}});
      context.createEl("small",{text:this.textFor(folder),attr:{title:this.textFor(folder)}});
      // The active file is already highlighted in the file list. Avoid repeating
      // its entire name above the list unless the browsing context differs.
      if(selection?.file && selection.folder!==folder){
        context.createEl("small",{text:`Active: ${selection.file.name}${selection.folder!==folder?" · "+selection.folder.path:""}`});
      } else if(!selection){
        context.createEl("small",{text:"No active note · browsing folder"});
      }
      const modes=controls.createDiv({cls:"fjg-vcca-mode-row"});
      const follow=this.button(modes,"locate-fixed","Follow active note",()=>this.follow());follow.setAttribute("aria-pressed",String(!this.pinned));
      const pin=this.button(modes,this.pinned?"pin-off":"pin",this.pinned?"Unpin folder":"Pin folder",()=>{if(this.pinned)this.follow();else{this.pinned=true;this.render(true);}});pin.setAttribute("aria-pressed",String(this.pinned));
      const nav=controls.createDiv({cls:"fjg-vcca-history"});
      const go=(dir:"back"|"forward")=>{const next=this.history.step(dir,target=>this.valid(target));if(next)this.visit(next,false);else this.render(true);};
      this.button(nav,"chevron-left","Back",()=>go("back"),!this.history.canBack);this.button(nav,"chevron-right","Forward",()=>go("forward"),!this.history.canForward);
    }
    if(!this.collapsed){
      const input=browser.createEl("input",{cls:"fjg-vcca-folder-filter",attr:{type:"search",placeholder:"Filter this folder", "aria-label":"Filter this folder"}});input.value=this.filter;
      const rows=browser.createDiv({cls:"fjg-vcca-rows",attr:{role:"group","aria-labelledby":this.folderHeadingId}});
      const paint=()=>{rows.empty();const matches=entries.filter(e=>e.name.toLocaleLowerCase().includes(this.filter.toLocaleLowerCase().trim()));
        for(const entry of matches){if(!(entry instanceof TFolder||entry instanceof TFile))continue;
          const row=this.button(rows,entry instanceof TFolder?"folder":"file-text",entry.name,()=>{if(!this.valid(entry))return;if(entry instanceof TFolder)this.visit(entry);else void this.plugin.openBrowserFile(entry);},entry instanceof TFile&&!this.plugin.hasBridge,entry.path);
          row.dataset.path=entry.path;if(entry===selection?.file)row.setAttribute("aria-current","true");if(entry instanceof TFolder)row.addClass("fjg-vcca-folder-row");
        }
        if(!matches.length)rows.createEl("small",{text:"No matching files or folders."});
      };input.oninput=()=>{this.filter=input.value;this.browserScroll=0;paint();rows.scrollTop=0;};paint();
      rows.scrollTop=this.browserScroll;
      rows.addEventListener("scroll",()=>{this.browserScroll=rows.scrollTop;});
      if(contextChanged && !this.pinned){
        rows.ownerDocument.defaultView?.requestAnimationFrame(()=>{
          if(!rows.isConnected)return;
          const active=rows.querySelector<HTMLElement>("[aria-current=true]");
          if(!active)return;
          const visible=rows.getBoundingClientRect(), bounds=active.getBoundingClientRect();
          if(bounds.top<visible.top)rows.scrollTop+=bounds.top-visible.top;
          else if(bounds.bottom>visible.bottom)rows.scrollTop+=bounds.bottom-visible.bottom;
        });
      }
    }
    const footer=this.root.createDiv({cls:"fjg-vcca-actions-footer"});
    const section=(group:"folder"|"note",label:string,cls:string)=>{
      const details=footer.createEl("details",{cls});
      details.open=this.openActionGroups.has(group);
      const summary=details.createEl("summary",{text:label});
      summary.addEventListener("click",event=>{
        event.preventDefault();
        details.open=!details.open;
        if(details.open)this.openActionGroups.add(group);
        else this.openActionGroups.delete(group);
      });
      return details;
    };
    const details=section("folder","Folder actions","fjg-vcca-folder-actions");
    const actions=details.createDiv({cls:"fjg-vcca-grid"});
    this.button(actions,"folder-search","Browse This Folder",()=>{
      if (!this.valid(folder)) { new Notice("That folder is no longer available."); this.render(true); return; }
      // Desktop opens the browsed/pinned folder in Finder, without changing
      // the active note, sidebar navigation or independently pinned folder.
      if (this.plugin.canRevealInFinder) void this.plugin.revealInFinder(folder,this.root.ownerDocument);
      else this.follow();
    },false,this.plugin.canRevealInFinder?`Open this folder in ${Platform.isMacOS?"Finder":"the system file manager"}: ${this.textFor(folder)}`:"Browse this folder in Quick Actions");
    this.button(actions,"folder-open","Open folder overview",()=>void this.plugin.browserFolderAction(folder,"overview"),!this.plugin.hasBridge);
    const newHere=this.button(actions,"file-plus","New note here",()=>void this.plugin.browserFolderAction(folder,"new-note"),!this.plugin.hasBridge,"Create a note in the browsed folder: "+this.textFor(folder));
    newHere.setAttribute("aria-label","New note here: "+this.textFor(folder));
    this.button(actions,"messages-square","Talk to Folder",()=>void this.plugin.browserFolderAction(folder,"talk-folder"),folder.isRoot()||!this.plugin.hasBridge);
    this.button(actions,"list-tree","Copy Markdown index",()=>void this.plugin.browserFolderAction(folder,"copy-index"),folder.isRoot()||!this.plugin.hasBridge);
    const adapter=this.plugin.app.vault.adapter;
    if(Platform.isDesktopApp&&"getFullPath" in adapter&&typeof adapter.getFullPath==="function"){
      this.button(actions,"hard-drive","Folder System Path",()=>{if(this.valid(folder))void this.copySystemPath(folder);},false,"Copy Folder System Path").setAttribute("aria-label","Copy Folder System Path");
    }
    // Keep the section in the same place even when a shortcut has no note.
    // Never retain stale file-specific actions or make the section disappear.
    const target=section("note",selection && !selection.file?"Selected folder actions":"Current note actions","fjg-vcca-target-actions");
    if(selection){
      const item=selection.file??selection.folder;
      const grid=target.createDiv({cls:"fjg-vcca-grid"});
      this.button(grid,"folder-open","Browse folder",()=>{
        if(!this.currentItem(selection))return;
        // The current note's parent is distinct from a pinned browser folder.
        if(this.plugin.canRevealInFinder)void this.plugin.revealInFinder(selection.folder,this.root.ownerDocument);
        else this.follow();
      },false,this.plugin.canRevealInFinder?`Open the current note’s folder in ${Platform.isMacOS?"Finder":"the system file manager"}: ${this.textFor(selection.folder)}`:"Browse the current note’s folder in Quick Actions");
      this.button(grid,"locate-fixed","Reveal in Vault Center",()=>{if(this.currentItem(selection))void this.plugin.browserFolderAction(selection.folder,"reveal");},!this.plugin.hasBridge);
      if(selection.file)this.button(grid,"trash-2","Delete file",()=>{if(this.currentItem(selection)&&selection.file)this.plugin.requestCurrentFileTrash(selection.file);},false,"Move the current file to vault trash").addClass("fjg-vcca-delete-file");
      if(selection.file)this.button(grid,"link","Copy link",()=>{if(this.currentItem(selection)&&selection.file)void this.copy(exactNoteLink(selection.file.path),"note link");});
      this.button(grid,"copy","Copy Relative Path",()=>{if(this.currentItem(selection))void this.plugin.copyPath(item.path||"/",this.root.ownerDocument);});
      if(this.plugin.canRevealInFinder)this.button(grid,"folder-open",this.plugin.finderLabel,()=>{if(this.currentItem(selection))void this.plugin.revealInFinder(item,this.root.ownerDocument);});
      this.button(grid,"folder","Parent Relative Path",()=>{const parent=selection.file?selection.folder:item.parent;if(this.currentItem(selection)&&parent&&this.valid(parent))void this.copy(parent.isRoot()?"/":parent.path,"parent folder relative path");},!item.parent,"Copy Parent Relative Path").setAttribute("aria-label","Copy Parent Relative Path");
      if(Platform.isDesktopApp&&"getFullPath" in adapter&&typeof adapter.getFullPath==="function"){
        const label=selection.file?"File System Path":"Folder System Path";
        this.button(grid,"hard-drive",label,()=>{if(this.currentItem(selection))void this.copySystemPath(item);},false,"Copy "+label).setAttribute("aria-label","Copy "+label);
      }
    } else {
      target.createEl("small",{cls:"fjg-vcca-empty-actions",text:"Open a note or select a folder to use these actions."});
    }
  }
}
