import { type HomepagePreviewSource, HomepageController, SavedHomepageView, SAVED_HOMEPAGE_VIEW } from "./saved-homepage-ui";
import { COMPANION_CONTEXT_EVENT, COMPANION_PLUGIN_ID, type CompanionQuickActions, type VaultCompanionBridge } from "./companion-contract";
import { Notice, Platform, Plugin, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { isExcludedPath, isSensitivePath, normalizeVaultPath } from "./data";
import {
  ReusableFileLeafController,
  type ReusableFileLeafOpenResult,
} from "./reusable-file-leaf";
import { launchTalkToVault, type TalkToVaultSelection } from "./talk-to-vault";
import { VaultControlCenterSettingTab } from "./settings";
import { applyDashboardTheme, clearDashboardTheme, normalizeDarkPalette } from "./theme";
import { DASHBOARD_VIEW_TYPE, DEFAULT_SETTINGS, type DashboardSettings, type DarkPalette } from "./types";
import { VaultControlCenterView } from "./view";
import { desktopMailCacheBridge } from "./mail-cache-bridge";
import { createRemoteMailClient, createRemoteMailRelay, isRemoteMailPath, parseHostState, type HostState } from "./mail-cache-remote";
import { makeRemoteMailVaultStore } from "./mail-cache-remote-vault";

const MOBILE_MAIL_HOST_KEY = "vault-control-center:mobile-mail-host:v1";

import { FileReviewStore, affectsFileReview, getLiveReviewFile, type ReviewRow } from "./file-review";

type CommandHost = {
  commands?: {
    executeCommandById?: (id: string) => boolean;
    commands?: Record<string, unknown>;
  };
  plugins?: {
    getPlugin?: (id: string) => Partial<CompanionQuickActions> & { openVaultVoice?: (selection: TalkToVaultSelection) => void; openVaultVoiceSidebar?: (reveal?: boolean) => Promise<boolean>; openFolderVoice?: (selection: TalkToVaultSelection) => boolean; openFolderNavigatorAtPath?: (path: string, preview: (path: string) => Promise<void>) => boolean } | null;
  };
};

type AppWithViewRegistry = {
  viewRegistry?: {
    getTypeByExtension?: (extension: string) => string | null | undefined;
  };
};

export type InteractiveHtmlOpenResult = ReusableFileLeafOpenResult | "fallback";

export default class VaultControlCenterPlugin extends Plugin {
  private companionView(leaf: WorkspaceLeaf): VaultControlCenterView | null {
    return this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE).includes(leaf) &&
      leaf.view instanceof VaultControlCenterView ? leaf.view : null;
  }

  readonly companionBridge: VaultCompanionBridge = {
    version: 1,
    home: (leaf) => this.openDashboardHome(leaf),
    open: (origin) => this.openCompanionDashboard(origin),
    shortcut: async (leaf, action, selection) => {
      const view = this.companionView(leaf);
      if (!view) throw new Error("Dashboard unavailable");
      await view.runCompanionShortcut(action, selection);
    },
    context: (leaf) => this.companionView(leaf)?.companionSelection() ?? null,
    list: (leaf, folder) => {
      const view = this.companionView(leaf);
      if (!view?.companionEntryIsLive(folder)) return null;
      return folder.children.filter((entry) => view.companionEntryIsLive(entry))
        .sort((a, b) => Number(b instanceof TFolder) - Number(a instanceof TFolder) ||
          a.name.localeCompare(b.name, undefined, { numeric: true }) || a.path.localeCompare(b.path));
    },
    parent: (leaf, entry) => {
      const view = this.companionView(leaf);
      return view?.companionEntryIsLive(entry) && entry.parent &&
        view.companionEntryIsLive(entry.parent) ? entry.parent : null;
    },
    reveal: async (leaf, folder) => this.companionView(leaf)?.companionReveal(folder) ?? false,
    preview: async (leaf, file) => this.companionView(leaf)?.companionPreview(file) ?? false,
    previewFromNavigator: async (leaf, file) => this.companionView(leaf)?.companionPreviewFromNavigator(file) ?? false,
    previewFromCompanion: async (leaf, file) => this.companionView(leaf)?.companionPreviewFromSidebar(file) ?? false,
    folderAction: async (leaf, folder, action) => {
      const view = this.companionView(leaf);
      if (view) await view.companionFolderAction(folder, action);
    },
  };

  private get quickActionsProvider(): CompanionQuickActions | null {
    const candidate = (this.app as unknown as CommandHost).plugins?.getPlugin?.(COMPANION_PLUGIN_ID);
    return candidate?.quickActionsAvailable && typeof candidate.openQuickActions === "function"
      ? candidate as CompanionQuickActions : null;
  }

  get hasQuickActions(): boolean { return this.quickActionsProvider !== null; }

  openQuickActions(leaf: WorkspaceLeaf, trigger: HTMLElement): void {
    const provider = this.quickActionsProvider;
    if (provider?.openFolderSidebar) void provider.openFolderSidebar(leaf);
    else if (provider) provider.openQuickActions(leaf, trigger);
    else new Notice("Enable or update FJG Vault Center Companion to use Quick Actions.");
  }

  notifyCompanion(leaf: WorkspaceLeaf): void {
    this.app.workspace.trigger(COMPANION_CONTEXT_EVENT, leaf);
  }

  homepages!: HomepageController;
  fileReview!: FileReviewStore;
  settings: DashboardSettings = structuredClone(DEFAULT_SETTINGS);
  private refreshTimer: number | null = null;
  private reusableFileLeafController: ReusableFileLeafController | null = null;
  private mailRelay?: ReturnType<typeof createRemoteMailRelay>;

  get mobileMailHostAvailable(): boolean { return Platform.isDesktopApp && Platform.isMacOS; }

  private get mobileMailHostState(): HostState | null {
    try { return parseHostState(this.app.loadLocalStorage(MOBILE_MAIL_HOST_KEY)); }
    catch { return null; }
  }

  get mobileMailHostEnabled(): boolean { return this.mobileMailHostState !== null; }

  enableMobileMailHost(enabled: boolean): boolean {
    if (!this.mobileMailHostAvailable) return false;
    try {
      const previous = this.mobileMailHostState;
      this.app.saveLocalStorage(MOBILE_MAIL_HOST_KEY, enabled
        ? (previous ?? { host: globalThis.crypto.randomUUID().toLowerCase(), active: null })
        : null);
      if (enabled !== this.mobileMailHostEnabled) return false;
      if (enabled) void this.mailRelay?.tick();
      else if (previous) void this.mailRelay?.revoke(previous.host);
      return true;
    } catch { return false; }
  }

  mobileMailClient(): ReturnType<typeof createRemoteMailClient> | null {
    return Platform.isMobile ? createRemoteMailClient(makeRemoteMailVaultStore(this.app.vault)) : null;
  }

  private startMobileMailRelay(): void {
    const transport = desktopMailCacheBridge(this.mobileMailHostAvailable);
    if (!transport) return;
    const relay = createRemoteMailRelay({
      transport,
      store: makeRemoteMailVaultStore(this.app.vault),
      state: () => this.mobileMailHostState,
      save: (state) => {
        this.app.saveLocalStorage(MOBILE_MAIL_HOST_KEY, state);
        const readBack = this.mobileMailHostState;
        if (JSON.stringify(readBack) !== JSON.stringify(state)) throw new Error("Could not persist mail request receipt");
      },
    });
    this.mailRelay = relay;
    const tick = () => void relay.tick();
    const onControlNote = (file: { path: string }) => { if (isRemoteMailPath(file.path)) tick(); };
    this.registerEvent(this.app.vault.on("create", onControlNote));
    this.registerEvent(this.app.vault.on("modify", onControlNote));
    this.registerInterval(window.setInterval(tick, 5_000));
    tick();
  }

  async onload(): Promise<void> {
    await this.loadSettings();
    this.fileReview = new FileReviewStore(this.app);
    this.homepages = new HomepageController(this);
    this.registerView(SAVED_HOMEPAGE_VIEW, leaf => new SavedHomepageView(leaf, this.homepages));
    this.registerObsidianProtocolHandler("vcc-homepage", params => void this.homepages.protocol(params));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => this.homepages.store.recordRename(file.path, oldPath)));
    this.addCommand({id:"refresh-saved-folder-homepage", name:"Refresh saved folder homepage", checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(SavedHomepageView);
      const dashboard = this.app.workspace.getActiveViewOfType(VaultControlCenterView);
      const path = dashboard?.homepageFolderPath();
      if (!view?.page && !path) return false;
      if (!checking) void (async () => {
        try {
          const loaded = view?.page ? await this.homepages.store.read(view.page) : await this.homepages.store.find(path!);
          if (loaded) await this.homepages.refresh(loaded);
          else new Notice("No saved homepage here yet. Choose Create homepage in the folder overview.");
        } catch (e) { new Notice(e instanceof Error ? e.message : "Could not refresh the homepage."); }
      })();
      return true;
    }});
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (file instanceof TFile && file.extension === "html") menu.addItem(item => item.setTitle("Open saved VCC homepage").setIcon("house").onClick(() => void this.homepages.open(file.path)));
    }));
    this.applyTheme();

    this.registerView(
      DASHBOARD_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new VaultControlCenterView(leaf, this)
    );

    this.addRibbonIcon("layout-dashboard", "Open Vault Control Center", () => {
      void this.openDashboard();
    });

    this.addCommand({
      id: "open-vault-control-center",
      name: "Open dashboard",
      callback: () => void this.openDashboard(),
    });
    this.addCommand({
      id: "talk-to-vault-right-sidebar",
      name: "Talk to Vault (right sidebar)",
      callback: () => void this.openTalkToVaultSidebar(),
    });
    this.addCommand({
      id: "refresh-vault-control-center",
      name: "Refresh dashboard data",
      callback: () => void this.refreshDashboardViews(true),
    });
    this.addCommand({
      id: "copy-current-folder-path",
      name: "Copy current dashboard folder relative path",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(VaultControlCenterView);
        if (!view?.canCopyCurrentFolderPath()) return false;
        if (!checking) void view.copyCurrentFolderPath();
        return true;
      },
    });

    this.addSettingTab(new VaultControlCenterSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      this.startMobileMailRelay();
      const updateReview = (file: { path: string }, oldPath?: string) => {
        if (isRemoteMailPath(file.path) && (!oldPath || isRemoteMailPath(oldPath))) return;
        this.scheduleRefresh();
        if (!affectsFileReview(file.path) && !(oldPath && affectsFileReview(oldPath))) return;
        // Includes file and folder events; repaint only after the inventory is current.
        void this.fileReview.refresh().then(() => {
          for (const leaf of this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)) {
            if (leaf.view instanceof VaultControlCenterView) leaf.view.refreshFileReview();
          }
        }).catch(() => undefined);
      };
      const schedule = () => this.scheduleRefresh();
      this.registerEvent(this.app.vault.on("create", updateReview));
      this.registerEvent(this.app.vault.on("modify", (file) => { if (!isRemoteMailPath(file.path)) schedule(); }));
      this.registerEvent(this.app.vault.on("delete", updateReview));
      this.registerEvent(this.app.vault.on("rename", updateReview));
      this.registerEvent(this.app.workspace.on("file-open", () => schedule()));
    });
  }

  onunload(): void {
    this.homepages?.dispose();
    this.mailRelay?.stop();
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.reusableFileLeafController?.reset();
    this.reusableFileLeafController = null;
    clearDashboardTheme();
  }

  async loadSettings(): Promise<void> {
    const raw = await this.loadData();
    const saved = isRecord(raw) ? raw : {};
    const aiFolders = isRecord(saved.aiFolders) ? saved.aiFolders : {};
    const clipboardTemplates = isRecord(saved.clipboardTemplates)
      ? saved.clipboardTemplates
      : {};
    const savedSchemaVersion = finiteInteger(saved.schemaVersion, 0);
    const taskboardSecretId = stringSetting(saved.taskboardSecretId, "");
    const remoteAutomationSecretId = stringSetting(saved.remoteAutomationSecretId, "");
    this.settings = {
      schemaVersion: DEFAULT_SETTINGS.schemaVersion,
      theme: saved.theme === "light" ? "light" : "dark",
      darkPalette: normalizeDarkPalette(saved.darkPalette),
      applyShellTheme: booleanSetting(saved.applyShellTheme, DEFAULT_SETTINGS.applyShellTheme),
      glassHomeCards: booleanSetting(saved.glassHomeCards, DEFAULT_SETTINGS.glassHomeCards),
      areasFolder: stringSetting(saved.areasFolder, DEFAULT_SETTINGS.areasFolder),
      programsFolder: stringSetting(saved.programsFolder, DEFAULT_SETTINGS.programsFolder),
      contactListPath: stringSetting(saved.contactListPath, DEFAULT_SETTINGS.contactListPath),
      peopleFolder: stringSetting(saved.peopleFolder, DEFAULT_SETTINGS.peopleFolder),
      tasksFilePath: stringSetting(saved.tasksFilePath, DEFAULT_SETTINGS.tasksFilePath),
      htmlRoots: stringArraySetting(saved.htmlRoots, DEFAULT_SETTINGS.htmlRoots),
      htmlHomePages: stringArraySettingAllowEmpty(
        saved.htmlHomePages,
        DEFAULT_SETTINGS.htmlHomePages
      ),
      htmlThumbnailFolder: stringSetting(
        saved.htmlThumbnailFolder,
        DEFAULT_SETTINGS.htmlThumbnailFolder
      ),
      aiFolders: {
        emailQueue: stringSetting(
          aiFolders.emailQueue,
          DEFAULT_SETTINGS.aiFolders.emailQueue
        ),
        formattedNotes: stringSetting(
          aiFolders.formattedNotes,
          DEFAULT_SETTINGS.aiFolders.formattedNotes
        ),
        ownerInbox: stringSetting(aiFolders.ownerInbox, DEFAULT_SETTINGS.aiFolders.ownerInbox),
        teamInbox: stringSetting(aiFolders.teamInbox, DEFAULT_SETTINGS.aiFolders.teamInbox),
      },
      recentRoots: stringArraySetting(saved.recentRoots, DEFAULT_SETTINGS.recentRoots),
      reuseTaskCaptureConnection: booleanSetting(
        saved.reuseTaskCaptureConnection,
        DEFAULT_SETTINGS.reuseTaskCaptureConnection
      ),
      enableRemoteTaskboard:
        savedSchemaVersion < 3 && !taskboardSecretId
          ? false
          : booleanSetting(saved.enableRemoteTaskboard, DEFAULT_SETTINGS.enableRemoteTaskboard),
      taskboardUrl: stringSetting(saved.taskboardUrl, DEFAULT_SETTINGS.taskboardUrl),
      taskboardSecretId,
      remoteAutomationEnabled: booleanSetting(
        saved.remoteAutomationEnabled,
        DEFAULT_SETTINGS.remoteAutomationEnabled
      ),
      remoteAutomationUrl: stringSetting(
        saved.remoteAutomationUrl,
        DEFAULT_SETTINGS.remoteAutomationUrl
      ),
      remoteAutomationSecretId,
      clipboardTemplates: {
        meetingFollowUp: stringSetting(
          clipboardTemplates.meetingFollowUp,
          DEFAULT_SETTINGS.clipboardTemplates.meetingFollowUp
        ),
        programUpdate: stringSetting(
          clipboardTemplates.programUpdate,
          DEFAULT_SETTINGS.clipboardTemplates.programUpdate
        ),
        emailHandoff: stringSetting(
          clipboardTemplates.emailHandoff,
          DEFAULT_SETTINGS.clipboardTemplates.emailHandoff
        ),
      },
    };

    if (
      savedSchemaVersion < DEFAULT_SETTINGS.schemaVersion ||
      !Array.isArray(saved.htmlHomePages)
    ) {
      await this.saveData(this.settings);
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async setGlassHomeCards(enabled: boolean): Promise<void> {
    this.settings.glassHomeCards = enabled;
    for (const leaf of this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)) {
      if (leaf.view instanceof VaultControlCenterView) leaf.view.syncHomeCardStyle();
    }
    await this.saveSettings();
  }

  async onExternalSettingsChange(): Promise<void> {
    await this.loadSettings();
    this.applyTheme();
    await this.refreshDashboardViews(false);
  }

  async setDarkPalette(palette: DarkPalette): Promise<void> {
    const next = normalizeDarkPalette(palette);
    if (this.settings.darkPalette === next) return;
    this.settings.darkPalette = next;
    this.applyTheme();
    await this.saveSettings();
  }

  applyTheme(): void {
    applyDashboardTheme(this.settings);
    for (const leaf of this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)) {
      if (leaf.view instanceof VaultControlCenterView) leaf.view.syncAppearance();
    }
  }

  scheduleRefresh(): void {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refreshDashboardViews(false);
    }, 600);
  }

  async refreshDashboardViews(showNotice: boolean): Promise<void> {
    const leaves = this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE);
    await Promise.all(
      leaves.map(async (leaf) => {
        if (leaf.view instanceof VaultControlCenterView) await leaf.view.refreshWhenVisible(showNotice);
      })
    );
    if (showNotice) new Notice("Vault Control Center refreshed.");
  }

  async openDashboard(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)[0];
    if (existing) {
      await this.app.workspace.revealLeaf(existing);
      return;
    }

    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: DASHBOARD_VIEW_TYPE, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  async previewHomepageFile(file: TFile, source: HomepagePreviewSource): Promise<boolean> {
    const path = file.path;
    const leaf = await this.openCompanionDashboard(source.origin);
    // Revealing a deferred dashboard may yield while a sync moves or replaces a file.
    if (!leaf || file.path !== path || this.app.vault.getAbstractFileByPath(path) !== file) return false;
    if (this.app.workspace.activeLeaf !== leaf) this.app.workspace.setActiveLeaf(leaf, { focus: true });
    return this.companionView(leaf)?.previewHomepageFile(file, source) ?? false;
  }

  private async openCompanionDashboard(origin?: WorkspaceLeaf): Promise<WorkspaceLeaf | null> {
    const leaves = this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE);
    let leaf = origin && leaves.includes(origin) ? origin : leaves[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({type:DASHBOARD_VIEW_TYPE,active:true});
    }
    await this.app.workspace.revealLeaf(leaf);
    return this.companionView(leaf) ? leaf : null;
  }

  private async openDashboardHome(origin?: WorkspaceLeaf): Promise<void> {
    const leaves = this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE);
    let leaf = (origin && leaves.includes(origin) ? origin : null) ?? leaves[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: DASHBOARD_VIEW_TYPE, active: true });
    }
    if (leaf.view instanceof VaultControlCenterView) await leaf.view.goHome();
    await this.app.workspace.revealLeaf(leaf);
  }

  async openTalkToVaultSidebar(): Promise<void> {
    const provider = (this.app as unknown as CommandHost).plugins?.getPlugin?.("fjg-file-focus-duo");
    if (typeof provider?.openVaultVoiceSidebar !== "function") {
      new Notice("Update and enable FJG File Focus Duo 0.1.44 or later for right-sidebar chat.");
      return;
    }
    await provider.openVaultVoiceSidebar();
  }

  openTalkToFolder(origin: WorkspaceLeaf, path: string): void {
    const view = this.companionView(origin);
    const folder = path && this.app.vault.getFolderByPath(path);
    if (!view || !folder || !view.companionEntryIsLive(folder)) {
      new Notice("Choose an available folder to use Talk to Folder.");
      return;
    }
    const allowSource = (candidate: string): boolean => {
      if (folder.path !== path || this.app.vault.getFolderByPath(path) !== folder || !candidate.startsWith(path + "/")) return false;
      if (candidate.endsWith("/_folder-home-summary.json")) return false;
      const file = this.app.vault.getAbstractFileByPath(candidate);
      return file instanceof TFile && view.companionEntryIsLive(file);
    };
    this.openTalkToVault(origin, { folder: path, note: "", folderScope: path, allowSource });
  }

  openTalkToVault(origin: WorkspaceLeaf, selection: TalkToVaultSelection = { folder: "", note: "" }): void {
    const host = this.app as unknown as CommandHost;
    const outcome = launchTalkToVault(this.app.workspace, origin, {
      selection: {
        ...selection,
        previewResult: async (path) => {
          if (selection.allowSource && !selection.allowSource(path)) return false;
          const file = this.app.vault.getAbstractFileByPath(path);
          // Hosted chat results should follow the same exact-folder route as Folder Navigator.
          return file instanceof TFile && (await this.companionBridge.previewFromNavigator?.(origin, file) ?? false);
        },
      },
      mobile: Platform.isMobile,
      entryPoint: ({ pluginId }) => {
        const provider = host.plugins?.getPlugin?.(pluginId);
        if (selection.folderScope !== undefined) {
          return typeof provider?.openFolderVoice === "function" ? provider.openFolderVoice.bind(provider) : undefined;
        }
        return typeof provider?.openVaultVoice === "function" ? provider.openVaultVoice.bind(provider) : undefined;
      },
      execute: (id) => host.commands?.executeCommandById?.(id) ?? false,
    });
    if (outcome.outcome === "unavailable") {
      new Notice(selection.folderScope !== undefined
        ? "Talk to Folder requires enabled FJG File Focus Duo 0.1.43 or later."
        : "To use Talk to Vault, enable FJG File Focus Duo or FJG Objective Manager in Community plugins.");
    } else if (outcome.outcome === "failed") {
      new Notice(selection.folderScope !== undefined ? "Talk to Folder could not open. Its search scope was not widened."
        : "Talk to Vault could not open. Try opening it directly from its provider plugin.");
    }
  }

  browseFileFolder(origin: WorkspaceLeaf, path: string): void {
    const view = this.companionView(origin);
    if (!view) return;
    const file = this.app.vault.getAbstractFileByPath(path);
    const folder = file instanceof TFile ? file.parent : null;
    if (!file || !folder || !view.companionEntryIsLive(file) || !view.companionEntryIsLive(folder)) {
      new Notice("That file is not available from the dashboard.");
      return;
    }
    const navigator = (this.app as unknown as CommandHost).plugins?.getPlugin?.("fjg-note-navigator-toolbar");
    if (!navigator?.openFolderNavigatorAtPath) {
      new Notice("Enable or update FJG Note Navigator Toolbar to browse this file’s folder.");
      return;
    }
    try {
      const opened = navigator.openFolderNavigatorAtPath(folder.path, async (selectedPath) => {
        const selected = this.app.vault.getAbstractFileByPath(selectedPath);
        if (!(selected instanceof TFile) || !await this.companionBridge.previewFromNavigator?.(origin, selected)) {
          new Notice("That file is not available from the dashboard.");
        }
      });
      if (!opened) new Notice("That folder is no longer available.");
    } catch {
      new Notice("Folder Navigator could not open this folder.");
    }
  }

  executeCapture(commandId: string, label: string): void {
    try {
      const host = this.app as unknown as CommandHost;
      const ran = host.commands?.executeCommandById?.(commandId) ?? false;
      if (!ran) new Notice(`${label} is not enabled.`);
    } catch {
      new Notice(`${label} could not be opened.`);
    }
  }

  async openReviewFileInTab(row: ReviewRow): Promise<void> {
    const file = getLiveReviewFile(this.app, row);
    if (!file) {
      new Notice("That file moved or is no longer available. Refresh File review.");
      await this.fileReview.refresh();
      return;
    }
    try {
      await this.reusableFileLeaf().openFile(file);
    } catch {
      new Notice("That file could not be opened in an Obsidian tab.");
    }
  }

  async openVaultFileInTab(path: string): Promise<void> {
    const normalizedPath = normalizeVaultPath(path);
    if (
      !normalizedPath ||
      isExcludedPath(normalizedPath) ||
      isSensitivePath(normalizedPath)
    ) {
      new Notice("That file is not available from the dashboard.");
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(normalizedPath);
    if (!(file instanceof TFile)) {
      new Notice("That file is no longer available.");
      return;
    }
    try {
      await this.reusableFileLeaf().openFile(file);
    } catch {
      new Notice("That file could not be opened in an Obsidian tab.");
    }
  }

  async openHtmlFileInteractively(path: string): Promise<InteractiveHtmlOpenResult> {
    if (!Platform.isDesktopApp) return "fallback";

    const normalizedPath = normalizeVaultPath(path);
    if (
      !normalizedPath ||
      isExcludedPath(normalizedPath) ||
      isSensitivePath(normalizedPath)
    ) {
      return "fallback";
    }
    const file = this.app.vault.getAbstractFileByPath(normalizedPath);
    if (!(file instanceof TFile) || !/^html?$/i.test(file.extension)) {
      return "fallback";
    }

    const registeredViewType = registeredViewTypeForExtension(
      this.app,
      file.extension
    );
    if (!registeredViewType) return "fallback";

    return this.reusableFileLeaf().openFile(file, {
      expectedViewType: registeredViewType,
    });
  }

  private reusableFileLeaf(): ReusableFileLeafController {
    this.reusableFileLeafController ??= new ReusableFileLeafController(
      this.app.workspace
    );
    return this.reusableFileLeafController;
  }
}

function registeredViewTypeForExtension(app: unknown, extension: string): string {
  try {
    const registry = (app as AppWithViewRegistry).viewRegistry;
    const viewType = registry?.getTypeByExtension?.(
      extension.trim().toLocaleLowerCase()
    );
    return typeof viewType === "string" ? viewType.trim() : "";
  } catch {
    return "";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringSetting(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function finiteInteger(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : fallback;
}

function stringArraySetting(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const strings = value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return strings.length ? strings : [...fallback];
}

function stringArraySettingAllowEmpty(
  value: unknown,
  fallback: readonly string[]
): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
}
