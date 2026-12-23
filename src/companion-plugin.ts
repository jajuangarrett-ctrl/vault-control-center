import { ItemView, Modal, Notice, Platform, Plugin, TFile, TFolder, setIcon, type TAbstractFile, type WorkspaceLeaf } from "obsidian";
import { DASHBOARD_VIEW_TYPE } from "./types";
import { COMPANION_AVAILABILITY_EVENT, COMPANION_CONTEXT_EVENT, COMPANION_VIEW, type CompanionSelection, type CompanionShortcut, type VaultCompanionBridge } from "./companion-contract";
import { exactNoteLink, FolderHistory } from "./companion-navigation";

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

export default class CompanionPlugin extends Plugin {
  private sourceLeaf: WorkspaceLeaf | null = null;
  private panels = new Set<ActionPanel>();
  private pending = false;
  private quickModal: CompanionModal | null = null;
  private opening = false;
  private enabled = false;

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
    if (!this.enabled || this.bridge !== source.bridge || !(file instanceof TFile)) return false;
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
      const fullPath = String(adapter.getFullPath(item.path));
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
    this.addRibbonIcon("panel-left", "Open Vault Center Companion", () => void this.openActions());
    this.addCommand({ id: "open-actions", name: "Open quick actions", callback: () => void this.openActions() });
    this.addCommand({ id: "open-quick-actions-menu", name: "Open Vault Quick Actions menu", callback: () => this.openQuickActions() });
    this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
      if (leaf?.view.getViewType() === DASHBOARD_VIEW_TYPE) this.sourceLeaf = leaf;
      this.refresh();
    }));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.refresh()));
    this.registerEvent(this.app.workspace.on(COMPANION_CONTEXT_EVENT as "layout-change", () => this.refresh()));
    this.registerEvent(this.app.vault.on("create", () => this.refresh()));
    this.registerEvent(this.app.vault.on("delete", () => this.refresh()));
    this.registerEvent(this.app.vault.on("rename", () => this.refresh()));
    this.app.workspace.onLayoutReady(() => {
      if (!this.enabled) return;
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
    const source = await this.globalSource(origin);
    if (!source) return;
    if (action === "navigator") this.launchNavigator(source,this.app.vault.getRoot());
    else if (action === "omni") this.launchSearch(source);
    else if (source.bridge.shortcut) {
      try { await source.bridge.shortcut(source.leaf,action); }
      catch { new Notice("That Vault Control Center shortcut could not open."); }
    } else new Notice("Update Vault Control Center to 0.3.74 or newer.");
  }

  capture(): void {
    if (!this.host.commands?.executeCommandById(CAPTURE)) new Notice("Enable FJG Objective Manager to use Quick Capture.");
  }

  mount(host: HTMLElement, dismiss?: () => void): ActionPanel {
    const panel = new ActionPanel(this, host, dismiss);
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
function renderPersistentShortcuts(host: HTMLElement, dispatch: (action:GlobalAction)=>void, sheet=false): void {
  const home=host.createEl("button",{cls:sheet?"fjg-vcca-sheet-home fjg-vcca-sheet-action":"fjg-vcca-global-home",attr:{type:"button","aria-label":HOME_LABEL,title:HOME_LABEL,"data-global-action":"home"}});
  setIcon(home.createSpan({attr:{"aria-hidden":"true"}}),"house");
  home.createSpan({text:HOME_LABEL});
  home.addEventListener("click",()=>dispatch("home"));
  const grid=host.createDiv({cls:"fjg-vcca-global-shortcuts",attr:{role:"toolbar","aria-label":"Persistent Vault Center shortcuts"}});
  for(const [action,icon,label,title] of GLOBAL_SHORTCUTS){
    const button=grid.createEl("button",{attr:{type:"button","aria-label":label,title,"data-global-action":action}});
    setIcon(button.createSpan({attr:{"aria-hidden":"true"}}),icon);
    button.createSpan({text:label});
    button.addEventListener("click",()=>dispatch(action));
  }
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
    if (picked && path !== null) button("copy", "Copy Path", () => requireSelection(() => {
      void this.plugin.copyPath(path, this.contentEl.ownerDocument);
      this.close();
    }));
    if (picked && path !== null && this.plugin.canRevealInFinder) button("folder-open", this.plugin.finderLabel, () =>
      requireSelection(() => this.run(() => { void this.plugin.revealInFinder(picked.file ?? picked.folder, this.contentEl.ownerDocument); })));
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
            if (!(file instanceof TFile) || !file.parent || seen.has(file.path)) continue;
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
  private sourceLeaf: WorkspaceLeaf | null = null;
  private selection: CompanionSelection | null = null;
  private key = "";
  private readonly root: HTMLElement;

  constructor(private readonly plugin: CompanionPlugin, host: HTMLElement, private readonly dismiss?: () => void) {
    const frame = host.createDiv({ cls: "fjg-vcca-panel" });
    const header = frame.createDiv({ cls: "fjg-vcca-home-bar" });
    if (!dismiss) header.createEl("h3", { text: "Quick Actions" });
    renderPersistentShortcuts(header, action=>{this.dismiss?.();void this.plugin.globalShortcut(action);});
    this.root = frame.createDiv({ cls: "fjg-vcca-panel-body" });
  }

  private textFor(folder: TFolder): string { return folder.isRoot() ? "Vault root" : folder.path; }

  private button(host: HTMLElement, icon: string, label: string, action: () => void, disabled = false, description?: string): HTMLButtonElement {
    const button = host.createEl("button", { attr: { type: "button" } });
    button.disabled = disabled;
    if (description) button.title = description;
    setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), icon);
    button.createSpan({ text: label });
    button.addEventListener("click", action);
    return button;
  }

  private live(source: Source): boolean {
    const current = this.plugin.source;
    return current?.leaf === source.leaf && current.bridge === source.bridge;
  }

  private selected(source: Source, shown: CompanionSelection): boolean {
    const current = this.live(source) ? source.bridge.context(source.leaf) : null;
    if (current && current.file === shown.file && current.folder === shown.folder) return true;
    new Notice("Vault Control Center changed selection. Choose the item again.");
    this.render();
    return false;
  }

  private async copy(text: string, label: string): Promise<void> {
    try {
      await this.root.ownerDocument.defaultView!.navigator.clipboard.writeText(text);
      new Notice(`Copied ${label}.`);
    } catch {
      new Notice("Clipboard unavailable. No text was copied.");
    }
  }

  private async visit(source: Source, folder: TFolder, remember = true): Promise<void> {
    if (!this.live(source) || !await source.bridge.reveal(source.leaf, folder)) {
      new Notice("That Vault Control Center folder is no longer available.");
      this.render(true);
      return;
    }
    if (remember) this.history.visit(folder);
    this.render(true);
  }

  render(force = false): void {
    const source = this.plugin.source;
    const selection = source?.bridge.context(source.leaf) ?? null;
    const nextLeaf = source?.leaf ?? null;
    if (this.sourceLeaf !== nextLeaf) { this.sourceLeaf = nextLeaf; this.history.reset(); force = true; }
    // A different embedded preview is a new context, but opening a sibling
    // inside the same folder leaves Up/Back/Forward intact.
    if (selection?.file && selection.file !== this.selection?.file &&
        this.history.current && selection.folder !== this.history.current) this.history.reset();
    this.selection = selection;

    const folder = source && this.history.current;
    const entries = folder && source ? source.bridge.list(source.leaf, folder) : null;
    if (folder && !entries) this.history.reset();
    const state = JSON.stringify([this.plugin.hasBridge, this.plugin.canCapture, this.plugin.canAgenda, this.plugin.canNavigate, this.plugin.canSearch, !!source,
      selection?.file?.path, selection?.folder.path, entries ? folder?.path : null,
      entries?.map(item => item.path), this.history.canBack, this.history.canForward]);
    if (!force && state === this.key) return;
    this.key = state;
    this.root.empty();

    const shortcuts = this.root.createDiv({ cls: "fjg-vcca-grid" });
    this.button(shortcuts, "folder-search", "Browse This Folder", () => {
      if (!source || !selection || !this.selected(source, selection)) return;
      this.dismiss?.(); this.plugin.launchNavigator(source, selection.folder);
    }, !selection || !this.plugin.canNavigate, "Open the selected folder in Folder Navigator; file picks stay in Vault Control Center.");
    this.button(shortcuts, "square-pen", "Quick Capture", () => {
      this.dismiss?.();
      this.plugin.capture();
    }, !this.plugin.canCapture, "Opens Objective Manager. You choose the destination; nothing is linked automatically.");
    const target = this.root.createDiv({ cls: "fjg-vcca-target", attr: { "aria-live": "polite" } });
    if (!source || !selection) {
      target.createEl("strong", { text: !this.plugin.hasBridge ? "Vault Control Center 0.3.55+ required" : "No Vault Control Center selection" });
      target.createEl("small", { text: "Select a file or folder in Vault Control Center. Actions never use the active editor tab." });
      // Once Browse is open it can continue even without a preview, using the explicitly selected folder.
      if (!source || !folder || !entries) return;
    } else {
      const item = selection.file ?? selection.folder;
      target.createEl("strong", { text: selection.file?.name ?? (selection.folder.isRoot() ? "Vault root" : selection.folder.name) });
      target.createEl("small", { text: selection.file ? item.path : this.textFor(selection.folder) });
      const grid = this.root.createDiv({ cls: "fjg-vcca-grid" });
      this.button(grid, "folder-open", "Browse folder", () => {
        if (!this.selected(source, selection)) return;
        void this.visit(source, selection.folder);
      });
      this.button(grid, "locate-fixed", "Reveal in Vault Center", () => {
        if (!this.selected(source, selection)) return;
        void source.bridge.reveal(source.leaf, selection.folder).then((ok) => {
          if (ok) this.dismiss?.();
          else new Notice("That folder is no longer available.");
        });
      });
      if (selection.file) this.button(grid, "link", "Copy link", () => {
        if (this.selected(source, selection) && selection.file) void this.copy(exactNoteLink(selection.file.path), "note link");
      });
      this.button(grid, "copy", "Copy Path", () => {
        if (this.selected(source, selection)) void this.plugin.copyPath(item.path || "/", this.root.ownerDocument);
      });
      if (this.plugin.canRevealInFinder) this.button(grid, "folder-open", this.plugin.finderLabel, () => {
        if (this.selected(source, selection)) void this.plugin.revealInFinder(item, this.root.ownerDocument);
      }, false, "Open the selected folder in the system file manager, or select the actual file there.");
      const more = this.root.createEl("details", { cls: "fjg-vcca-more" });
      more.createEl("summary", { text: "More paths" });
      const actions = more.createDiv({ cls: "fjg-vcca-grid" });
      this.button(actions, "folder", "Copy parent folder", () => {
        const parent = selection.file ? selection.folder : source.bridge.parent(source.leaf, item);
        if (this.selected(source, selection) && parent) void this.copy(parent.isRoot() ? "/" : parent.path, "parent folder path");
      }, !source.bridge.parent(source.leaf, item));
      const adapter = this.plugin.app.vault.adapter;
      if (Platform.isDesktopApp && "getFullPath" in adapter && typeof adapter.getFullPath === "function") {
        const getFullPath = adapter.getFullPath.bind(adapter);
        this.button(actions, "hard-drive", "Copy full path", () => {
          if (this.selected(source, selection)) void this.copy(String(getFullPath(item.path)), "full path");
        });
      }
    }

    if (!source || !folder || !entries) return;
    const browser = this.root.createEl("section", { cls: "fjg-vcca-browser", attr: { "aria-label": "Vault Control Center folder contents" } });
    const heading = browser.createDiv({ cls: "fjg-vcca-browser-heading" });
    heading.createEl("strong", { text: folder.isRoot() ? "Vault root" : folder.name });
    this.button(heading, "x", "Hide files", () => { this.history.reset(); this.render(true); });
    browser.createEl("small", { text: this.textFor(folder) });
    const nav = browser.createDiv({ cls: "fjg-vcca-history" });
    const parent = source.bridge.parent(source.leaf, folder);
    this.button(nav, "corner-left-up", "Up", () => { if (parent) void this.visit(source, parent); }, !parent);
    const go = (dir: "back" | "forward") => {
      if (!this.live(source)) return;
      const item = this.history.step(dir, (target) => source.bridge.list(source.leaf, target) !== null);
      if (item) void this.visit(source, item, false);
      else this.render(true);
    };
    this.button(nav, "chevron-left", "Back", () => go("back"), !this.history.canBack);
    this.button(nav, "chevron-right", "Forward", () => go("forward"), !this.history.canForward);
    const rows = browser.createDiv({ cls: "fjg-vcca-rows" });
    for (const entry of entries) {
      if (!(entry instanceof TFolder || entry instanceof TFile)) continue;
      const row = this.button(rows, entry instanceof TFolder ? "folder" : "file-text", entry.name, () => {
        if (!this.live(source)) return;
        if (entry instanceof TFolder) void this.visit(source, entry);
        else void this.plugin.previewResult(source, entry.path, true).then((ok) => {
          if (ok) this.dismiss?.();
          else { new Notice("That file is no longer available in Vault Control Center."); this.render(true); }
        });
      });
      row.title = entry.path;
      if (entry === selection?.file) row.setAttribute("aria-current", "true");
    }
    if (!entries.length) rows.createEl("small", { text: "This folder has no available files or folders." });
  }
}
