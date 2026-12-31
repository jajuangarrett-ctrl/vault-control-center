import { HOME_LIMIT, HOME_MARKER } from './saved-homepage';
import type { HomepagePreviewSource } from "./saved-homepage-ui";
import { mountGlobalSearch } from "./global-search";
import { bindEditorKeyboardSwipe, hideEmbeddedEditorKeyboard } from "./mobile-editor-keyboard";
import { buildFolderMarkdownIndex, renderLiveFolderOverview, type FolderFocusSession } from "./live-folder-overview";
import { isSystemAbsolutePath } from "./folder-path-copy";
import { CopyFilePathModal } from "./copy-file-path-modal";
import { NewNoteModal } from "./new-note-modal";
import { NewFolderModal } from "./new-folder-modal";
import { FileTrashModal } from "./file-trash-modal";
import { newFolderName } from "./new-folder-name";
import { newMarkdownFilename } from "./new-note-name";
import { folderHomeNotePath, parseFolderHome } from "./folder-home";
import { bindFileFolderGesture, takeFileFolderGesture } from "./file-folder-gesture";
import type { TAbstractFile } from "obsidian";
import { COMPANION_AVAILABILITY_EVENT, type CompanionSelection, type CompanionShortcut, type CompanionFolderAction } from "./companion-contract";
import { confirmsPreviewTaskBatch, previewTaskOffsets, togglePreviewTask } from "./preview-checkbox";
import { createControlButton, createPanel } from "./dom";
import { mountCaptureToday } from "./capture-today";
import { captureObjectBridge, mountCaptureObject, type CaptureObjectOptions } from "./capture-object";
import { bindNavigationTap } from "./mobile-tab-tap";
import { filterReviewRows, getLiveReviewFile, nextReviewPath, reviewInbox, type ReviewRow } from "./file-review";
import { isMobileHtmlPath, renderMobileHtml, resolveVaultOpenUri, usesMobileHtmlViewer, MOBILE_HTML_BUILD } from "./mobile-html";
import {
  Component,
  ItemView,
  MarkdownRenderer,
  MarkdownView,
  Notice,
  Platform,
  TFile,
  TFolder,
  Vault,
  getFrontMatterInfo,
  parseLinktext,
  type ViewStateResult,
  type WorkspaceLeaf,
} from "obsidian";
import {
  buildDashboardData,
  isExcludedPath,
  isOfficeLockFile,
  isSensitivePath,
  normalizeFileTitle,
  normalizeVaultPath,
  pathIsWithin,
  type AiFolderKey,
  type DashboardBookmark,
  type DashboardData,
  type DashboardFileCategory,
  type DashboardFileItem,
} from "./data";
import {
  buildHtmlGallerySnapshot,
  generateHtmlThumbnails,
} from "./html-gallery";
import { emptyCatalog, HtmlViewerCatalogFeed, readLocalCatalogThumbnail } from "./html-viewer-catalog";
import { desktopMailCacheBridge } from "./mail-cache-bridge";
import { FileReviewFolderModal } from "./file-review-modal";
import { createButton, createIcon } from "./dom";
import type VaultControlCenterPlugin from "./plugin";
import { resolveProgramFolderPath } from "./program-navigation";
import {
  PREVIEW_TEXT_SIZE_LIMIT,
  classifyPreviewKind,
  mergePreviewHistory,
  parseInternalLinkTarget,
  type PreviewKind,
} from "./preview";
import {
  NativeMarkdownEditorSession,
  type EmbeddedMarkdownView,
} from "./native-markdown-editor";
import {
  copyText,
  renderFileReview,
  renderFileList,
  renderRoute,
  renderNewNoteButton,
  renderNewFolderButton,
  resetTemplateValue,
  type BookmarkFilter,
  type DashboardRenderContext,
  type DashboardRenderState,
  type FolderContentsTab,
  type RecentFilter,
} from "./renderers";
import { fetchTaskboardSnapshot, type TaskboardSnapshot } from "./taskboard";
import { buildVaultFolderListing, resolveVaultBrowserFolder } from "./vault-browser";
import { oppositeTheme } from "./theme";
import {
  DASHBOARD_VIEW_TYPE,
  DARK_PALETTES,
  type DarkPalette,
  ROUTES,
  ROUTE_DEFINITIONS,
  type ClipboardTemplateId,
  type DashboardRoute,
  type DashboardTheme,
} from "./types";

interface PersistedViewState {
  route?: unknown;
  selectedAreaPath?: unknown;
  selectedAreaFolderPath?: unknown;
  selectedProgramPath?: unknown;
  selectedProgramFolderPath?: unknown;
  selectedTaskFolderPath?: unknown;
  selectedTaskSubfolderPath?: unknown;
  allFilesFolderPath?: unknown;
  selectedAiQueue?: unknown;
  recentFilter?: unknown;
  bookmarkFilter?: unknown;
  folderListCollapsed?: unknown;
  previewPath?: unknown;
  previewDashboardHidden?: unknown;
  previewHistory?: unknown;
}

type AppWithSettings = {
  setting?: {
    open?: () => void;
    openTabById?: (id: string) => void;
  };
};

const AI_QUEUE_KEYS: AiFolderKey[] = ["emailQueue", "formattedNotes", "ownerInbox", "teamInbox"];
const RECENT_FILTERS: RecentFilter[] = ["all", "programs", "ai", "people", "tasks", "areas", "vault"];
const BOOKMARK_FILTERS: BookmarkFilter[] = ["all", "file", "folder", "url"];
const TASKBOARD_CACHE_TTL_MS = 5 * 60 * 1000;
let dashboardViewSequence = 0;

interface PreviewOpenOptions {
  homepage?: HomepagePreviewSource;
  focus?: boolean;
  recordHistory?: boolean;
  htmlOpenRequestId?: number;
  markdownMode?: MarkdownPaneMode;
  navigation?: "follow-link" | "back";
}

interface PreviewCloseOptions {
  restoreFocus?: boolean;
}

type MarkdownPaneMode = "preview" | "edit";

function isProgramOverview(file: TFile): boolean {
  return /^02 Programs\/(?:Basic-Needs\/Basic-Needs|CalWORKs\/CalWORKs)\.md$/i.test(file.path);
}

class DashboardMarkdownView extends MarkdownView implements EmbeddedMarkdownView {
  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.containerEl.addClass("fjg-vcc-native-markdown-view");
  }

  async openIn(parent: HTMLElement): Promise<void> {
    parent.appendChild(this.containerEl);
    this.load();
    await this.onOpen();
  }

  async closeEmbedded(): Promise<void> {
    this.containerEl.detach();
    this.unload();
    await this.onClose();
  }
}

export class VaultControlCenterView extends ItemView {
  navigation = false;
  private route: DashboardRoute = "home";
  private allFilesFolderPath = "";
  private allFilesQuery = "";
  private folderHomeBrowseKey = "";
  private liveSections = new Map<string, Set<string>>();
  private folderFocusByOverview = new Map<string, FolderFocusSession>();
  private liveReturn?: { key: string; host: number; region: number };
  private data: DashboardData | null = null;
  private taskboard: TaskboardSnapshot = {
    status: "disabled",
    totalCount: 0,
    openCount: 0,
    buckets: {},
    items: [],
    updatedAt: "",
    sourceUrl: "",
    error: "",
  };
  private htmlCatalog = emptyCatalog("loading");
  private readonly htmlCatalogFeed: HtmlViewerCatalogFeed;
  private htmlCatalogPage = 0;
  private disposeRoute?: () => void;
  private captureContext = "";
  private htmlThumbnailsGenerating = false;
  private fileReviewRefreshing = false;
  private reviewOrder: string[] = [];
  private reviewAnchor = "";
  private reviewFilters = { query: "", folder: "" };
  private renderState: DashboardRenderState = {
    query: "",
    selectedAreaPath: "",
    selectedAreaFolderPath: "",
    selectedProgramPath: "",
    selectedProgramFolderPath: "",
    selectedTaskFolderPath: "",
    selectedTaskSubfolderPath: "",
    selectedAiQueue: "emailQueue",
    recentFilter: "all",
    bookmarkFilter: "all",
  };
  private rootEl: HTMLElement | null = null;
  private routeTabsEl: HTMLElement | null = null;
  private contentFrameEl: HTMLElement | null = null;
  private contentRegionEl: HTMLElement | null = null;
  private previewPaneEl: HTMLElement | null = null;
  private mobileDockEl: HTMLElement | null = null;
  private searchInputEl: HTMLInputElement | null = null;
  private activePreviewFile: TFile | null = null;
  private pendingPreviewPath = "";
  private previewReturnFocusEl: HTMLElement | null = null;
  private previewComponent: Component | null = null;
  private markdownPreview: { file: TFile; path: string; body: HTMLElement; source: string } | null = null;
  private readonly nativeMarkdownEditor: NativeMarkdownEditorSession;
  private markdownPaneMode: MarkdownPaneMode = "preview";
  private previewBrowserCollapsed = true;
  private homeHeaderHidden = true;
  private previewDashboardHidden = false;
  private folderRailCollapsed = true;
  private folderContentsChoice: { path: string; tab: FolderContentsTab } | null = null;
  private previewRequestId = 0;
  private readonly previewTaskWrites = new Map<string, Promise<void>>();
  private previewMoveFile: TFile | null = null;
  private htmlOpenRequestId = 0;
  private previewHistory: string[] = [];
  private previewHomepage?: HomepagePreviewSource;
  private previewBackStack: Array<{ file: TFile; scrollTop: number }> = [];
  private previewResizeObserver: ResizeObserver | null = null;
  private templateSaveTimer: number | null = null;
  private refreshPromise: Promise<void> | null = null;
  private refreshQueued = false;
  private refreshQueuedForce = false;
  private backgroundRefreshPending = false;
  private taskboardFetchedAt = 0;
  private taskboardSettingsKey = "";
  private readonly browserRegionId = `fjg-vcc-browser-${++dashboardViewSequence}`;
  private readonly folderRailId = `fjg-vcc-folder-rail-${dashboardViewSequence}`;

  constructor(leaf: WorkspaceLeaf, readonly plugin: VaultControlCenterPlugin) {
    super(leaf);
    this.htmlCatalogFeed = new HtmlViewerCatalogFeed(this.app, (catalog) => {
      this.htmlCatalog = catalog;
      if (this.route === "html") this.renderContent();
    });
    this.nativeMarkdownEditor = new NativeMarkdownEditorSession(
      () => new DashboardMarkdownView(leaf)
    );
  }

  getViewType(): string {
    return DASHBOARD_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Vault Control Center";
  }

  getIcon(): string {
    return "layout-dashboard";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("fjg-vcc-host");
    this.captureContext = this.app.workspace.getActiveFile()?.path ?? "";
    this.renderShell();
    this.syncHtmlCatalog();
    this.registerEvent(this.app.workspace.on("file-open", (file) => {
      if (!file || this.captureContext === file.path) return;
      this.captureContext = file.path;
      if (this.route === "home" && this.data && this.contentEl.isShown()) this.renderContent();
    }));
    const ownerDocument = this.contentEl.ownerDocument;
    this.registerDomEvent(ownerDocument, "keydown", (event: KeyboardEvent) => this.handleKeyboard(event));
    if (this.pendingPreviewPath) {
      void this.openPreview(this.pendingPreviewPath, { focus: false, recordHistory: false });
    }
    const syncQuickActions = () => {
      for (const button of Array.from(this.contentEl.querySelectorAll<HTMLButtonElement>(".fjg-vcc-quick-actions"))) {
        button.hidden = !this.plugin.hasQuickActions;
      }
    };
    this.registerEvent(this.app.workspace.on(COMPANION_AVAILABILITY_EVENT as "layout-change", syncQuickActions));
    this.app.workspace.onLayoutReady(syncQuickActions);
    const refreshWhenShown = () => {
      if (this.route === "html") this.htmlCatalogFeed.reconcile();
      if (this.backgroundRefreshPending && this.contentEl.isShown()) void this.refreshWhenVisible();
    };
    this.registerEvent(this.app.workspace.on("active-leaf-change", refreshWhenShown));
    this.registerEvent(this.app.workspace.on("layout-change", refreshWhenShown));
    await this.refreshWhenVisible();
  }

  async onClose(): Promise<void> {
    this.disposeGlobalSearch?.();
    this.disposeGlobalSearch = undefined;
    this.htmlCatalogFeed.stop();
    this.disposeRoute?.();
    this.disposeRoute = undefined;
    this.backgroundRefreshPending = false;
    if (this.templateSaveTimer !== null) {
      window.clearTimeout(this.templateSaveTimer);
      this.templateSaveTimer = null;
      await this.plugin.saveSettings();
    }
    this.htmlOpenRequestId += 1;
    this.previewRequestId += 1;
    this.disposePreviewComponent();
    await this.nativeMarkdownEditor.dispose();
    this.previewResizeObserver?.disconnect();
    this.previewResizeObserver = null;
    this.contentEl.empty();
    this.contentEl.removeClass("fjg-vcc-mobile-split");
    this.rootEl = null;
    this.contentFrameEl = null;
    this.contentRegionEl = null;
    this.previewPaneEl = null;
    this.routeTabsEl = null;
    this.mobileDockEl = null;
    this.searchInputEl = null;
    this.previewReturnFocusEl = null;
    this.previewHomepage = undefined;
    this.activePreviewFile = null;
    this.markdownPaneMode = "preview";
    this.previewBrowserCollapsed = true;
  }

  getState(): Record<string, unknown> {
    return {
      ...super.getState(),
      route: this.route,
      selectedAreaPath: this.renderState.selectedAreaPath,
      selectedAreaFolderPath: this.renderState.selectedAreaFolderPath,
      selectedProgramPath: this.renderState.selectedProgramPath,
      selectedProgramFolderPath: this.renderState.selectedProgramFolderPath,
      selectedTaskFolderPath: this.renderState.selectedTaskFolderPath,
      selectedTaskSubfolderPath: this.renderState.selectedTaskSubfolderPath,
      allFilesFolderPath: this.allFilesFolderPath,
      selectedAiQueue: this.renderState.selectedAiQueue,
      recentFilter: this.renderState.recentFilter,
      bookmarkFilter: this.renderState.bookmarkFilter,
      folderListCollapsed: this.folderRailCollapsed,
      previewPath: this.activePreviewFile?.path || this.pendingPreviewPath,
      previewHistory: this.previewHistory,
      previewDashboardHidden: this.previewDashboardHidden,
    };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    await super.setState(state, result);
    const saved = (state && typeof state === "object" ? state : {}) as PersistedViewState;
    const previousRoute = this.route;
    if (typeof saved.route === "string" && ROUTES.includes(saved.route as DashboardRoute)) {
      this.route = saved.route as DashboardRoute;
    }
    if (typeof saved.selectedAreaPath === "string") {
      this.renderState.selectedAreaPath = saved.selectedAreaPath;
    }
    if (typeof saved.selectedAreaFolderPath === "string") {
      this.renderState.selectedAreaFolderPath = saved.selectedAreaFolderPath;
    }
    if (typeof saved.selectedProgramPath === "string") {
      this.renderState.selectedProgramPath = saved.selectedProgramPath;
    }
    if (typeof saved.selectedProgramFolderPath === "string") {
      this.renderState.selectedProgramFolderPath = saved.selectedProgramFolderPath;
    }
    if (typeof saved.selectedTaskFolderPath === "string") {
      this.renderState.selectedTaskFolderPath = saved.selectedTaskFolderPath;
    }
    if (typeof saved.selectedTaskSubfolderPath === "string") {
      this.renderState.selectedTaskSubfolderPath = saved.selectedTaskSubfolderPath;
    }
    if (typeof saved.allFilesFolderPath === "string") this.allFilesFolderPath = normalizeVaultPath(saved.allFilesFolderPath);
    const savedAiQueue = saved.selectedAiQueue;
    if (typeof savedAiQueue === "string" && AI_QUEUE_KEYS.includes(savedAiQueue as AiFolderKey)) {
      this.renderState.selectedAiQueue = savedAiQueue as AiFolderKey;
    }
    if (typeof saved.recentFilter === "string" && RECENT_FILTERS.includes(saved.recentFilter as RecentFilter)) {
      this.renderState.recentFilter = saved.recentFilter as RecentFilter;
    }
    if (typeof saved.bookmarkFilter === "string" && BOOKMARK_FILTERS.includes(saved.bookmarkFilter as BookmarkFilter)) {
      this.renderState.bookmarkFilter = saved.bookmarkFilter as BookmarkFilter;
    }
    // Older workspaces saved an implicit "open" value. Only restore an
    // explicit preference saved by the new folder browser.
    if (typeof saved.folderListCollapsed === "boolean") {
      this.folderRailCollapsed = saved.folderListCollapsed;
    }
    if (typeof saved.previewDashboardHidden === "boolean") {
      this.previewDashboardHidden = saved.previewDashboardHidden;
    }
    const savedPreviewPath = typeof saved.previewPath === "string"
      ? normalizeVaultPath(saved.previewPath)
      : "";
    this.pendingPreviewPath =
      this.route !== "automations" &&
      savedPreviewPath &&
      !isExcludedPath(savedPreviewPath) &&
      !isSensitivePath(savedPreviewPath)
        ? savedPreviewPath
        : "";
    if (Array.isArray(saved.previewHistory)) {
      this.previewHistory = saved.previewHistory
        .filter((path): path is string => typeof path === "string")
        .reduceRight(
          (history, path) => mergePreviewHistory(
            history,
            path,
            (candidate) =>
              !isExcludedPath(candidate) &&
              !isSensitivePath(candidate) &&
              this.app.vault.getAbstractFileByPath(candidate) instanceof TFile
          ),
          [] as string[]
        );
    }

    if (this.rootEl) {
      this.syncAllFilesQuery(previousRoute);
      if (this.route !== previousRoute) this.syncHtmlCatalog();
      this.canonicalizeAreaSelection();
      this.canonicalizeProgramSelection();
      this.canonicalizeTaskFolderSelection(true);
      this.renderRouteTabs();
      this.renderContent();
      this.renderMobileDock();
      if (this.pendingPreviewPath) {
        void this.openPreview(this.pendingPreviewPath, { focus: false, recordHistory: false });
      } else if (this.activePreviewFile) {
        void this.closePreview({ restoreFocus: false });
      }
    }
  }

  async refreshWhenVisible(forceRemote = false): Promise<void> {
    if (!forceRemote && !this.contentEl.isShown()) {
      this.backgroundRefreshPending = true;
      return;
    }
    this.backgroundRefreshPending = false;
    await this.refresh(forceRemote);
  }

  onResize(): void {
    if (this.backgroundRefreshPending && this.contentEl.isShown()) void this.refreshWhenVisible();
  }

  async refresh(forceRemote = false): Promise<void> {
    this.refreshQueued = true;
    this.refreshQueuedForce ||= forceRemote;
    if (!this.refreshPromise) {
      this.refreshPromise = this.drainRefreshQueue();
    }
    return this.refreshPromise;
  }

  private async drainRefreshQueue(): Promise<void> {
    try {
      while (this.refreshQueued) {
        const forceRemote = this.refreshQueuedForce;
        this.refreshQueued = false;
        this.refreshQueuedForce = false;
        await this.performRefresh(forceRemote);
      }
    } finally {
      this.refreshPromise = null;
    }
  }

  private async performRefresh(forceRemote: boolean): Promise<void> {
    this.rootEl?.setAttribute("data-refreshing", "true");
    if (!this.data && this.route !== "automations") this.renderLoading();
    try {
      const taskboardSettingsKey = JSON.stringify({
        reuseTaskCaptureConnection: this.plugin.settings.reuseTaskCaptureConnection,
        enableRemoteTaskboard: this.plugin.settings.enableRemoteTaskboard,
        taskboardUrl: this.plugin.settings.taskboardUrl,
        taskboardSecretId: this.plugin.settings.taskboardSecretId,
      });
      const shouldRefreshTaskboard =
        forceRemote ||
        !this.taskboardFetchedAt ||
        this.taskboardSettingsKey !== taskboardSettingsKey ||
        Date.now() - this.taskboardFetchedAt >= TASKBOARD_CACHE_TTL_MS;
      const [data, taskboard] = await Promise.all([
        buildDashboardData(this.app, this.plugin.settings, {
          recentFilePaths: this.previewHistory,
        }),
        shouldRefreshTaskboard
          ? fetchTaskboardSnapshot(this.app, this.plugin.settings)
          : Promise.resolve(this.taskboard),
      ]);
      await this.plugin.fileReview.refresh();
      const restoreTaskSelection = !this.data;
      this.data = data;
      this.taskboard = taskboard;
      if (shouldRefreshTaskboard) {
        this.taskboardFetchedAt = Date.now();
        this.taskboardSettingsKey = taskboardSettingsKey;
      }
      this.canonicalizeAreaSelection();
      this.canonicalizeProgramSelection();
      this.canonicalizeTaskFolderSelection(restoreTaskSelection);
      this.renderContent();
      if (this.activePreviewFile || this.pendingPreviewPath) {
        const activePath = this.activePreviewFile?.path || this.pendingPreviewPath;
        const mobileFrame = this.previewPaneEl?.querySelector<HTMLIFrameElement>(".fjg-vcc-mobile-html-frame");
        const file = this.activePreviewFile;
        const keepMobilePage = !forceRemote && file &&
          this.app.vault.getAbstractFileByPath(file.path) === file &&
          mobileFrame?.dataset.sourceRevision === `${file.path}:${file.stat.mtime}:${file.stat.size}`;
        if (!this.nativeMarkdownEditor.isEditing(activePath) && !keepMobilePage &&
          (forceRemote || !await this.keepCurrentMarkdownPreview())) {
          await this.restoreActivePreview();
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Dashboard refresh failed.";
      new Notice(message);
      if (this.route !== "automations") this.renderFailure(message);
    } finally {
      this.rootEl?.removeAttribute("data-refreshing");
    }
  }

  private disposeGlobalSearch?: () => void;

  private renderShell(): void {
    this.disposeGlobalSearch?.();
    this.disposeRoute?.();
    this.disposeRoute = undefined;
    const previousFocus = this.contentEl.ownerDocument.activeElement === this.searchInputEl;
    this.previewRequestId += 1;
    this.disposePreviewComponent();
    this.previewResizeObserver?.disconnect();
    this.previewResizeObserver = null;
    this.contentEl.empty();
    this.rootEl = this.contentEl.createDiv({
      cls: "fjg-vcc",
      attr: {
        "data-theme": this.plugin.settings.theme,
        "data-dark-palette": this.plugin.settings.darkPalette,
        ...(this.previewDashboardHidden ? { "data-preview-dashboard-hidden": "true" } : {}),
        ...(this.previewBrowserCollapsed ? { "data-browser-collapsed": "true" } : {}),
      },
    });
    this.syncFolderRailAttribute();
    const header = this.rootEl.createEl("header", { cls: "fjg-vcc-header", attr: { id: `${this.browserRegionId}-header` } });
    const titleGroup = header.createDiv({ cls: "fjg-vcc-title-group" });
    titleGroup.createEl("h1", { cls: "fjg-vcc-title", text: "Vault Control Center" });

    const actions = header.createDiv({ cls: "fjg-vcc-header-actions" });
    const search = actions.createDiv({
      cls: "fjg-vcc-search",
      attr: { role: "search" },
    });
    createIcon(search, "search");
    this.searchInputEl = search.createEl("input", {
      attr: {
        type: "search",
        placeholder: this.route === "all-files" ? "Filter this folder" : "Search this tab",
        "aria-label": "Search the current dashboard tab",
        "aria-controls": this.browserRegionId,
      },
    });
    this.searchInputEl.value = this.route === "all-files" ? this.allFilesQuery : this.renderState.query;
    this.searchInputEl.addEventListener("input", () => {
      if (this.route === "all-files") this.allFilesQuery = this.searchInputEl?.value ?? "";
      else {
        this.renderState.query = this.searchInputEl?.value ?? "";
        this.htmlCatalogPage = 0;
      }
      this.renderContent();
    });

    createButton(actions, {
      label: "Today", icon: "calendar-days",
      ariaLabel: "Open today’s daily note", title: "Open today’s daily note in Vault Control Center",
      className: "fjg-vcc-button fjg-vcc-daily-note-button",
      onClick: () => void this.openDailyNote(),
    });

    createButton(actions, {
      label: "Refresh",
      icon: "refresh-cw",
      className: "fjg-vcc-button fjg-vcc-refresh-button",
      onClick: () => void this.refresh(true).then(() => new Notice("Vault Control Center refreshed.")),
    });
    createButton(actions, {
      label: this.plugin.settings.theme === "dark" ? "Light mode" : "Dark mode",
      icon: this.plugin.settings.theme === "dark" ? "sun" : "moon",
      className: "fjg-vcc-theme-toggle",
      onClick: () => void this.setTheme(oppositeTheme(this.plugin.settings.theme)),
    });

    const palette = actions.createEl("select", {
      cls: "fjg-vcc-dark-palette-select fjg-vcc-header-palette",
      attr: { "data-vcc-dark-palette-select": "", "aria-label": "Dark theme palette", title: "Dark theme palette", "data-ignore-swipe": "true" },
    });
    for (const option of DARK_PALETTES) palette.createEl("option", { text: option.label, value: option.id });
    palette.value = this.plugin.settings.darkPalette;
    palette.addEventListener("change", () => void this.plugin.setDarkPalette(palette.value as DarkPalette));

    this.createQuickActionsButton(actions, "header");

    this.disposeGlobalSearch = mountGlobalSearch(this.rootEl, this.app, entry => this.companionEntryIsLive(entry),
      (entry, mode) => entry instanceof TFolder ? this.companionReveal(entry) : mode === "names" ? this.companionPreviewFromNavigator(entry) : this.companionPreview(entry));

    const navigation = this.rootEl.createDiv({ cls: "fjg-vcc-navigation" });
    this.routeTabsEl = navigation.createDiv({
      cls: "fjg-vcc-route-tabs",
      attr: { role: "tablist", "aria-label": "Dashboard views", id: `${this.browserRegionId}-tabs` },
    });
    this.renderRouteTabs();
    const homeToggle=createButton(navigation,{
      label:'Show header & tabs',icon:'panel-top',className:'fjg-vcc-button fjg-vcc-home-header-toggle',
      onClick:()=>{this.homeHeaderHidden=!this.homeHeaderHidden;syncHomeHeader();}
    });
    const syncHomeHeader=()=>{
      const label=this.homeHeaderHidden?'Show header & tabs':'Hide header & tabs';
      this.rootEl?.toggleAttribute('data-home-header-hidden',this.homeHeaderHidden);
      homeToggle.setAttribute('aria-expanded',String(!this.homeHeaderHidden));
      homeToggle.setAttribute('aria-label',label);
      homeToggle.title=label;
      if(homeToggle.lastElementChild)homeToggle.lastElementChild.textContent=label;
    };
    syncHomeHeader();
    const readingControls = navigation.createDiv({ cls: "fjg-vcc-reading-controls" });
    const chat = createControlButton(readingControls, {
      cls: "fjg-vcc-preview-talk-to-vault",
      attr: { type: "button" },
    });
    createIcon(chat, "audio-lines");
    chat.createSpan({ text: "Talk to Vault" });
    bindNavigationTap(chat, Platform.isMobile, () => {
      const file = this.activePreviewFile;
      const note = file && !isExcludedPath(file.path) && !isSensitivePath(file.path) ? file.path : "";
      const folder = note && file?.parent && !file.parent.isRoot() ? file.parent.path : "";
      this.plugin.openTalkToVault(this.leaf, { folder, note });
    });
    this.createPreviewDashboardToggle(readingControls);
    this.createQuickActionsButton(readingControls, "reading");
    this.contentFrameEl = this.rootEl.createDiv({ cls: "fjg-vcc-content-frame" });
    this.contentRegionEl = this.contentFrameEl.createEl("main", {
      cls: "fjg-vcc-content",
      attr: { id: this.browserRegionId, "aria-label": "Dashboard content" },
    });
    this.previewPaneEl = this.contentFrameEl.createEl("aside", {
      cls: "fjg-vcc-preview-pane",
      attr: {
        role: "region",
        "aria-label": "File preview",
        "aria-hidden": "true",
      },
    });
    this.previewPaneEl.hidden = true;
    this.mobileDockEl = this.rootEl.createEl("nav", {
      cls: "fjg-vcc-mobile-dock",
      attr: { "aria-label": "Mobile dashboard navigation" },
    });
    this.renderMobileDock();
    this.renderContent();

    if (typeof ResizeObserver !== "undefined") {
      this.previewResizeObserver = new ResizeObserver(() => this.updatePreviewLayoutMode());
      this.previewResizeObserver.observe(this.rootEl);
    }
    if (this.activePreviewFile || this.pendingPreviewPath) {
      void this.restoreActivePreview();
    }

    if (previousFocus) window.setTimeout(() => this.searchInputEl?.focus(), 0);
  }

  private createQuickActionsButton(host: HTMLElement, location: "header" | "reading"): void {
    const button = createControlButton(host, {
      cls: `fjg-vcc-quick-actions fjg-vcc-quick-actions-${location}`,
      attr: { type: "button", "aria-haspopup": "dialog", "aria-label": "Quick Actions", title: "Quick Actions" },
    });
    createIcon(button, "zap");
    button.createSpan({ text: "Quick Actions", cls: "fjg-vcc-quick-actions-label" });
    button.hidden = !this.plugin.hasQuickActions;
    bindNavigationTap(button, Platform.isMobile, () => this.plugin.openQuickActions(this.leaf, button));
  }

  private renderRouteTabs(): void {
    if (!this.routeTabsEl) return;
    if (Platform.isMobile && this.routeTabsEl.children.length === ROUTE_DEFINITIONS.length) {
      // Keep the same touch targets attached during rapid successive taps.
      for (const [index, route] of ROUTE_DEFINITIONS.entries()) {
        const button=this.routeTabsEl.children[index] as HTMLButtonElement;
        button.classList.toggle("is-active", this.route===route.id);
        button.setAttribute("aria-selected",String(this.route===route.id));
      }
      this.keepTasksTabVisible();
      return;
    }
    this.routeTabsEl.empty();
    for (const route of ROUTE_DEFINITIONS) {
      const button = createControlButton(this.routeTabsEl, {
        cls: `fjg-vcc-route-tab${this.route === route.id ? " is-active" : ""}`,
        text: route.label,
        attr: {
          type: "button",
          role: "tab",
          "aria-selected": String(this.route === route.id),
          tabindex: "0",
        },
      });
      bindNavigationTap(button, Platform.isMobile, () => this.navigate(route.id));
    }
    this.keepTasksTabVisible();
  }

  private keepTasksTabVisible(): void {
    const tabs = this.routeTabsEl;
    const tab = tabs?.children[ROUTE_DEFINITIONS.findIndex(({ id }) => id === "task-folders")];
    if (this.route !== "task-folders" || !tabs || !(tab instanceof HTMLElement)) return;
    const strip = tabs.getBoundingClientRect();
    const button = tab.getBoundingClientRect();
    if (button.right > strip.right) tabs.scrollLeft += button.right - strip.right;
    else if (button.left < strip.left) tabs.scrollLeft -= strip.left - button.left;
  }

  private renderMobileDock(): void {
    if (!this.mobileDockEl) return;
    this.mobileDockEl.empty();
    const items: Array<{
      label: string;
      icon: string;
      active: boolean;
      action: () => void;
    }> = [
      { label: "Home", icon: "home", active: this.route === "home", action: () => this.navigate("home") },
      {
        label: "Areas",
        icon: "folders",
        active: this.route === "areas",
        action: () => this.navigate("areas"),
      },
      {
        label: "Programs",
        icon: "folder",
        active: this.route === "programs",
        action: () => this.navigate("programs"),
      },
      {
        label: "Capture",
        icon: "square-plus",
        active: false,
        action: () => {
          this.navigate("home");
          window.setTimeout(
            () => this.rootEl?.querySelector<HTMLElement>(".fjg-vcc-capture-grid")?.scrollIntoView({ block: "start" }),
            0
          );
        },
      },
      {
        label: "Recent",
        icon: "clock-3",
        active: this.route === "recent",
        action: () => this.navigate("recent"),
      },
      {
        label: "More",
        icon: "ellipsis",
        active: [
          "bookmarks",
          "people",
          "clipboard",
          "settings",
          "ai-team",
          "html",
          "automations",
          "file-review",
        ].includes(this.route),
        action: () => this.navigate("settings"),
      },
    ];

    for (const item of items) {
      const button = createControlButton(this.mobileDockEl, {
        cls: `fjg-vcc-mobile-dock-item${item.active ? " is-active" : ""}`,
        attr: { type: "button", "aria-current": item.active ? "page" : "false" },
      });
      createIcon(button, item.icon);
      button.createSpan({ text: item.label });
      bindNavigationTap(button, Platform.isMobile, item.action);
    }
  }

  refreshFileReview(): void {
    if (!this.contentEl.isShown()) { this.backgroundRefreshPending = true; return; }
    if (this.route !== "file-review" || !this.contentRegionEl || !this.data) return;
    const existing = this.contentRegionEl.querySelector<HTMLElement>(".fjg-vcc-file-review");
    if (!existing) return;
    const active = existing.ownerDocument.activeElement;
    const search = existing.querySelector<HTMLInputElement>('input[type="search"]');
    const focusedSearch = active === search;
    const focusedFilter = active === existing.querySelector("select");
    const scrollTop = this.contentRegionEl.scrollTop;
    const holder = existing.ownerDocument.createElement("div");
    renderFileReview(holder, this.renderContext());
    existing.replaceWith(holder.firstElementChild!);
    const next = this.contentRegionEl.querySelector<HTMLElement>(".fjg-vcc-file-review")!;
    if (focusedSearch) {
      const input = next.querySelector<HTMLInputElement>("input")!;
      input.focus({ preventScroll: true });
    } else if (focusedFilter) next.querySelector<HTMLSelectElement>("select")?.focus({ preventScroll: true });
    this.contentRegionEl.scrollTop = scrollTop;
    this.updateReviewNextButton();
  }

  private async refreshReviewFiles(): Promise<void> {
    if (this.fileReviewRefreshing) return;
    this.fileReviewRefreshing = true;
    this.refreshFileReview();
    try {
      await this.plugin.fileReview.refresh();
      new Notice("File review refreshed.");
    } catch {
      new Notice("File review could not be refreshed.");
    } finally {
      this.fileReviewRefreshing = false;
      this.refreshFileReview();
    }
  }

  private renderContent(): void {
    const region = this.contentRegionEl;
    if (!region) return;
    this.rootEl?.setAttribute("data-current-route", this.route);
    this.plugin.notifyCompanion?.(this.leaf);
    if (this.route === "automations") {
      // Leave the live card mounted during general dashboard refresh and search;
      // it owns its own status polling, request state, and keyboard targets.
      if (region.firstElementChild?.getAttribute("data-route") !== "automations") {
        this.syncFolderRailAttribute();
        this.disposeRoute?.();
        this.disposeRoute = renderRoute("automations", region, null,
          desktopMailCacheBridge(Platform.isDesktopApp && Platform.isMacOS), this.plugin.mobileMailClient());
      }
      return;
    }
    this.disposeRoute?.();
    this.disposeRoute = undefined;
    if (!this.data) {
      this.renderLoading();
      return;
    }
    this.syncFolderRailAttribute();
    const previousKey = this.currentLiveOverviewKey();
    const previousScroll = { host: this.contentEl.scrollTop, region: region.scrollTop };
    const disposeRoute = renderRoute(this.route, region, this.renderContext());
    if (previousKey && previousKey === this.currentLiveOverviewKey() &&
        this.rootEl?.getAttribute("data-preview-mode") !== "overlay") {
      this.contentEl.scrollTop = previousScroll.host;
      region.scrollTop = previousScroll.region;
    }
    let disposeCapture: (() => void) | undefined;
    const routeRoot = region.firstElementChild;
    if (this.route === "home" && routeRoot instanceof HTMLElement) {
      const registry = (this.app as typeof this.app & { plugins?: { getPlugin?: (id: string) => unknown } }).plugins;
      const capture = registry?.getPlugin?.("fjg-capture-relate");
      const createHost = () => {
        const shell = createPanel(routeRoot, "", { className: "fjg-vcc-capture-today" });
        shell.header.remove();
        const signals = routeRoot.querySelector(".fjg-vcc-work-grid");
        if (signals) routeRoot.insertBefore(shell.panel, signals);
        return shell.body;
      };
      // Optional bridge consumes the capture plugin's existing in-memory index.
      // Vault Control Center never scans, classifies, or writes capture notes.
      disposeCapture = mountCaptureToday(capture, createHost, this.captureContext, this.leaf);

    }
    this.disposeRoute = () => { disposeCapture?.(); disposeRoute?.(); };
    this.syncPreviewSelection();
  }

  private canonicalizeProgramSelection(): void {
    if (!this.data) return;
    const selectedProgram =
      this.data.programs.find(
        (program) => program.path === this.renderState.selectedProgramPath
      ) ?? this.data.programs[0];
    this.renderState.selectedProgramPath = selectedProgram?.path ?? "";
    this.renderState.selectedProgramFolderPath = selectedProgram
      ? resolveProgramFolderPath(
          selectedProgram,
          this.renderState.selectedProgramFolderPath || selectedProgram.path
        )
      : "";
  }

  private canonicalizeAreaSelection(): void {
    if (!this.data) return;
    const roots = [this.data.areasRoot, ...this.data.areas];
    const selectedArea =
      roots.find((area) => area.path === this.renderState.selectedAreaPath) ??
      this.data.areasRoot;
    this.renderState.selectedAreaPath = selectedArea.path;
    this.renderState.selectedAreaFolderPath = resolveProgramFolderPath(
      selectedArea,
      this.renderState.selectedAreaFolderPath || selectedArea.path
    );
  }

  private canonicalizeTaskFolderSelection(restoring = false): void {
    if (!this.data || !this.renderState.selectedTaskFolderPath) return;
    const path = normalizeVaultPath(this.renderState.selectedTaskFolderPath);
    const root = this.data.taskFolders.find((folder) => folder.path === path);
    // A selection restored from a previous version may have indexed a deep folder.
    // Recover it to its live owning container, but never do this on a live delete/rename.
    const restoredRoot = !root && restoring
      ? this.data.taskFolders.find((folder) => folder.folderPaths?.includes(path))
      : undefined;
    this.renderState.selectedTaskFolderPath = root?.path ?? restoredRoot?.path ?? "";
    this.renderState.selectedTaskSubfolderPath = root
      ? resolveProgramFolderPath(root, this.renderState.selectedTaskSubfolderPath || root.path)
      : restoredRoot?.path ?? "";
  }

  companionEntryIsLive(entry: TAbstractFile): boolean {
    return (entry === this.app.vault.getRoot() ||
      this.app.vault.getAbstractFileByPath(entry.path) === entry) &&
      !isExcludedPath(entry.path) && !isSensitivePath(entry.path);
  }

  companionSelection(): CompanionSelection | null {
    const file = this.activePreviewFile;
    if (file) {
      return this.companionEntryIsLive(file) && file.parent &&
        this.companionEntryIsLive(file.parent) ? { file, folder: file.parent } : null;
    }
    // A missing preview may not silently turn into a folder or another file.
    if (this.pendingPreviewPath) return null;
    const path = this.route === "all-files" ? this.allFilesFolderPath : this.currentFolderPath();
    const folder = path ? this.app.vault.getFolderByPath(path)
      : this.route === "all-files" ? this.app.vault.getRoot() : null;
    return folder && this.companionEntryIsLive(folder) ? { file: null, folder } : null;
  }

  async companionReveal(folder: TFolder): Promise<boolean> {
    if (!this.companionEntryIsLive(folder)) return false;
    if (!this.contentEl.isShown() || Platform.isMobile) await this.app.workspace.revealLeaf(this.leaf);
    if (!this.companionEntryIsLive(folder)) return false;
    this.showCompanionFolder(folder, false);
    return true;
  }

  /** Change only the dashboard browser, not the existing preview. Navigator
   * picks expose the selected file's actual folder without overriding the
   * person's choice to hide the file pane or the header. */
  private showCompanionFolder(folder: TFolder, fromNavigator: boolean, browseFiles = false): void {
    const previousRoute = this.route;
    this.folderHomeBrowseKey = "";
    this.route = "all-files";
    this.allFilesFolderPath = folder.isRoot() ? "" : folder.path;
    this.allFilesQuery = "";
    if (fromNavigator) {
      const path = this.allFilesFolderPath, key = this.folderHomeKey(path);
      // Reveal the selected file immediately, rather than a collapsed top-level
      // section or a previously focused, unrelated descendant.
      this.folderFocusByOverview.delete(key);
      const sections = this.liveSections.get(path) ?? new Set<string>();
      sections.add("");
      this.liveSections.set(path, sections);
      const customHome = this.folderHomeFile(path);
      if (browseFiles || (customHome && (!this.usesLiveOverview(customHome) || customHome === this.activePreviewFile))) this.folderHomeBrowseKey = key;
      this.liveReturn = undefined;
    }
    if (previousRoute !== this.route) this.syncHtmlCatalog();
    this.syncAllFilesQuery(previousRoute);
    this.renderRouteTabs();
    this.renderMobileDock();
    if (!fromNavigator) {
      this.previewDashboardHidden = false;
      this.previewBrowserCollapsed = false;
    }
    this.updatePreviewLayoutMode();
    this.renderContent();
    this.contentRegionEl?.scrollTo({ top: 0 });
    void this.app.workspace.requestSaveLayout?.();
  }

  async previewHomepageFile(file: TFile, source: HomepagePreviewSource): Promise<boolean> {
    const folder = file.parent;
    if (!folder || !this.companionEntryIsLive(file) || !this.companionEntryIsLive(folder)) return false;
    // Use the same preview, editor and link history as a live folder selection.
    // Inline homepages stay in place. A standalone homepage needs its file's
    // containing folder in the browser, even if that folder defaults to saved.
    if (!source.inline) this.showCompanionFolder(folder, true, true);
    await this.openPreview(file.path, { homepage: source });
    if (this.activePreviewFile !== file || this.previewHomepage !== source || file.parent !== folder ||
        !this.companionEntryIsLive(file) || !this.companionEntryIsLive(folder)) return false;
    return true;
  }

  private dailyNoteOpening = false;

  async openDailyNote(): Promise<void> {
    if (this.dailyNoteOpening) return;
    this.dailyNoteOpening = true;
    try {
      // The core Daily Notes plugin owns date formatting, folder selection, templates,
      // and existing-note lookup. Do not create a parallel daily note convention.
      const host = this.app as unknown as {
        internalPlugins?: { plugins?: Record<string, {
          enabled?: boolean; instance?: { getDailyNote?: () => Promise<unknown> };
        }> };
      };
      const core = host.internalPlugins?.plugins?.["daily-notes"];
      if (!core?.enabled || typeof core.instance?.getDailyNote !== "function") {
        new Notice("Enable Obsidian’s core Daily notes plugin to open today’s note.");
        return;
      }
      const file = await core.instance.getDailyNote();
      if (!(file instanceof TFile) || file.extension !== "md" || !this.companionEntryIsLive(file)) {
        new Notice("Today’s daily note could not be opened. Check Daily notes settings.");
        return;
      }
      if (this.leaf.view !== this) return;
      await this.openPreview(file.path, {
        markdownMode: "edit",
        navigation: this.activePreviewFile ? "follow-link" : undefined,
      });
    } catch {
      new Notice("Could not open today’s daily note. Check Daily notes settings.");
    } finally {
      this.dailyNoteOpening = false;
    }
  }

  async companionPreviewFromNavigator(file: TFile): Promise<boolean> {
    const folder = file.parent;
    if (!folder || !this.companionEntryIsLive(file) || !this.companionEntryIsLive(folder)) return false;
    if (!await this.companionPreview(file)) return false;
    if (this.activePreviewFile !== file) return true; // Dedicated saved homepage.
    if (
        file.parent !== folder || !this.companionEntryIsLive(file) || !this.companionEntryIsLive(folder)) return false;
    this.showCompanionFolder(folder, true);
    return true;
  }

  async companionPreview(file: TFile): Promise<boolean> {
    if (!this.companionEntryIsLive(file)) return false;
    if (!this.contentEl.isShown() || Platform.isMobile) await this.app.workspace.revealLeaf(this.leaf);
    if (!this.companionEntryIsLive(file)) return false;
    if (this.activePreviewFile !== file && await this.openPreview(file.path, { focus: Platform.isMobile }) === "saved") return true;
    return this.activePreviewFile === file;
  }

  /** Sidebar file picks keep the current dashboard/homepage mounted and use normal preview history. */
  async companionPreviewFromSidebar(file: TFile): Promise<boolean> {
    if (!this.companionEntryIsLive(file) || !file.parent || !this.companionEntryIsLive(file.parent)) return false;
    if (!this.contentEl.isShown() || Platform.isMobile) await this.app.workspace.revealLeaf(this.leaf);
    if (!this.companionEntryIsLive(file)) return false;
    if (this.activePreviewFile === file) return true;
    if (await this.openPreview(file.path, { navigation: this.activePreviewFile ? "follow-link" : undefined, focus: Platform.isMobile }) === "saved") return true;
    return this.activePreviewFile === file;
  }

  async companionFolderAction(folder: TFolder, action: CompanionFolderAction): Promise<void> {
    if (!this.companionEntryIsLive(folder)) { new Notice("That folder is no longer available."); return; }
    const path = folder.isRoot() ? "" : folder.path;
    if (action === "overview") {
      await this.closePreview({restoreFocus: false});
      await this.companionReveal(folder);
    } else if (action === "new-note") this.newNoteInFolder(path);
    else if (action === "talk-folder") this.plugin.openTalkToFolder(this.leaf, path);
    else if (action === "copy-index") {
      const list = (p: string) => {
        const dir = p ? this.app.vault.getFolderByPath(p) : this.app.vault.getRoot();
        if (!dir || !this.companionEntryIsLive(dir)) return null;
        const listing = buildVaultFolderListing(this.app.vault, p, f => this.toDashboardFileItem(f));
        listing.files = listing.files.filter(f => f.name !== "_folder-home-summary.json");
        return listing;
      };
      await copyText(buildFolderMarkdownIndex(folder.name || "Vault root", path, list), "Copied the folder index as Markdown.");
    }
  }

  async runCompanionShortcut(action: CompanionShortcut, supplied?: CompanionSelection): Promise<void> {
    const selection = supplied && this.companionEntryIsLive(supplied.folder) && (!supplied.file || this.companionEntryIsLive(supplied.file) && supplied.file.parent === supplied.folder) ? supplied : this.companionSelection();
    if (action === "talk") {
      this.plugin.openTalkToVault(this.leaf, {folder:selection?.folder.isRoot() ? "" : selection?.folder.path ?? "", note:selection?.file?.path ?? ""});
    } else if (action === "new-note") {
      this.newNoteInFolder(selection?.folder.isRoot() ? "" : selection?.folder.path ?? "");
    } else if (action === "folders") {
      await this.closePreview({restoreFocus:false});
      await this.companionReveal(this.app.vault.getRoot());
    } else if (action === "recent" || action === "bookmarks") {
      await this.closePreview({restoreFocus:false});
      this.navigate(action,false);
    } else if (action === "search") {
      if (this.previewDashboardHidden) {
        this.previewDashboardHidden=false;
        this.updatePreviewLayoutMode();
      }
      const input=this.rootEl?.querySelector<HTMLInputElement>(".fjg-vcc-global-field input");
      input?.focus({preventScroll:true});
    }
  }

  currentFolderPath(): string {
    const rootPath = normalizeVaultPath(
      this.route === "areas"
        ? this.renderState.selectedAreaPath
        : this.route === "programs"
          ? this.renderState.selectedProgramPath
          : this.route === "task-folders" ? this.renderState.selectedTaskFolderPath : ""
    );
    const folderPath = normalizeVaultPath(
      this.route === "areas"
        ? this.renderState.selectedAreaFolderPath
        : this.route === "programs"
          ? this.renderState.selectedProgramFolderPath
          : this.route === "task-folders" ? this.renderState.selectedTaskSubfolderPath : ""
    );
    if (
      !rootPath ||
      !folderPath ||
      !pathIsWithin(folderPath, rootPath) ||
      isExcludedPath(folderPath) ||
      isSensitivePath(folderPath)
    ) {
      return "";
    }
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    return folder instanceof TFolder ? folderPath : "";
  }

  canCopyCurrentFolderPath(): boolean {
    return Boolean(this.currentFolderPath());
  }

  async copyCurrentFolderPath(path = this.currentFolderPath(), fullPath = false): Promise<boolean> {
    const normalizedPath = normalizeVaultPath(path);
    const currentPath = this.currentFolderPath();
    if (!normalizedPath || !currentPath || normalizedPath !== currentPath) {
      new Notice("Choose a folder in Areas, Programs, or Tasks before copying its path.");
      return false;
    }
    if (fullPath) {
      try {
        const adapter = this.app.vault.adapter;
        if (adapter && "getFullPath" in adapter && typeof adapter.getFullPath === "function") {
          const resolvedPath: unknown = adapter.getFullPath(normalizedPath);
          if (isSystemAbsolutePath(resolvedPath)) return copyText(resolvedPath, "Copied folder system path.");
        }
      } catch { /* This device may not expose an absolute path. */ }
      new Notice("System path unavailable. Nothing copied. Use Copy Relative Path instead.");
      return false;
    }
    return copyText(normalizedPath, `Copied relative folder path: ${normalizedPath}`);
  }

  private async copyFullBrowserFolderPath(path: string): Promise<void> {
    // Browser rows may target a sibling or a descendant, not the selected folder.
    const vault = this.app.vault;
    const entry = path ? vault.getFolderByPath(path) : vault.getRoot();
    if (!entry || !this.companionEntryIsLive(entry)) {
      new Notice("That folder is no longer available.");
      return;
    }
    await this.copyFullBrowserEntryPath(entry);
  }

  private async copyFullBrowserEntryPath(entry: TFile | TFolder): Promise<void> {
    if (!this.companionEntryIsLive(entry)) { new Notice("That item is no longer available."); return; }
    try {
      const adapter = this.app.vault.adapter;
      const full = "getFullPath" in adapter && typeof adapter.getFullPath === "function"
        ? adapter.getFullPath(entry instanceof TFolder && entry.isRoot() ? "" : entry.path) : null;
      if (isSystemAbsolutePath(full)) {
        await copyText(full, entry instanceof TFolder ? "Copied folder system path." : "Copied file system path.");
        return;
      }
    } catch { /* There is no stable device path for this item. */ }
    new Notice("Full system paths are not available here. Nothing copied.");
  }

  private renderFolderSystemPathButton(parent: HTMLElement, path: string): void {
    createButton(parent, {
      label:"Copy Folder System Path", icon:"folder", className:"fjg-vcc-copy-overview-folder",
      title:"Copy this folder's full system path to the clipboard", onClick:()=>void this.copyFullBrowserFolderPath(path),
    });
  }

  private renderOverviewPathButtons(parent: HTMLElement, path: string): void {
    this.renderFolderSystemPathButton(parent, path);
    createButton(parent, {
      label:"Copy File System Path", icon:"file-text", className:"fjg-vcc-copy-overview-file",
      title:"Choose a file within this folder to copy its full system path", onClick:()=>{
        const folder = path ? this.app.vault.getFolderByPath(path) : this.app.vault.getRoot();
        if (!folder || !this.companionEntryIsLive(folder)) { new Notice("That folder is no longer available."); return; }
        const modal = new CopyFilePathModal(this.app,folder,entry=>this.companionEntryIsLive(entry),file=>this.copyFullBrowserEntryPath(file));
        if (!modal.getItems().length) { new Notice("No available files in this folder."); return; }
        modal.open();
      },
    });
  }

  private folderHomeKey(path: string): string { return this.route + ":" + path; }

  private folderHomeFile(path: string): TFile | null {
    const notePath = folderHomeNotePath(path);
    if (!notePath || isExcludedPath(notePath) || isSensitivePath(notePath)) return null;
    const note = this.app.vault.getFileByPath(notePath);
    return note && this.app.metadataCache.getFileCache(note)?.frontmatter?.["vcc-folder-home"] === true ? note : null;
  }

  private currentLiveOverviewKey(): string | undefined {
    return this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-live-overview")?.dataset.liveKey;
  }

  private usesLiveOverview(note: TFile): boolean {
    return this.app.metadataCache.getFileCache(note)?.frontmatter?.["vcc-folder-layout"] === "live";
  }

  private renderTalkToFolderButton(parent: HTMLElement, path: string): void {
    createButton(parent, {
      label: "Talk to Folder",
      icon: "messages-square",
      title: "Search or ask questions within this folder and its subfolders",
      onClick: () => this.plugin.openTalkToFolder(this.leaf, path),
    });
  }

  private renderLiveOverview(home: HTMLElement, note: TFile | null, path: string, name: string,
    back: () => void, browse: () => void): void {
    const key = this.folderHomeKey(path);
    home.addClass("fjg-vcc-live-overview");
    home.dataset.liveKey = key;
    const state = this.liveSections.get(path) ?? new Set<string>();
    this.liveSections.set(path, state);
    const overviewControls = home.createDiv({ cls: "fjg-vcc-overview-controls" });
    const toolbar = overviewControls.createDiv({ cls: "fjg-vcc-folder-toolbar fjg-vcc-home-controls" });
    createButton(toolbar, { label: "Back", icon: "arrow-left", onClick: back });
    const title = name === "Basic-Needs" ? "Basic Needs" : name;
    overviewControls.createEl("h3", { text: title + (note && this.usesLiveOverview(note) ? " · Program Overview" : " · Folder Overview"), cls: "fjg-vcc-folder-heading", attr: { tabindex: "-1" } });
    const actions = overviewControls.createDiv({ cls: "fjg-vcc-home-actions" });
    if (note) {
      const start = createButton(actions, { label: "Start Here", icon: "book-open", onClick: () => {
        const file = guidePath && this.app.vault.getFileByPath(guidePath);
        if (file && this.companionEntryIsLive(file)) void this.openPreview(file.path);
      }, disabled: true });
      let guidePath = "";
      void this.app.vault.cachedRead(note).then(raw => {
        if (!home.isConnected) return;
        const guide = parseFolderHome(raw).groups.find(group => group.title.toLowerCase() === "start here")?.links[0];
        const file = guide && (this.app.vault.getFileByPath(guide.target) ??
          this.app.metadataCache.getFirstLinkpathDest(guide.target, note.path));
        if (file && file.extension === "md" && this.companionEntryIsLive(file)) {
          guidePath = file.path;
          start.disabled = false;
        } else start.hidden = true;
      }).catch(() => { start.hidden = true; });
    }
    createButton(actions, { label: "Browse Files", icon: "folder-open", onClick: browse });
    renderNewNoteButton(actions, path, folder => this.newNoteInFolder(folder));
    renderNewFolderButton(actions, path, folder => this.newFolderInFolder(folder));
    if (path) this.renderTalkToFolderButton(actions, path);
    const listFolder = (folder: string) => {
      const entry = folder ? this.app.vault.getFolderByPath(folder) : this.app.vault.getRoot();
      if (!entry || !this.companionEntryIsLive(entry)) return null;
      const listing = buildVaultFolderListing(this.app.vault, folder, file => this.toDashboardFileItem(file));
      listing.files = listing.files.filter(file =>
        file.path !== note?.path && file.name !== "_folder-home-summary.json");
      return listing;
    };
    if (path) createButton(actions, {
      label: "Copy Markdown index", icon: "list-tree",
      title: "Copy the complete nested file list as Markdown without creating a note",
      onClick: () => void copyText(buildFolderMarkdownIndex(title, path, listFolder), "Copied the folder index as Markdown."),
    });
    this.renderOverviewPathButtons(actions, path);
    const context = this.renderContext();
    renderLiveFolderOverview(home, {
      path, openSections: state, listFolder,
      copyFullFolderPath: folder => void this.copyFullBrowserFolderPath(folder),
      focusSession: this.folderFocusByOverview.get(key),
      onFocusChange: session => {
        if (session) this.folderFocusByOverview.set(key, session);
        else this.folderFocusByOverview.delete(key);
        overviewControls.hidden = Boolean(session);
      },
      readScroll: () => [this.contentEl.scrollTop, this.contentRegionEl?.scrollTop ?? 0],
      restoreScroll: ([host, region]) => {
        this.contentEl.scrollTop = host;
        if (this.contentRegionEl) this.contentRegionEl.scrollTop = region;
      },
      renderFiles: (parent, files) => renderFileList(parent, files, context),
      newNote: folder => this.newNoteInFolder(folder),
      newFolder: folder => this.newFolderInFolder(folder),
      openSavedHomepage: folder => this.plugin.homepages.openDefault(folder, this.leaf),
      folderAction: (parent, folder) => {
        this.renderTalkToFolderButton(parent, folder);
        if (this.folderFocusByOverview.get(key)?.path === folder) this.renderOverviewPathButtons(parent,folder);
        else this.renderFolderSystemPathButton(parent, folder);
        void this.plugin.homepages.mount(parent, folder, () => {}, this.leaf, true);
      },
    });
  }

  homepageFolderPath(): string {
    const focused = this.contentRegionEl?.querySelector(".fjg-vcc-focused-folder-title")
      ?.closest<HTMLElement>(".fjg-vcc-live-subfolder")?.dataset.folderPath;
    return focused || (this.route === "all-files" ? this.allFilesFolderPath : this.currentFolderPath());
  }

  private renderFolderHome(parent: HTMLElement, path: string, name: string, back: () => void, browse: () => void): void {
    const mount = parent.createDiv({cls:"fjg-vcc-homepage-mount"});
    void this.plugin.homepages.mount(mount, path, () => this.renderLegacyFolderHome(mount, path, name, back, browse), this.leaf)
      .then(() => { if (mount.isConnected) this.plugin.homepages.selectPreview(this.leaf, this.activePreviewFile?.path ?? ""); });
  }

  private renderLegacyFolderHome(parent: HTMLElement, path: string, name: string, back: () => void, browse: () => void): void {
    const note = this.folderHomeFile(path);
    const home = parent.createDiv({cls:"fjg-vcc-folder-home"});
    if (!note || this.usesLiveOverview(note)) {
      this.renderLiveOverview(home, note, path, name, back, browse);
      return;
    }
    const toolbar = home.createDiv({cls:"fjg-vcc-folder-toolbar fjg-vcc-home-controls"});
    createButton(toolbar, {label:"Back", icon:"arrow-left", onClick:back});
    createButton(toolbar, {label:"Edit Home", icon:"square-pen", onClick:async () => {
      if (!this.companionEntryIsLive(note)) return;
      await this.openPreview(note.path);
      if (this.activePreviewFile === note) await this.setMarkdownPaneMode(note, "edit");
    }});
    const heading = home.createEl("h3", {text:name, cls:"fjg-vcc-folder-heading", attr:{tabindex:"-1"}});
    const intro = home.createEl("p", {cls:"fjg-vcc-home-intro"});
    const actions = home.createDiv({cls:"fjg-vcc-home-actions"});
    createButton(actions, {label:"Browse Files", icon:"folder-open", onClick:browse});
    renderNewNoteButton(actions, path, folder => this.newNoteInFolder(folder));
    renderNewFolderButton(actions, path, folder => this.newFolderInFolder(folder));
    this.renderTalkToFolderButton(actions, path);
    this.renderOverviewPathButtons(actions,path);
    const body = home.createDiv();
    void this.app.vault.cachedRead(note).then(raw => {
      if (!home.isConnected || !this.companionEntryIsLive(note)) return;
      const config = parseFolderHome(raw);
      if (config.title) heading.textContent = config.title;
      intro.textContent = config.intro;
      if (config.callout) {
        const callout = body.createDiv({cls:"fjg-vcc-home-callout"});
        createIcon(callout, "info");
        callout.createSpan({text:config.callout});
      }
      const pinnedFiles = new Map<string, {file:TFile; label:string}>();
      for (const group of config.groups) {
        const section = body.createEl("section", {cls:"fjg-vcc-home-section"});
        section.createEl("h4", {text:group.title});
        const grid = section.createDiv({cls:"fjg-vcc-home-link-grid"});
        for (const link of group.links) {
          const findTarget = () => {
            const path = normalizeVaultPath(link.target);
            if (isExcludedPath(path) || isSensitivePath(path)) return null;
            return this.app.vault.getAbstractFileByPath(path) ?? this.app.metadataCache.getFirstLinkpathDest(path, note.path);
          };
          const target = findTarget();
          if (target instanceof TFile && this.companionEntryIsLive(target)) pinnedFiles.set(target.path, {file:target, label:link.label});
          const card = createControlButton(grid, {cls:"fjg-vcc-home-link", attr:{type:"button"}});
          createIcon(card, target instanceof TFolder ? "folder-closed" : "file-text");
          const content = card.createSpan({cls:"fjg-vcc-home-link-copy"});
          content.createEl("strong",{text:link.label});
          if (link.description) content.createSpan({text:link.description});
          if (!target || !this.companionEntryIsLive(target)) {
            card.disabled = true;
            content.createSpan({text:"Not available"});
          }
          card.addEventListener("click", () => {
            const file = findTarget();
            if (!file || !this.companionEntryIsLive(file)) { new Notice("That link is no longer available."); return; }
            if (file instanceof TFolder) {
              if (this.activePreviewFile) void this.closePreview({restoreFocus:false});
              if (this.route === "all-files") this.selectVaultFolder(file.path);
              else if (this.route === "programs" && this.data?.programs.some(program => pathIsWithin(file.path, program.path))) this.renderContext().selectProgramFolder(file.path);
              else void this.companionReveal(file);
            } else if (file instanceof TFile) void this.openPreview(file.path);
          });
        }
      }
      const latest = [...pinnedFiles.values()].sort((a,b) => b.file.stat.mtime - a.file.stat.mtime)[0];
      if (latest && latest.file.stat.mtime > Date.now() - 14 * 86_400_000) {
        const section = body.createDiv({cls:"fjg-vcc-home-callout fjg-vcc-home-latest"});
        createIcon(section, "clock");
        section.createSpan({text:"Recently edited · " + new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"}).format(latest.file.stat.mtime)});
        createButton(section, {label:latest.label, onClick:() => void this.openPreview(latest.file.path)});
      }
    }).catch(() => { if (home.isConnected) body.createEl("p", {text:"Could not load this home. You can still browse its files."}); });
  }

  private renderContext(): DashboardRenderContext {
    if (!this.data) throw new Error("Dashboard data is not ready.");
    const allFiles = this.route === "all-files"
      ? buildVaultFolderListing(this.app.vault, this.allFilesFolderPath, (file) => this.toDashboardFileItem(file))
      : null;
    if (allFiles) this.allFilesFolderPath = allFiles.path;
    return {
      allFiles,
      allFilesQuery: this.allFilesQuery,
      openAllFiles: () => {
        this.folderHomeBrowseKey = "";
        this.allFilesFolderPath = "";
        this.allFilesQuery = "";
        this.navigate("all-files");
        this.focusAllFilesHeading();
      },
      selectVaultFolder: (path) => this.selectVaultFolder(path),
      folderHomeAvailable: (path) => {
        const folder = path ? this.app.vault.getFolderByPath(path) : this.app.vault.getRoot();
        return !!folder && this.companionEntryIsLive(folder) && this.folderHomeBrowseKey !== this.folderHomeKey(path);
      },
      renderFolderHome: (parent, path, name, back, browse) => this.renderFolderHome(parent, path, name, back, browse),
      browseFolderHomeFiles: (path) => {
        this.folderHomeBrowseKey = this.folderHomeKey(path);
        this.renderContent();
        this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-folder-heading")?.focus({preventScroll:true});
      },
      showFolderHomeButton: (parent, path) => {
        if (this.folderHomeBrowseKey !== this.folderHomeKey(path)) return;
        const note = this.folderHomeFile(path);
        createButton(parent, {label:note ? this.usesLiveOverview(note) ? "Program Overview" : "Folder Home" : "Folder Overview", icon:"house", onClick:() => {
          this.folderHomeBrowseKey = "";
          this.renderContent();
          this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-folder-home h3")?.focus({preventScroll:true});
        }});
      },
      data: this.data,
      taskboard: this.taskboard,
      htmlCatalog: {
        catalog: this.htmlCatalog,
        query: this.renderState.query,
        page: this.htmlCatalogPage,
        mobile: usesMobileHtmlViewer(Platform),
        generating: this.htmlThumbnailsGenerating,
        onPage: (page) => {
          this.htmlCatalogPage = page;
          this.renderContent();
          this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-html-toolbar h2")?.focus();
        },
        refresh: () => void this.htmlCatalogFeed.refresh(),
        generate: () => void this.refreshHtmlThumbnails(),
        open: (path) => {
          if (this.route === "html" && this.htmlCatalog.items.some((item) => item.path === path)) void this.openHtml(path);
        },
        browseFileFolder: (path) => this.browseFileFolder(path),
        thumbnail: (path) => readLocalCatalogThumbnail(this.app, path, this.plugin.settings.htmlThumbnailFolder),
      },
      fileReview: this.plugin.fileReview.snapshot,
      reviewFilters: this.reviewFilters,
      reviewFiltersChanged: () => this.updateReviewNextButton(),
      fileReviewRefreshing: this.fileReviewRefreshing,
      refreshReviewFiles: () => void this.refreshReviewFiles(),
      openReviewFile: (row) => void this.openReviewFile(row),
      moveReviewFile: (row) => {
        if (row.file) {
          new FileReviewFolderModal(this.app, row, this.plugin.fileReview, async () => {
            this.refreshFileReview();
            if (this.activePreviewFile === row.file) await this.restoreActivePreview();
          }).open();
        }
      },
      settings: this.plugin.settings,
      state: this.renderState,
      activePreviewPath: this.activePreviewFile?.path ?? this.pendingPreviewPath,
      folderRailId: this.folderRailId,
      folderRailCollapsed: this.effectiveFolderRailCollapsed(),
      setFolderRailCollapsed: (collapsed) => {
        this.folderRailCollapsed = collapsed;
        this.syncFolderRailAttribute();
        void this.app.workspace.requestSaveLayout?.();
      },
      showFolderRoots: () => this.showFolderRoots(),
      folderContentsTab: (path) => this.folderContentsChoice?.path === path ? this.folderContentsChoice.tab : "files",
      setFolderContentsTab: (path, tab) => { this.folderContentsChoice = { path, tab }; },
      clearSearch: () => {
        this.renderState.query = "";
        this.htmlCatalogPage = 0;
        if (this.searchInputEl) this.searchInputEl.value = "";
        this.renderContent();
        this.searchInputEl?.focus({ preventScroll: true });
      },
      navigate: (route) => this.navigate(route),
      openFile: (path) => void this.openPreview(path),
      newNote: (folder) => this.newNoteInFolder(folder),
      newFolder: (folder) => this.newFolderInFolder(folder),
      browseFileFolder: (path) => this.browseFileFolder(path),
      openBookmark: (bookmark) => void this.openBookmark(bookmark),
      openExternal: (url) => this.openExternal(url),
      capture: (commandId, label) => this.plugin.executeCapture(commandId, label),
      openTalkToVault: () => void this.plugin.openTalkToVault(this.leaf),
      openDailyNote: () => void this.openDailyNote(),
      selectArea: (path) => {
        const area = [this.data?.areasRoot, ...(this.data?.areas ?? [])].find(
          (candidate) => candidate?.path === path
        );
        if (!area) return;
        this.renderState.selectedAreaPath = area.path;
        this.renderState.selectedAreaFolderPath = area.path;
        this.focusFolderHeading();
      },
      selectAreaFolder: (path) => {
        const areaRoots = this.data
          ? [...this.data.areas, this.data.areasRoot]
          : [];
        const area = areaRoots
          .sort((left, right) => right.path.length - left.path.length)
          .find((candidate) => pathIsWithin(path, candidate.path));
        if (!area) return;
        this.renderState.selectedAreaPath = area.path;
        this.renderState.selectedAreaFolderPath = resolveProgramFolderPath(area, path);
        this.focusFolderHeading();
      },
      selectProgram: (path) => {
        this.folderHomeBrowseKey = "";
        this.renderState.selectedProgramPath = path;
        this.renderState.selectedProgramFolderPath = path;
        this.focusFolderHeading();
      },
      selectProgramFolder: (path) => {
        const program = this.data?.programs.find((candidate) =>
          pathIsWithin(path, candidate.path)
        );
        if (!program) return;
        this.folderHomeBrowseKey = "";
        this.renderState.selectedProgramPath = program.path;
        this.renderState.selectedProgramFolderPath = resolveProgramFolderPath(
          program,
          path
        );
        this.focusFolderHeading();
      },
      selectTaskFolder: (path) => {
        const root = this.data?.taskFolders.find((folder) => folder.path === path);
        if (!root) return;
        this.renderState.selectedTaskFolderPath = root.path;
        this.renderState.selectedTaskSubfolderPath = root.path;
        this.renderState.query = "";
        this.htmlCatalogPage = 0;
        if (this.searchInputEl) this.searchInputEl.value = "";
        this.focusFolderHeading();
      },
      selectTaskSubfolder: (path) => {
        const root = this.data?.taskFolders.find((folder) => folder.path === this.renderState.selectedTaskFolderPath);
        if (!root || !pathIsWithin(path, root.path)) return;
        this.renderState.selectedTaskSubfolderPath = resolveProgramFolderPath(root, path);
        this.focusFolderHeading();
      },
      copyFullFolderPath: path => void this.copyFullBrowserFolderPath(path),
      copyFolderPath: (path, fullPath) => void this.copyCurrentFolderPath(path, fullPath),
      selectAiQueue: (key) => {
        this.renderState.selectedAiQueue = key;
        this.renderContent();
      },
      setRecentFilter: (filter) => {
        this.renderState.recentFilter = filter;
        this.renderContent();
      },
      setBookmarkFilter: (filter) => {
        this.renderState.bookmarkFilter = filter;
        this.renderContent();
      },
      copyTemplate: (id) => void copyText(this.plugin.settings.clipboardTemplates[id]),
      updateTemplate: (id, value) => this.updateTemplate(id, value),
      resetTemplate: (id) => void this.resetTemplate(id),
      setTheme: (theme) => void this.setTheme(theme),
      setDarkPalette: (palette) => void this.plugin.setDarkPalette(palette),
      setShellTheme: (enabled) => void this.setShellTheme(enabled),
      setGlassHomeCards: (enabled) => void this.plugin.setGlassHomeCards(enabled),
      openNativeSettings: () => this.openNativeSettings(),
    };
  }

  private async openHtml(path: string): Promise<void> {
    // The catalog, ordinary lists, and internal links share the same reader.
    // The explicit Open in tab button remains the opt-in native viewer.
    await this.openPreview(path);
  }

  private async openReviewFile(row: ReviewRow): Promise<void> {
    const file = getLiveReviewFile(this.app, row);
    if (!file || !this.canPreviewPath(file.path)) {
      new Notice("That file moved or is not available. Refresh File Review.");
      await this.plugin.fileReview.refresh();
      this.refreshFileReview();
      return;
    }
    await this.openPreview(file.path);
  }

  private canPreviewPath(path: string): boolean {
    if (!path || isOfficeLockFile(path) || isSensitivePath(path)) return false;
    if (!isExcludedPath(path)) return true;
    // Retain the existing HTML catalog/mobile eligibility and the narrow
    // File Review inbox exception; never widen general vault search.
    if (isMobileHtmlPath(path) && (usesMobileHtmlViewer(Platform) ||
      (this.route === "html" && this.htmlCatalog.items.some(item => item.path === path)))) return true;
    return this.route === "file-review" && !!reviewInbox(path) &&
      !path.split("/").some(part => part.startsWith(".") || part === "node_modules") &&
      this.plugin.fileReview.snapshot.rows.some(row =>
        row.currentPath === path && getLiveReviewFile(this.app, row)?.path === path);
  }

  private async refreshHtmlThumbnails(): Promise<void> {
    if (this.htmlThumbnailsGenerating) return;
    this.htmlThumbnailsGenerating = true;
    this.renderContent();
    try {
      if (!(Platform.isDesktopApp && Platform.isMacOS)) {
        new Notice("Thumbnail generation is available on the desktop Mac only.");
        return;
      }
      // Preserve the existing explicitly configured generation boundary. Never run
      // Quick Look on every entry just because the Viewer chooser now lists it.
      const catalogPaths = new Set(this.htmlCatalog.items.map(({ path }) => path));
      const configured = this.plugin.settings.htmlHomePages.filter((path) => catalogPaths.has(normalizeVaultPath(path)));
      const source = await buildHtmlGallerySnapshot(
        this.app, this.plugin.settings.htmlRoots, this.plugin.settings.htmlThumbnailFolder, configured
      );
      if (this.route !== "html") return;
      const result = await generateHtmlThumbnails(this.app,
        source.items.filter((item) => this.htmlCatalog.items.some(({ path }) => path === item.path)),
        { isDesktopMac: true, force: true });
      await this.htmlCatalogFeed.refresh();
      if (result.status === "unavailable") {
        new Notice(result.reason || "HTML preview generation is unavailable on this device.");
      } else if (result.failed > 0) {
        new Notice(
          `Updated ${result.generated} HTML preview${result.generated === 1 ? "" : "s"}; ${result.failed} could not be generated.`
        );
      } else if (result.generated > 0) {
        new Notice(
          `Updated ${result.generated} HTML preview${result.generated === 1 ? "" : "s"}.`
        );
      } else {
        new Notice("HTML previews are already current.");
      }
    } catch {
      new Notice("HTML previews could not be updated. Existing previews were kept.");
    } finally {
      this.htmlThumbnailsGenerating = false;
      this.renderContent();
    }
  }

  async goHome(): Promise<void> {
    await this.closePreview({ restoreFocus: false });
    this.navigate("home", false);
    if (Platform.isMobile) this.contentEl.scrollTo({top: 0});
    this.contentRegionEl?.scrollTo({top: 0});
  }

  private navigate(route: DashboardRoute, closeFile = true): void {
    if (this.route === route) {
      if (Platform.isMobile) {
        if (route === "areas" || route === "programs" || route === "task-folders") this.showFolderRoots();
        else this.contentEl.scrollTo({top:0});
      }
      return;
    }
    if (closeFile) void this.closePreview({ restoreFocus: false });
    const previousRoute = this.route;
    this.route = route;
    this.mobileRootsOnly = false;
    this.mobileFolderDetail = false;
    this.syncHtmlCatalog();
    this.syncAllFilesQuery(previousRoute);
    this.renderRouteTabs();
    this.renderMobileDock();
    this.renderContent();
    if (Platform.isMobile) this.mobileFolderScroller().scrollTo({top:0});
    else this.contentRegionEl?.scrollTo({ top: 0 });
  }

  private syncHtmlCatalog(): void {
    this.htmlCatalogPage = 0;
    this.htmlCatalog = emptyCatalog("loading");
    if (this.route === "html") this.htmlCatalogFeed.start();
    else this.htmlCatalogFeed.stop();
  }

  private syncAllFilesQuery(previousRoute: DashboardRoute): void {
    if (!this.searchInputEl || (this.route !== "all-files" && previousRoute !== "all-files")) return;
    this.searchInputEl.value = this.route === "all-files" ? this.allFilesQuery : this.renderState.query;
    this.searchInputEl.setAttribute("placeholder", this.route === "all-files" ? "Filter this folder" : "Search this tab");
  }

  private selectVaultFolder(path: string): void {
    if (this.route !== "all-files") return;
    const browse = this.folderHomeBrowseKey === this.folderHomeKey(this.allFilesFolderPath);
    const folder = resolveVaultBrowserFolder(this.app.vault, path);
    this.allFilesFolderPath = folder.isRoot() ? "" : folder.path;
    this.folderHomeBrowseKey = browse ? this.folderHomeKey(this.allFilesFolderPath) : "";
    this.allFilesQuery = "";
    this.syncAllFilesQuery("all-files");
    this.renderContent();
    if (Platform.isMobile) this.mobileFolderScroller().scrollTo({ top: 0 });
    else this.contentRegionEl?.scrollTo({ top: 0 });
    this.focusAllFilesHeading();
  }

  private focusAllFilesHeading(): void {
    this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-all-files .fjg-vcc-folder-heading")?.focus({ preventScroll: true });
  }

  private showFolderRoots(): void {
    if (this.route === "task-folders") {
      this.renderState.selectedTaskFolderPath = "";
      this.renderState.selectedTaskSubfolderPath = "";
    } else {
      this.mobileRootsOnly = true;
      this.mobileFolderDetail = false;
    }
    this.renderState.query = "";
    if(this.searchInputEl)this.searchInputEl.value="";
    this.renderContent();
    if (Platform.isMobile) this.mobileFolderScroller().scrollTo({top:0});
    else this.contentRegionEl?.scrollTo({top:0});
    this.contentRegionEl?.querySelector<HTMLElement>(this.route === "task-folders" ? ".fjg-vcc-folder-rail .fjg-vcc-select-row" : ".fjg-vcc-folder-rail button")?.focus({preventScroll:true});
  }

  private syncFolderRailAttribute(): void {
    const taskRoute = this.route === "task-folders";
    const activeRoute = taskRoute || this.route === "areas" || this.route === "programs";
    const searching = Boolean(this.renderState.query.trim());
    const folderBrowserVisible = taskRoute || !searching;
    const rootsOnly = taskRoute ? searching || !this.renderState.selectedTaskFolderPath : this.mobileRootsOnly;
    const folderDetail = taskRoute ? !rootsOnly : this.mobileFolderDetail;
    if (activeRoute && folderBrowserVisible && rootsOnly) this.rootEl?.setAttribute("data-folder-picker", "true");
    else this.rootEl?.removeAttribute("data-folder-picker");
    if (activeRoute && folderBrowserVisible && folderDetail) this.rootEl?.setAttribute("data-folder-drill-down", "true");
    else this.rootEl?.removeAttribute("data-folder-drill-down");
    if (Platform.isMobile && activeRoute && folderBrowserVisible && rootsOnly) {
      this.rootEl?.setAttribute("data-mobile-folder-roots", "true");
    } else this.rootEl?.removeAttribute("data-mobile-folder-roots");
    if (Platform.isMobile && activeRoute && folderBrowserVisible && folderDetail) {
      this.rootEl?.setAttribute("data-mobile-folder-detail", "true");
    } else {
      this.rootEl?.removeAttribute("data-mobile-folder-detail");
    }
    if (activeRoute && folderBrowserVisible && (!taskRoute || !rootsOnly) && this.effectiveFolderRailCollapsed()) {
      this.rootEl?.setAttribute("data-folder-rail-collapsed", "true");
    } else {
      this.rootEl?.removeAttribute("data-folder-rail-collapsed");
    }
  }

  private mobileRootsOnly = false;
  private mobileFolderDetail = false;

  private folderBrowserWidth(): number {
    return this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-program-layout")?.clientWidth || this.contentRegionEl?.clientWidth || 0;
  }

  private effectiveFolderRailCollapsed(): boolean {
    if (this.route === "task-folders" && (!this.renderState.selectedTaskFolderPath || this.renderState.query.trim())) {
      return false; // The Tasks picker is the only content until a root is selected.
    }
    if (this.mobileRootsOnly) return false; // Explicit Back to list, not a preference change.
    return this.folderRailCollapsed;
  }

  private focusFolderHeading(): void {
    this.folderContentsChoice = null;
    if (this.route !== "task-folders") {
      this.mobileRootsOnly = false;
      this.mobileFolderDetail = true;
    }
    this.renderContent();
    if (Platform.isMobile && this.route !== "task-folders") {
      const path = this.currentFolderPath();
      if (path) window.dispatchEvent(new CustomEvent("fjg-vcc-folder-context", { detail: { path } }));
    }
    const route = this.route;
    window.setTimeout(() => {
      if (route !== this.route) return;
      const heading = this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-folder-heading");
      heading?.focus({ preventScroll: true });
      if (Platform.isMobile || this.folderBrowserWidth() < 560) {
        this.contentRegionEl?.querySelector<HTMLElement>(".fjg-vcc-folder-toolbar")
          ?.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior });
      }
    }, 0);
  }

  private renderLoading(): void {
    if (!this.contentRegionEl) return;
    this.contentRegionEl.empty();
    const state = this.contentRegionEl.createDiv({ cls: "fjg-vcc-loading", attr: { role: "status" } });
    createIcon(state, "loader-circle");
    state.createEl("strong", { text: "Indexing live vault data" });
    state.createEl("p", { text: "Areas, programs, queues, files, bookmarks, people, and tasks are being refreshed." });
  }

  private renderFailure(message: string): void {
    if (!this.contentRegionEl) return;
    this.contentRegionEl.empty();
    const state = this.contentRegionEl.createDiv({ cls: "fjg-vcc-empty", attr: { role: "alert" } });
    createIcon(state, "triangle-alert", "fjg-vcc-empty-icon");
    state.createEl("strong", { text: "Dashboard refresh failed" });
    state.createEl("p", { text: message });
    createButton(state, {
      label: "Try again",
      icon: "refresh-cw",
      className: "fjg-vcc-button is-primary",
      onClick: () => void this.refresh(true),
    });
  }

  private handleKeyboard(event: KeyboardEvent): void {
    if (!this.rootEl || !this.rootEl.isConnected) return;
    if (this.app.workspace.getActiveViewOfType(VaultControlCenterView) !== this) return;
    const target = event.target as HTMLElement | null;
    // Native modals (including Move) own their keyboard input outside this view.
    if (!target || !this.rootEl.contains(target)) return;
    const isEditing = target?.matches("input, textarea, select, [contenteditable='true']") ?? false;
    if (
      event.key === "Escape" &&
      !isEditing &&
      (this.activePreviewFile || this.pendingPreviewPath)
    ) {
      event.preventDefault();
      void this.closePreview();
      return;
    }
    if (event.key === "/" && !isEditing && this.route !== "automations") {
      event.preventDefault();
      this.searchInputEl?.focus();
    }
  }

  private browseFileFolder(path: string): void { this.plugin.browseFileFolder(this.leaf, path); }

  private newNoteInFolder(folderPath: string): void {
    const vault = this.app.vault;
    const getFolder = () => folderPath ? vault.getFolderByPath(folderPath) : vault.getRoot();
    const folder = getFolder();
    if (!folder || isExcludedPath(folderPath) || isSensitivePath(folderPath)) {
      new Notice("That folder is not available.");
      return;
    }
    const route = this.route;
    new NewNoteModal(this.app, folderPath, async input => {
      const name = newMarkdownFilename(input);
      if (getFolder() !== folder) throw new Error("This folder was moved or removed. Reopen it first.");
      const path = folderPath ? `${folderPath}/${name}` : name;
      if (isExcludedPath(path) || isSensitivePath(path)) throw new Error("This name is hidden by the dashboard. Choose a different name.");
      const key = (value: string) => value.normalize("NFC").toLowerCase();
      if (folder.children.some(entry => key(entry.name) === key(name))) {
        throw new Error("A note with that name already exists in this folder.");
      }
      // Vault.create rejects collisions rather than overwriting existing data.
      return await vault.create(path, "");
    }, file => {
      if (!this.rootEl || this.route !== route || this.leaf.view !== this) {
        new Notice(`Created ${file.name}.`);
        return;
      }
      this.folderContentsChoice = { path: folderPath, tab: "files" };
      void this.openPreview(file.path, { markdownMode: "edit" });
    }).open();
  }

  private newFolderInFolder(folderPath: string): void {
    const vault = this.app.vault;
    const getFolder = () => folderPath ? vault.getFolderByPath(folderPath) : vault.getRoot();
    const parent = getFolder();
    if (!parent || !this.companionEntryIsLive(parent)) {
      new Notice("That folder is not available.");
      return;
    }
    new NewFolderModal(this.app, folderPath, async input => {
      const name = newFolderName(input);
      if (getFolder() !== parent || !this.companionEntryIsLive(parent)) {
        throw new Error("This folder was moved or removed. Reopen it first.");
      }
      const path = folderPath ? `${folderPath}/${name}` : name;
      if (isExcludedPath(path) || isSensitivePath(path)) throw new Error("This name is hidden by the dashboard. Choose a different name.");
      const key = (value: string) => value.normalize("NFC").toLowerCase();
      if (parent.children.some(entry => key(entry.name) === key(name)) || vault.getAbstractFileByPath(path)) {
        throw new Error("A file or folder with that name already exists in this folder.");
      }
      return await vault.createFolder(path);
    }, folder => {
      // Preserve the open folder tree and preview. The vault create event refreshes
      // all dashboard views; rerender this live inventory immediately as well.
      if (this.rootEl && this.leaf.view === this) this.renderContent();
      new Notice(`Created folder ${folder.name}.`);
    }).open();
  }

  private async openPreview(
    path: string,
    options: PreviewOpenOptions = {}
  ): Promise<void | "saved"> {
    if (
      options.htmlOpenRequestId !== undefined &&
      options.htmlOpenRequestId !== this.htmlOpenRequestId
    ) {
      return;
    }
    if (options.htmlOpenRequestId === undefined) {
      this.htmlOpenRequestId += 1;
    }
    const normalizedPath = normalizeVaultPath(path);
    if (
      !this.canPreviewPath(normalizedPath)
    ) {
      new Notice("That file is not available from the dashboard.");
      return;
    }

    const target = this.app.vault.getAbstractFileByPath(normalizedPath);
    if (!(target instanceof TFile)) {
      new Notice("That file is no longer available.");
      return;
    }

    // A saved homepage is an interactive VCC view, not an HTML attachment.
    // Don't steal focus on session restore or when navigating preview history.
    if (!options.homepage && options.recordHistory !== false && target.extension === "html" &&
        target.stat.size <= HOME_LIMIT && this.plugin.homepages) {
      const request = this.htmlOpenRequestId;
      const marked = await this.app.vault.cachedRead(target).then(raw=>raw.startsWith(HOME_MARKER),()=>false);
      if (request !== this.htmlOpenRequestId || target.path !== normalizedPath ||
          this.app.vault.getAbstractFileByPath(normalizedPath) !== target) return;
      if (marked) {
        await this.plugin.homepages.open(normalizedPath, this.leaf);
        return "saved";
      }
    }

    const liveKey = options.homepage?.inline ? "inline-homepage" : this.currentLiveOverviewKey();
    if (liveKey && (!this.liveReturn || this.rootEl?.getAttribute("data-preview-mode") !== "overlay")) {
      this.liveReturn = { key: liveKey, host: this.mobileFolderScroller().scrollTop, region: this.contentRegionEl?.scrollTop ?? 0 };
    }

    const activeElement = this.contentEl.ownerDocument.activeElement;
    const ownerHTMLElement = this.contentEl.ownerDocument.defaultView?.HTMLElement;
    if (
      options.focus !== false &&
      ownerHTMLElement &&
      activeElement instanceof ownerHTMLElement &&
      this.contentRegionEl?.contains(activeElement)
    ) {
      this.previewReturnFocusEl = activeElement;
    }

    if (this.route === "file-review") {
      this.reviewOrder = this.currentReviewPaths();
      this.reviewAnchor = target.path;
    }
    if (!this.activePreviewFile) this.previewBrowserCollapsed = this.plugin.hasQuickActions;
    const fileChanged = this.activePreviewFile?.path !== target.path;
    if (options.navigation === "follow-link" && this.activePreviewFile && fileChanged) {
      this.previewBackStack.push({
        file: this.activePreviewFile,
        scrollTop: this.previewPaneEl?.querySelector(".fjg-vcc-preview-body")?.scrollTop ?? 0,
      });
      if (this.previewBackStack.length > 30) this.previewBackStack.shift();
    } else if (!options.navigation) {
      this.previewHomepage = options.homepage;
      this.previewBackStack = [];
    }
    this.activePreviewFile = target;
    this.pendingPreviewPath = target.path;
    if (options.markdownMode || fileChanged) this.markdownPaneMode = options.markdownMode ?? "preview";
    if (options.recordHistory !== false) this.recordPreviewHistory(target);
    this.syncPreviewSelection();
    await this.renderPreview(target, options.focus !== false);
  }

  private renderPreviewBack(header: HTMLElement): void {
    const previous = this.previewBackStack.at(-1);
    const destination = previous ? "Back to " + previous.file.basename
      : this.previewHomepage ? "Back to saved homepage" : "Back to the dashboard";
    createButton(header, {
      label: "Back",
      icon: "arrow-left",
      className: "fjg-vcc-preview-back",
      ariaLabel: destination,
      title: destination,
      onClick: () => void this.goBackInPreview(),
    });
  }

  private async goBackInPreview(): Promise<void> {
    if (!this.activePreviewFile && !this.pendingPreviewPath) return;
    let step: (typeof this.previewBackStack)[number] | undefined;
    while ((step = this.previewBackStack.pop())) {
      if (!this.companionEntryIsLive(step.file)) continue;
      await this.openPreview(step.file.path, { navigation: "back", recordHistory: false });
      if (this.activePreviewFile === step.file) {
        const body = this.previewPaneEl?.querySelector(".fjg-vcc-preview-body");
        if (body) body.scrollTop = step.scrollTop;
      }
      return;
    }
    await this.closePreview();
  }

  private async keepCurrentMarkdownPreview(): Promise<boolean> {
    const rendered = this.markdownPreview;
    if (!rendered || !rendered.body.isConnected || this.activePreviewFile !== rendered.file ||
        this.markdownPaneMode !== "preview") return false;
    const path = rendered.path;
    if (this.app.vault.getAbstractFileByPath(path) !== rendered.file) return false;
    try {
      // Vault writes refresh the dashboard. Keep the rendered note if the only
      // changes were the checkboxes we already updated in that same DOM.
      do {
        await this.previewTaskWrites.get(path);
        if (this.markdownPreview !== rendered) return true; // user already navigated
        const current = await this.app.vault.read(rendered.file);
        if (this.markdownPreview !== rendered) return true;
        if (!this.previewTaskWrites.has(path)) {
          return current === rendered.source && rendered.file.path === path;
        }
      } while (true);
    } catch {
      return this.markdownPreview !== rendered;
    }
  }

  private async restoreActivePreview(): Promise<void> {
    const path = normalizeVaultPath(
      this.activePreviewFile?.path || this.pendingPreviewPath
    );
    if (!path) return;
    if (!this.canPreviewPath(path)) {
      await this.closePreview({ restoreFocus: false });
      return;
    }
    const target = this.app.vault.getAbstractFileByPath(path);
    if (!(target instanceof TFile)) {
      this.activePreviewFile = null;
      this.pendingPreviewPath = path;
      await this.renderMissingPreview(path);
      return;
    }
    if (!this.activePreviewFile) this.previewBrowserCollapsed = this.plugin.hasQuickActions;
    this.activePreviewFile = target;
    this.pendingPreviewPath = target.path;
    await this.renderPreview(target, false);
  }

  private currentReviewPaths(): string[] {
    return filterReviewRows(this.plugin.fileReview.snapshot,
      [this.renderState.query, this.reviewFilters.query].filter(Boolean).join(" "), this.reviewFilters.folder)
      .map(row => row.currentPath!).filter(path => !!this.app.vault.getAbstractFileByPath(path));
  }

  private nextReviewFilePath(): string | null {
    const paths = this.currentReviewPaths();
    const currentPath = this.activePreviewFile?.path;
    return nextReviewPath(paths, currentPath && paths.includes(currentPath) ? currentPath : this.reviewAnchor, this.reviewOrder);
  }

  private updateReviewNextButton(): void {
    const button = this.previewPaneEl?.querySelector<HTMLButtonElement>(".fjg-vcc-preview-next");
    if (button) button.disabled = !!this.previewMoveFile || !this.nextReviewFilePath();
  }

  private async openNextReviewFile(): Promise<void> {
    if (this.previewMoveFile) return;
    await this.plugin.fileReview.refresh();
    this.refreshFileReview();
    const path = this.nextReviewFilePath();
    if (path) await this.openPreview(path);
    else new Notice("No more files match this review queue.");
  }

  private movePreviewFile(file: TFile, path: string, ctime: number): void {
    if (this.previewMoveFile) return;
    if (this.activePreviewFile !== file || file.path !== path || file.stat.ctime !== ctime || this.app.vault.getAbstractFileByPath(path) !== file) {
      new Notice("That file is no longer available. Refresh and select it again.");
      return;
    }
    this.previewMoveFile = file;
    this.updateReviewNextButton();
    const button = this.previewPaneEl?.querySelector<HTMLButtonElement>(".fjg-vcc-preview-move");
    if (button) button.disabled = true;
    const settle = () => {
      this.previewMoveFile = null;
      this.updateReviewNextButton();
      const current = this.previewPaneEl?.querySelector<HTMLButtonElement>(".fjg-vcc-preview-move");
      if (current) current.disabled = false;
    };
    try {
      new FileReviewFolderModal(
        this.app,
        { file, path, ctime },
        this.plugin.fileReview,
        async () => {
          this.refreshFileReview();
          // Do not reopen a preview the user closed or replaced while choosing.
          if (this.activePreviewFile === file) await this.restoreActivePreview();
        },
        settle,
      ).open();
    } catch (error) {
      settle();
      new Notice(error instanceof Error ? error.message : "The destination picker could not open.");
    }
  }

  requestPreviewTrash(file: TFile): boolean {
    const path = file.path;
    const selected = () => this.activePreviewFile === file &&
      !!this.previewPaneEl && !this.previewMoveFile && this.canPreviewPath(path) &&
      this.app.vault.getAbstractFileByPath(path) === file;
    if (!selected()) {
      new Notice("That file is no longer available. Select it again.");
      return false;
    }
    new FileTrashModal(this.app, file, selected, async () => {
      await this.previewTaskWrites.get(path);
      // Finish the embedded editor before touching the file, then the modal
      // rechecks identity and active selection after the asynchronous flush.
      if (selected() && this.markdownPaneMode === "edit") await this.setMarkdownPaneMode(file, "preview");
    }, async deletedPath => {
      this.previewHistory = this.previewHistory.filter(p => p !== deletedPath);
      this.previewBackStack = this.previewBackStack.filter(step => step.file !== file);
      if (this.activePreviewFile === file) await this.goBackInPreview();
      await this.refreshWhenVisible();
      this.plugin.notifyCompanion(this.leaf);
    }).open();
    return true;
  }

  private async renderPreview(file: TFile, focus: boolean): Promise<void> {
    const pane = this.previewPaneEl;
    if (!pane) return;

    const requestId = ++this.previewRequestId;
    this.disposePreviewComponent();
    await this.previewTaskWrites.get(file.path);
    if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
    await this.nativeMarkdownEditor.dispose();
    if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
    pane.empty();
    pane.hidden = false;
    pane.setAttribute("aria-hidden", "false");
    this.rootEl?.setAttribute("data-preview-open", "true");

    const header = pane.createEl("header", { cls: "fjg-vcc-preview-header" });
    this.renderPreviewBack(header);
    const headingGroup = header.createDiv({ cls: "fjg-vcc-preview-heading" });
    headingGroup.createSpan({
      cls: "fjg-vcc-preview-kicker",
      text: usesMobileHtmlViewer(Platform) && isMobileHtmlPath(file.path)
        ? `HTML interactive · ${MOBILE_HTML_BUILD}`
        : file.extension.toLocaleLowerCase() === "md" && this.markdownPaneMode === "edit"
          ? "MD editor"
          : `${file.extension.toLocaleUpperCase() || "FILE"} preview`,
    });
    const headingId = `fjg-vcc-preview-title-${requestId}`;
    const previewTitle = isProgramOverview(file) ? "Program Overview" : normalizeFileTitle(file.name) || file.name;
    const heading = headingGroup.createEl("h2", {
      cls: "fjg-vcc-preview-title",
      attr: { id: headingId, tabindex: "-1", title: previewTitle },
    });
    heading.createSpan({ cls: "fjg-vcc-preview-title-label", text: previewTitle });
    bindFileFolderGesture(heading, file.path, (path) => this.browseFileFolder(path));
    const pathId = `${headingId}-file-details`;
    const detailsButton = createButton(heading, {
      label: previewTitle,
      className: "fjg-vcc-preview-details-toggle",
      ariaLabel: `${previewTitle}, file details`,
      title: "Show or hide the full file path",
      onClick: () => {
        const expanded = pathBar.toggleAttribute("data-file-details-open");
        detailsButton.setAttribute("aria-expanded", String(expanded));
      },
    });
    detailsButton.setAttribute("aria-expanded", "false");
    detailsButton.setAttribute("aria-controls", pathId);
    createIcon(detailsButton, "chevron-down");
    pane.setAttribute("aria-labelledby", headingId);
    pane.removeAttribute("aria-label");

    const actions = header.createDiv({ cls: "fjg-vcc-preview-actions" });
    const showKeyboardButton = Platform.isMobile && this.markdownPaneMode === "edit" &&
      file.extension.toLocaleLowerCase() === "md";
    if (showKeyboardButton) {
      const keyboardButton = createButton(actions, {
        label: "Hide keyboard",
        icon: "keyboard-off",
        className: "fjg-vcc-button fjg-vcc-preview-hide-keyboard",
        title: "Hide keyboard without leaving edit mode",
        onClick: () => { hideEmbeddedEditorKeyboard(body); },
      });
      // Keep focus in the editor until the button's action deliberately blurs it.
      keyboardButton.addEventListener("mousedown", (event) => event.preventDefault());
    }
    if (file.extension.toLocaleLowerCase() === "md") {
      const editing = this.markdownPaneMode === "edit";
      createButton(actions, {
        label: editing ? "Preview" : "Edit",
        icon: editing ? "eye" : "pencil",
        className: "fjg-vcc-button fjg-vcc-preview-mode-toggle",
        ariaLabel: editing
          ? "Switch this note back to preview"
          : "Edit this note in Obsidian's native editor",
        title: editing ? "Preview" : "Edit",
        onClick: () => void this.setMarkdownPaneMode(
          file,
          editing ? "preview" : "edit"
        ),
      });
    }
    // Connected object tabs are opt-in: keep the normal full-width note reader
    // (and a mounted native editor) intact while the related view is visible.
    const registry=(this.app as typeof this.app & {plugins?:{getPlugin?:(id:string)=>unknown}}).plugins;
    const captureProvider=registry?.getPlugin?.("fjg-capture-relate");
    const connectionBridge=file.extension.toLowerCase()==="md" ? captureObjectBridge(captureProvider) : null;
    let connectedOpen=false, connectedMount:HTMLElement|undefined, connectedDispose:(()=>void)|undefined;
    const openConnectedSource=async(path:string, anchor?:string)=>{
      const target=this.app.vault.getFileByPath(path);
      if(!target||!this.canPreviewPath(path)){new Notice("The linked file is no longer available.");return;}
      await this.openPreview(target.path,{navigation:"follow-link"});
      if(anchor?.startsWith("^")&&this.activePreviewFile===target){
        const id=anchor.slice(1);
        if(!/^[A-Za-z0-9-]+$/.test(id))return;
        const currentBody=this.previewPaneEl?.querySelector(".fjg-vcc-preview-body");
        const match=Array.from(currentBody?.querySelectorAll<HTMLElement>("[data-fjg-cr-block-id]")??[])
          .find(el=>el.dataset.fjgCrBlockId===id);
        if(match){match.scrollIntoView({block:"center"});match.classList.add("fjg-vcc-connected-anchor");}
      }
    };
    const connectionOptions:CaptureObjectOptions={openSource:openConnectedSource,openConnections:()=>showConnections(true),showNote:()=>showConnections(false)};
    const showConnections=(show:boolean)=>{
      if(!connectionBridge||!connectedMount||!this.isCurrentPreviewRequest(requestId,file.path))return;
      connectedOpen=show;
      body.hidden=show;connectedMount.hidden=!show;
      connectButton?.setAttribute("aria-pressed",String(show));
      connectButton?.setAttribute("aria-label",show?"Show note":"Show connected object views");
      if(show&&!connectedDispose)connectedDispose=mountCaptureObject(captureProvider,connectedMount,file.path,this.leaf,connectionOptions);
    };
    const connectButton=connectionBridge?createButton(actions,{
      label:"Connections",icon:"git-branch",className:"fjg-vcc-button fjg-vcc-preview-connections",
      ariaLabel:"Show connected object views",title:"Toggle connected object tabs (Note / Connections)",
      onClick:()=>showConnections(!connectedOpen),
    }):undefined;
    connectButton?.setAttribute("aria-pressed","false");
    if (this.route === "file-review") {
      createButton(actions, {
        label: "Next", icon: "arrow-right", className: "fjg-vcc-button fjg-vcc-preview-next",
        ariaLabel: "Next file in the review queue", title: "Next file in the review queue",
        disabled: !!this.previewMoveFile || !this.nextReviewFilePath(),
        onClick: () => void this.openNextReviewFile(),
      });
    }
    const movePath = file.path;
    const moveCtime = file.stat.ctime;
    createButton(actions, {
      label: "Move",
      icon: "folder-input",
      className: "fjg-vcc-button fjg-vcc-preview-move",
      ariaLabel: `Move ${file.name} to another folder`,
      title: "Move this file",
      disabled: this.previewMoveFile === file,
      onClick: () => this.movePreviewFile(file, movePath, moveCtime),
    });
    createButton(actions, {
      label: "Delete",
      icon: "trash-2",
      className: "fjg-vcc-button fjg-vcc-preview-delete",
      ariaLabel: `Delete ${file.name}`,
      title: "Delete file (move to vault trash)",
      disabled: this.previewMoveFile === file,
      onClick: () => this.requestPreviewTrash(file),
    });
    createButton(actions, {
      label: "Open in tab",
      icon: "external-link",
      className: "fjg-vcc-button fjg-vcc-preview-open-tab",
      title: "Open in tab",
      onClick: () => void this.plugin.openVaultFileInTab(file.path),
    });
    this.createPreviewBrowserToggle(actions);
    const pathBar = pane.createDiv({
      cls: "fjg-vcc-preview-pathbar",
      attr: { id: pathId },
    });
    pathBar.createSpan({ cls: "fjg-vcc-preview-path", text: file.path });
    pathBar.createSpan({
      cls: "fjg-vcc-preview-size",
      text: formatFileSize(file.stat.size),
    });
    const body = pane.createDiv({
      cls: "fjg-vcc-preview-body",
      attr: { tabindex: "0" },
    });
    if(connectionBridge){
      connectedMount=pane.createDiv({cls:"fjg-vcc-preview-body fjg-vcc-connected-object",attr:{"aria-label":"Connected object views"}});
      connectedMount.hidden=true;
    }
    const loading = body.createDiv({
      cls: "fjg-vcc-preview-loading",
      attr: { role: "status" },
    });
    createIcon(loading, "loader-circle");
    loading.createSpan({ text: "Preparing preview…" });

    this.updatePreviewLayoutMode();
    const session = this.addChild(new Component());
    this.previewComponent = session;
    session.register(()=>{connectedDispose?.();connectedDispose=undefined;});

    try {
      const kind = classifyPreviewKind(file.extension);
      if (isMobileHtmlPath(file.path)) {
        await renderMobileHtml(this.app, file, body, session,
          () => this.isCurrentPreviewRequest(requestId, file.path),
          (path) => { void this.openPreview(path, { navigation: "follow-link" }); });
      } else if (kind === "markdown" && this.markdownPaneMode === "edit") {
        body.empty();
        body.removeAttribute("tabindex");
        body.addClass("fjg-vcc-preview-native-editor");
        if (showKeyboardButton) session.register(bindEditorKeyboardSwipe(body));
        await this.nativeMarkdownEditor.mount(body, file.path, focus);
      } else if (
        (kind === "markdown" || kind === "text") &&
        file.stat.size > PREVIEW_TEXT_SIZE_LIMIT
      ) {
        body.empty();
        this.renderPreviewFallback(
          body,
          "Preview limited for this file",
          `This ${formatFileSize(file.stat.size)} file is too large to render safely inside the dashboard.`
        );
      } else {
        await this.renderPreviewContent(kind, file, body, session, requestId);
        if(kind==="markdown"&&this.isCurrentPreviewRequest(requestId,file.path)){
          connectionBridge?.mountReadingCardsV1?.(body,file.path,connectionOptions);
        }
      }
    } catch (error) {
      if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
      body.empty();
      const message = error instanceof Error ? error.message : "The file could not be rendered.";
      this.renderPreviewFallback(body, "Preview unavailable", message, true);
    }

    if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
    this.updatePreviewLayoutMode();
    if (focus && this.markdownPaneMode !== "edit") {
      this.contentEl.ownerDocument.defaultView?.setTimeout(
        () => heading.focus({ preventScroll: true }),
        0
      );
    }
  }

  private async setMarkdownPaneMode(
    file: TFile,
    mode: MarkdownPaneMode
  ): Promise<void> {
    if (this.activePreviewFile?.path !== file.path) return;
    this.markdownPaneMode = mode;
    await this.renderPreview(file, true);
  }

  private createPreviewDashboardToggle(parent: HTMLElement): void {
    const button = createButton(parent, {
      label: "Hide header & tabs",
      icon: "panel-top",
      className: "fjg-vcc-button fjg-vcc-preview-dashboard-toggle",
      onClick: () => {
        this.previewDashboardHidden = !this.previewDashboardHidden;
        this.rootEl?.toggleAttribute("data-preview-dashboard-hidden", this.previewDashboardHidden);
        syncButton();
        void this.app.workspace.requestSaveLayout?.();
      },
    });
    button.setAttribute("aria-controls", `${this.browserRegionId}-header ${this.browserRegionId}-tabs`);
    const syncButton = () => {
      const label = this.previewDashboardHidden ? "Show header & tabs" : "Hide header & tabs";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.setAttribute("aria-expanded", String(!this.previewDashboardHidden));
      const text = button.lastElementChild;
      if (text) text.textContent = label;
    };
    syncButton();
  }

  private bindPreviewTasks(
    file: TFile, body: HTMLElement, session: Component, requestId: number, markdown: string
  ): void {
    const path = file.path;
    // Loose lists wrap the checkbox in a paragraph. Match both render forms.
    const taskRow = (input: HTMLInputElement) => input.closest<HTMLLIElement>("li.task-list-item");
    const tasksIn = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLInputElement>(
      "li.task-list-item input.task-list-item-checkbox[type=checkbox]"
    )).filter(input => (input.parentElement === taskRow(input) ||
      (input.parentElement?.tagName === "P" && input.parentElement.parentElement === taskRow(input))) &&
      !input.closest(".internal-embed, .markdown-embed, .block-language-dataview, .block-language-tasks"));
    const values = (inputs: HTMLInputElement[]) => inputs.map(input =>
      taskRow(input)?.getAttribute("data-task") || "");
    const boxes = tasksIn(body);
    if (!boxes.length) return;
    const offsets = previewTaskOffsets(markdown, this.app.metadataCache.getFileCache(file)?.listItems ?? []);
    const preview = this.markdownPreview;
    let snapshot = markdown;
    const pending: number[] = [];
    let running: Promise<void> | undefined;

    const drain = async () => {
      while (pending.length) {
        const batch = pending.splice(0);
        const before = values(boxes);
        const expected = new Map<number, string>();
        let next = snapshot;
        const probe = new Component();
        probe.load();
        try {
          const toggles = new Set<number>();
          for (const index of batch) {
            if (toggles.has(index)) toggles.delete(index);
            else toggles.add(index);
          }
          for (const index of toggles) {
            const offset = offsets[index];
            const changed = togglePreviewTask(next, offset);
            if (changed === null || (next[offset] === " ") !== (before[index] === "")) {
              throw new Error("These checks could not be matched safely. Reopen the preview and try again.");
            }
            next = changed;
            expected.set(index, next[offset].trim());
          }
          if (!expected.size) continue;

          const target = body.ownerDocument.createElement("div");
          await MarkdownRenderer.render(this.app, next, target, path, probe);
          if (!confirmsPreviewTaskBatch(before, values(tasksIn(target)), expected)) {
            throw new Error("These checks could not be matched safely. Reopen the preview and try again.");
          }
          await this.app.vault.process(file, current => {
            if (file.path !== path || current !== snapshot) {
              throw new Error("The note changed before the checks saved. Reopen it and try those checks again.");
            }
            return next;
          });
          snapshot = next;
          if (preview && this.markdownPreview === preview) preview.source = next;
          for (const [index, state] of expected) {
            const box = boxes[index];
            box.checked = Boolean(state);
            box.toggleAttribute("checked", box.checked);
            taskRow(box)?.setAttribute("data-task", state);
            taskRow(box)?.classList.toggle("is-checked", box.checked);
          }
        } catch (error) {
          for (const index of pending.splice(0)) boxes[index].removeAttribute("aria-busy");
          new Notice(error instanceof Error ? error.message : "Could not save these checks.");
        } finally {
          probe.unload();
          for (const index of batch) {
            if (!pending.includes(index)) boxes[index].removeAttribute("aria-busy");
          }
        }
      }
    };

    session.registerDomEvent(body, "click", (event: MouseEvent) => {
      const index = boxes.indexOf(event.target as HTMLInputElement);
      if (index < 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!this.isCurrentPreviewRequest(requestId, path)) return;
      const status = taskRow(boxes[index])?.getAttribute("data-task") || "";
      if (status && !/^[xX]$/.test(status)) {
        new Notice("Edit the note to change this custom checkbox status.");
        return;
      }
      if (offsets.length !== boxes.length || (offsets[index] ?? -1) < 0) {
        new Notice("This checkbox could not be matched safely. Reopen the preview or use Edit.");
        return;
      }

      pending.push(index);
      boxes[index].setAttribute("aria-busy", "true");
      if (!running) {
        const write: Promise<void> = Promise.resolve().then(drain).finally(() => {
          running = undefined;
          if (this.previewTaskWrites.get(path) === write) this.previewTaskWrites.delete(path);
        });
        running = write;
        this.previewTaskWrites.set(path, write);
      }
    }, { capture: true });
  }

  private createPreviewBrowserToggle(parent: HTMLElement): void {
    const label = this.previewBrowserCollapsed ? "Show files" : "Hide files";
    let button: HTMLButtonElement;
    button = createButton(parent, {
      label,
      icon: "panel-left",
      className: "fjg-vcc-button fjg-vcc-preview-browser-toggle",
      ariaLabel: `${label} while previewing this file`,
      title: label,
      onClick: () => {
        this.previewBrowserCollapsed = !this.previewBrowserCollapsed;
        this.updatePreviewLayoutMode();
        const nextLabel = this.previewBrowserCollapsed ? "Show files" : "Hide files";
        button.setAttribute("aria-label", `${nextLabel} while previewing this file`);
        button.setAttribute("title", nextLabel);
        button.setAttribute("aria-expanded", String(!this.previewBrowserCollapsed));
        const labels = button.querySelectorAll<HTMLSpanElement>("span");
        const textLabel = labels.item(labels.length - 1);
        if (textLabel) textLabel.textContent = nextLabel;
      },
    });
    button.setAttribute("aria-expanded", String(!this.previewBrowserCollapsed));
    button.setAttribute("aria-controls", this.browserRegionId);
  }

  private async renderPreviewContent(
    kind: PreviewKind,
    file: TFile,
    body: HTMLElement,
    session: Component,
    requestId: number
  ): Promise<void> {
    switch (kind) {
      case "markdown": {
        const markdown = await this.app.vault.read(file);
        if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
        body.empty();
        body.addClass("markdown-rendered", "fjg-vcc-preview-markdown");
        session.registerDomEvent(body, "click", (event: MouseEvent) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest<HTMLAnchorElement>("a");
          if (!anchor) return;
          const href = anchor.getAttribute("href") || "";
          if (/^obsidian:\/\/open(?:[/?#]|$)/i.test(href)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            const path = resolveVaultOpenUri(href, this.app.vault.getName());
            const destination = path && (this.app.vault.getFileByPath(path) ??
              this.app.vault.getFileByPath(path + ".md"));
            if (destination && this.canPreviewPath(destination.path)) {
              if (takeFileFolderGesture(event)) this.browseFileFolder(destination.path);
              else void this.openPreview(destination.path, { navigation: "follow-link" });
            } else new Notice("That linked file is not available in this vault.");
            return;
          }
          if (!anchor.classList.contains("internal-link")) return;
          const linkTarget = parseInternalLinkTarget(
            anchor.getAttribute("href"),
            anchor.getAttribute("data-href")
          );
          if (!linkTarget) return;
          const { path } = parseLinktext(linkTarget);
          const destination = this.app.metadataCache.getFirstLinkpathDest(path, file.path);
          if (destination && takeFileFolderGesture(event)) {
            this.browseFileFolder(destination.path);
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          if (destination) void this.openPreview(destination.path, { navigation: "follow-link" });
          else new Notice("That linked file is no longer available.");
        }, { capture: true });
        // Keep properties in storage for Obsidian and preserve original task offsets.
        const source = isProgramOverview(file) ? markdown.slice(getFrontMatterInfo(markdown).contentStart) : markdown;
        await MarkdownRenderer.render(this.app, source, body, file.path, session);
        if (this.isCurrentPreviewRequest(requestId, file.path)) {
          this.markdownPreview = { file, path: file.path, body, source: markdown };
          this.bindPreviewTasks(file, body, session, requestId, markdown);
        }
        return;
      }
      case "text": {
        const text = await this.app.vault.cachedRead(file);
        if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
        body.empty();
        const source = body.createEl("pre", { cls: "fjg-vcc-preview-source" });
        source.createEl("code", { text });
        return;
      }
      case "image": {
        body.empty();
        const figure = body.createEl("figure", { cls: "fjg-vcc-preview-media" });
        const image = figure.createEl("img", {
          attr: {
            src: this.app.vault.getResourcePath(file),
            alt: normalizeFileTitle(file.name) || file.name,
            loading: "eager",
          },
        });
        session.registerDomEvent(image, "error", () => {
          figure.empty();
          this.renderPreviewFallback(
            figure,
            "Image preview unavailable",
            "Use Open in tab to view this image with Obsidian's native viewer.",
            true
          );
        });
        figure.createEl("figcaption", { text: file.name });
        return;
      }
      case "audio":
      case "video": {
        body.empty();
        const media = body.createEl(kind, {
          cls: "fjg-vcc-preview-av",
          attr: {
            src: this.app.vault.getResourcePath(file),
            controls: "",
            preload: "metadata",
            ...(kind === "video" ? { playsinline: "" } : {}),
          },
        });
        session.register(() => {
          media.pause();
          media.removeAttribute("src");
          media.load();
        });
        return;
      }
      case "pdf": {
        // The raw PDF iframe depends on Chromium's PDF plugin, which is absent
        // in Obsidian's iOS WebView. Use Obsidian's local PDF.js embed on both
        // platforms; preserve the VCC leaf and the original document.
        type PdfEmbed = Component & { loadFile(): Promise<void> };
        type EmbedCreator = (info: {
          app: import("obsidian").App;
          containerEl: HTMLElement;
          sourcePath: string;
          linktext: string;
        }, file: TFile, subpath: string) => PdfEmbed;
        const host = this.app as unknown as {
          embedRegistry?: { getEmbedCreator(file: TFile): EmbedCreator | null };
        };
        body.empty();
        body.addClass("fjg-vcc-preview-pdf", "fjg-vcc-preview-native-pdf");
        const creator = host.embedRegistry?.getEmbedCreator(file);
        if (!creator) {
          this.renderPreviewFallback(body, "PDF renderer unavailable",
            "Obsidian's built-in PDF reader is unavailable. Use Open in tab to try the native reader.", true);
          return;
        }
        const status = body.createDiv({ cls: "fjg-vcc-pdf-status", attr: { role: "status" } });
        status.setText("Loading PDF…");
        const container = body.createDiv({
          cls: "fjg-vcc-pdf-embed internal-embed",
          attr: { "aria-label": `PDF preview of ${file.name}` },
        });
        // A numeric embed height enables continuous multi-page scrolling.
        // CSS binds the embed to the real reader height after mobile rotations.
        const height = Math.max(240, Math.floor(body.clientHeight || 480) - 40);
        const embed = creator({ app: this.app, containerEl: container,
          sourcePath: file.path, linktext: file.path }, file, `#height=${height}`);
        session.addChild(embed);
        const ownerWindow = body.ownerDocument.defaultView ?? window;
        let settled = false;
        const isCurrent = () => this.isCurrentPreviewRequest(requestId, file.path);
        const ready = () => {
          if (settled || !isCurrent()) return;
          if (!container.querySelector('.page[data-loaded="true"] canvas, .page .textLayer span')) return;
          settled = true;
          status.detach();
          observer.disconnect();
          ownerWindow.clearTimeout(timeout);
        };
        const observer = new MutationObserver(ready);
        observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-loaded"] });
        const timeout = ownerWindow.setTimeout(() => {
          if (settled || !isCurrent()) return;
          status.setText("PDF preview is taking longer than expected. If the file is downloaded, use Open in tab to check it in Obsidian.");
        }, 15000);
        session.register(() => {
          settled = true;
          observer.disconnect();
          ownerWindow.clearTimeout(timeout);
        });
        // PDF.js loads asynchronously and may fail without rejecting the embed
        // promise. Do not block the rest of VCC while it initializes.
        void embed.loadFile().then(ready, () => {
          if (!settled && isCurrent()) status.setText(
            "PDF preview could not be loaded. Check that the file is available locally, or use Open in tab."
          );
        });
        ready();
        return;
      }
      case "docx": {
        // Docxer registers a local DOCX embed with Obsidian. Reuse that renderer
        // instead of opening a second workspace leaf or converting the file.
        type DocxEmbed = Component & { loadFile(): Promise<void> };
        type EmbedCreator = (info: { containerEl: HTMLElement; sourcePath: string },
          file: TFile, subpath: string) => DocxEmbed;
        const host = this.app as unknown as {
          plugins?: { getPlugin(id: string): unknown };
          embedRegistry?: { getEmbedCreator(file: TFile): EmbedCreator | null };
        };
        // Docxer 2.3 can retain its embed registration after being disabled.
        const creator = host.plugins?.getPlugin("docxer")
          ? host.embedRegistry?.getEmbedCreator(file) : null;
        body.empty();
        if (!creator) {
          this.renderPreviewFallback(body, "Word preview requires Docxer",
            "Enable Docxer in Obsidian's Community plugins to view Word documents here, or use Open in tab.");
          return;
        }
        body.addClass("fjg-vcc-preview-docx");
        const container = body.createDiv({ cls: "fjg-vcc-docx-container" });
        const embed = creator({ containerEl: container, sourcePath: file.path }, file, "");
        session.addChild(embed);
        await embed.loadFile();
        if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
        const wrapper = container.querySelector<HTMLElement>(".docx-wrapper");
        if (!wrapper) throw new Error("Docxer did not return a readable Word document.");
        // Docxer's transform scales appearance but not layout height, leaving
        // a long blank scroll region in narrow panes. Scale the actual pages
        // instead, so the scrollable height follows their displayed size.
        const pages = Array.from(wrapper.querySelectorAll<HTMLElement>(":scope > section.docx"));
        const fitPages = () => {
          const widest = Math.max(1, ...pages.map((page) => page.offsetWidth));
          const scale = Math.min(1, container.clientWidth / widest);
          if (scale > 0) wrapper.style.setProperty("--fjg-docx-page-zoom", String(scale));
        };
        wrapper.addClass("fjg-vcc-docx-fit");
        fitPages();
        const observer = new ResizeObserver(fitPages);
        observer.observe(container);
        session.register(() => observer.disconnect());
        return;
      }
      case "native-fallback": {
        body.empty();
        if (file.extension.toLocaleLowerCase() === "canvas") {
          await this.renderCanvasSummary(file, body, requestId);
          return;
        }
        this.renderPreviewFallback(
          body,
          "Native preview required",
          `${file.extension.toLocaleUpperCase() || "This file type"} does not have a safe embedded renderer. The dashboard stayed open; use Open in tab when you need Obsidian's native viewer.`
        );
      }
    }
  }

  private async renderCanvasSummary(
    file: TFile,
    body: HTMLElement,
    requestId: number
  ): Promise<void> {
    if (file.stat.size > PREVIEW_TEXT_SIZE_LIMIT) {
      this.renderPreviewFallback(
        body,
        "Canvas summary unavailable",
        "This canvas is too large to summarize safely inside the dashboard."
      );
      return;
    }
    const raw = await this.app.vault.cachedRead(file);
    if (!this.isCurrentPreviewRequest(requestId, file.path)) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("The canvas data is not in a readable format.");
    }
    const record = parsed as { nodes?: unknown; edges?: unknown };
    const nodes = Array.isArray(record.nodes) ? record.nodes : [];
    const edges = Array.isArray(record.edges) ? record.edges : [];
    body.empty();
    const summary = body.createDiv({ cls: "fjg-vcc-canvas-summary" });
    summary.createEl("h3", { text: "Canvas overview" });
    const stats = summary.createDiv({ cls: "fjg-vcc-canvas-stats" });
    stats.createSpan({ text: `${nodes.length} node${nodes.length === 1 ? "" : "s"}` });
    stats.createSpan({ text: `${edges.length} connection${edges.length === 1 ? "" : "s"}` });
    const textNodes = nodes
      .filter((node): node is { text: string } =>
        Boolean(node) &&
        typeof node === "object" &&
        typeof (node as { text?: unknown }).text === "string"
      )
      .map((node) => node.text.trim())
      .filter(Boolean)
      .slice(0, 24);
    if (textNodes.length) {
      const list = summary.createEl("ul");
      for (const text of textNodes) {
        list.createEl("li", { text: text.length > 240 ? `${text.slice(0, 237)}…` : text });
      }
    } else {
      summary.createEl("p", {
        text: "This canvas contains visual or linked nodes without inline text. Open it in a tab for the full board.",
      });
    }
  }

  private renderPreviewFallback(
    parent: HTMLElement,
    title: string,
    description: string,
    error = false
  ): void {
    const state = parent.createDiv({
      cls: "fjg-vcc-preview-fallback",
      attr: { role: error ? "alert" : "status" },
    });
    createIcon(state, error ? "triangle-alert" : "file-question");
    state.createEl("strong", { text: title });
    state.createEl("p", { text: description });
  }

  private async renderMissingPreview(path: string): Promise<void> {
    const pane = this.previewPaneEl;
    if (!pane) return;
    this.previewRequestId += 1;
    this.disposePreviewComponent();
    await this.nativeMarkdownEditor.dispose();
    pane.empty();
    pane.hidden = false;
    pane.setAttribute("aria-hidden", "false");
    pane.removeAttribute("aria-labelledby");
    pane.setAttribute("aria-label", "Unavailable file preview");
    this.rootEl?.setAttribute("data-preview-open", "true");
    const header = pane.createEl("header", { cls: "fjg-vcc-preview-header" });
    this.renderPreviewBack(header);
    const heading = header.createDiv({ cls: "fjg-vcc-preview-heading" });
    heading.createSpan({ cls: "fjg-vcc-preview-kicker", text: "Preview unavailable" });
    const pathParts = path.split("/");
    heading.createEl("h2", {
      cls: "fjg-vcc-preview-title",
      text: pathParts[pathParts.length - 1] || "File",
    });
    const body = pane.createDiv({ cls: "fjg-vcc-preview-body" });
    this.renderPreviewFallback(
      body,
      "File moved or deleted",
      "Refresh the dashboard or choose another file. No other tab was opened.",
      true
    );
    this.updatePreviewLayoutMode();
    this.syncPreviewSelection();
  }

  private async closePreview(options: PreviewCloseOptions = {}): Promise<void> {
    this.previewBackStack = [];
    const homepage = this.previewHomepage;
    this.previewHomepage = undefined;
    const liveReturn = this.liveReturn;
    this.liveReturn = undefined;
    this.htmlOpenRequestId += 1;
    const activePath = this.activePreviewFile?.path || this.pendingPreviewPath;
    const returnFocus = this.previewReturnFocusEl;
    const requestId = ++this.previewRequestId;
    this.disposePreviewComponent();
    this.activePreviewFile = null;
    this.pendingPreviewPath = "";
    this.previewReturnFocusEl = null;
    this.previewBrowserCollapsed = true;
    this.markdownPaneMode = "preview";
    await this.nativeMarkdownEditor.dispose();
    if (requestId !== this.previewRequestId) return;
    if (this.previewPaneEl) {
      this.previewPaneEl.empty();
      this.previewPaneEl.hidden = true;
      this.previewPaneEl.setAttribute("aria-hidden", "true");
      this.previewPaneEl.removeAttribute("aria-labelledby");
      this.previewPaneEl.setAttribute("aria-label", "File preview");
    }
    this.rootEl?.removeAttribute("data-preview-open");
    this.rootEl?.removeAttribute("data-browser-collapsed");
    this.updatePreviewLayoutMode();
    this.syncPreviewSelection();

    if (options.restoreFocus === false) return;
    if (homepage) {
      await homepage.back();
      if (homepage.inline && liveReturn && requestId === this.previewRequestId) {
        this.contentEl.scrollTop = liveReturn.host;
        if (this.contentRegionEl) this.contentRegionEl.scrollTop = liveReturn.region;
      }
      return;
    }
    if (liveReturn && liveReturn.key === this.currentLiveOverviewKey()) {
      this.contentEl.scrollTop = liveReturn.host;
      if (this.contentRegionEl) this.contentRegionEl.scrollTop = liveReturn.region;
    }
    const fallback = Array.from(
      this.contentRegionEl?.querySelectorAll<HTMLElement>("[data-file-path]") ?? []
    )
      .find((element) => element.dataset.filePath === activePath);
    this.contentEl.ownerDocument.defaultView?.setTimeout(() => {
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      else fallback?.focus({ preventScroll: true });
    }, 0);
  }

  private disposePreviewComponent(): void {
    this.markdownPreview = null;
    if (!this.previewComponent) return;
    try {
      this.removeChild(this.previewComponent);
    } catch {
      this.previewComponent.unload();
    }
    this.previewComponent = null;
  }

  private mobileFolderScroller(): HTMLElement {
    return (this.contentEl.classList?.contains("fjg-vcc-mobile-split") && this.contentRegionEl) || this.contentEl;
  }

  private updatePreviewLayoutMode(): void {
    const previewOpen = Boolean(
      this.previewPaneEl &&
      !this.previewPaneEl.hidden &&
      (this.activePreviewFile || this.pendingPreviewPath)
    );
    const width = this.rootEl?.getBoundingClientRect().width ?? 0;
    const overlay = previewOpen && width > 0 && width < 760;
    const browserCollapsed = previewOpen && !overlay && this.previewBrowserCollapsed;
    const splitScroll = Platform.isMobile && previewOpen && width >= 760;
    const wasSplit = this.contentEl.classList?.contains("fjg-vcc-mobile-split");
    const previousTop = Boolean(wasSplit) !== splitScroll ? this.mobileFolderScroller().scrollTop : 0;
    this.rootEl?.setAttribute("data-preview-mode", overlay ? "overlay" : "split");
    if (!previewOpen) this.rootEl?.removeAttribute("data-preview-mode");
    if (browserCollapsed) this.rootEl?.setAttribute("data-browser-collapsed", "true");
    else this.rootEl?.removeAttribute("data-browser-collapsed");
    if (Boolean(wasSplit) !== splitScroll) {
      this.contentEl.toggleClass("fjg-vcc-mobile-split", splitScroll);
      if (!overlay && !browserCollapsed) this.mobileFolderScroller().scrollTop = previousTop;
    }
    if (overlay || browserCollapsed) {
      this.contentRegionEl?.setAttribute("inert", "");
      this.contentRegionEl?.setAttribute("aria-hidden", "true");
    } else {
      this.contentRegionEl?.removeAttribute("inert");
      this.contentRegionEl?.removeAttribute("aria-hidden");
    }
  }

  private syncPreviewSelection(): void {
    this.plugin.notifyCompanion?.(this.leaf);
    const activePath = this.activePreviewFile?.path || this.pendingPreviewPath;
    this.plugin.homepages?.selectPreview(this.leaf, activePath);
    for (const row of Array.from(
      this.contentRegionEl?.querySelectorAll<HTMLElement>("[data-file-path]") ?? []
    )) {
      const selected = Boolean(activePath && row.dataset.filePath === activePath);
      row.classList.toggle("is-selected", selected);
      row.setAttribute("aria-current", selected ? "true" : "false");
    }
  }

  private isCurrentPreviewRequest(requestId: number, filePath: string): boolean {
    return Boolean(
      requestId === this.previewRequestId &&
      this.previewPaneEl?.isConnected &&
      this.activePreviewFile?.path === filePath
    );
  }

  private recordPreviewHistory(file: TFile): void {
    this.previewHistory = mergePreviewHistory(
      this.previewHistory,
      file.path,
      (path) => {
        if (isExcludedPath(path) || isSensitivePath(path)) return false;
        return this.app.vault.getAbstractFileByPath(path) instanceof TFile;
      }
    );
    if (!this.data || isExcludedPath(file.path) || isSensitivePath(file.path)) return;
    const item = this.findDashboardFileItem(file.path) ?? this.toDashboardFileItem(file);
    this.data.recent = [
      item,
      ...this.data.recent.filter((candidate) => candidate.path !== item.path),
    ].slice(0, 30);
    this.data.recentMode = "viewed";
  }

  private findDashboardFileItem(path: string): DashboardFileItem | undefined {
    if (!this.data) return undefined;
    const collections: DashboardFileItem[][] = [
      this.data.recent,
      this.data.areasRoot.files,
      ...this.data.programs.map((program) => program.files),
      ...this.data.taskFolders.map((folder) => folder.files),
      ...Object.values(this.data.aiQueues).map((queue) => queue.files),
      this.data.people.files,
    ];
    for (const files of collections) {
      const match = files.find((candidate) => candidate.path === path);
      if (match) return match;
    }
    return undefined;
  }

  private toDashboardFileItem(file: TFile): DashboardFileItem {
    return {
      title: normalizeFileTitle(file.name) || file.basename,
      name: file.name,
      path: file.path,
      extension: file.extension.toLocaleLowerCase(),
      modifiedAt: file.stat.mtime,
      createdAt: file.stat.ctime,
      size: file.stat.size,
      category: this.categoryForPath(file.path),
    };
  }

  private categoryForPath(path: string): DashboardFileCategory {
    if (pathIsWithin(path, this.plugin.settings.programsFolder)) return "programs";
    if (pathIsWithin(path, this.plugin.settings.areasFolder)) return "areas";
    if (Object.values(this.plugin.settings.aiFolders).some((root) => pathIsWithin(path, root))) {
      return "ai";
    }
    if (pathIsWithin(path, this.plugin.settings.peopleFolder)) return "people";
    if (normalizeVaultPath(path) === normalizeVaultPath(this.plugin.settings.tasksFilePath)) {
      return "tasks";
    }
    return "vault";
  }

  private async openBookmark(bookmark: DashboardBookmark): Promise<void> {
    if (bookmark.type === "url") {
      this.openExternal(bookmark.target);
      return;
    }
    const targetPath = normalizeVaultPath(bookmark.target);
    if (!targetPath || isExcludedPath(targetPath) || isSensitivePath(targetPath)) {
      new Notice("That bookmark is not available from the dashboard.");
      return;
    }
    const target = this.app.vault.getAbstractFileByPath(targetPath);
    if (target instanceof TFile) {
      await this.openPreview(target.path);
      return;
    }
    if (target instanceof TFolder) {
      const files: TFile[] = [];
      Vault.recurseChildren(target, (child) => {
        if (
          child instanceof TFile &&
          !isExcludedPath(child.path) &&
          !isSensitivePath(child.path)
        ) {
          files.push(child);
        }
      });
      files.sort((left, right) => right.stat.mtime - left.stat.mtime);
      if (files[0]) {
        await this.openPreview(files[0].path);
        return;
      }
      new Notice("That folder has no safe files available to preview.");
      return;
    }
    new Notice("That bookmark target is no longer available.");
  }

  private openExternal(url: string): void {
    const clean = url.trim();
    if (!/^https?:\/\//i.test(clean)) {
      new Notice("Only HTTP and HTTPS links can be opened from this dashboard.");
      return;
    }
    window.open(clean, "_blank", "noopener,noreferrer");
  }

  private updateTemplate(id: ClipboardTemplateId, value: string): void {
    this.plugin.settings.clipboardTemplates[id] = value;
    if (this.templateSaveTimer !== null) window.clearTimeout(this.templateSaveTimer);
    this.templateSaveTimer = window.setTimeout(() => {
      this.templateSaveTimer = null;
      void this.plugin.saveSettings();
    }, 400);
  }

  private async resetTemplate(id: ClipboardTemplateId): Promise<void> {
    this.plugin.settings.clipboardTemplates[id] = resetTemplateValue(id);
    await this.plugin.saveSettings();
    this.renderContent();
    new Notice("Template reset.");
  }

  private async setTheme(theme: DashboardTheme): Promise<void> {
    if (theme === this.plugin.settings.theme) return;
    this.plugin.settings.theme = theme;
    await this.plugin.saveSettings();
    this.plugin.applyTheme();
    this.renderShell();
  }

  syncAppearance(): void {
    if (!this.rootEl) return;
    const { theme, darkPalette } = this.plugin.settings;
    this.rootEl.dataset.theme = theme;
    this.rootEl.dataset.darkPalette = darkPalette;
    this.rootEl.querySelectorAll<HTMLSelectElement>("[data-vcc-dark-palette-select]").forEach(select => {
      select.value = darkPalette;
    });
  }

  syncHomeCardStyle(): void {
    const enabled = this.plugin.settings.glassHomeCards;
    this.rootEl?.querySelector('.fjg-vcc-route-view[data-route="home"]')
      ?.toggleAttribute("data-glass-cards", enabled);
    const toggle = this.rootEl?.querySelector<HTMLInputElement>("[data-glass-home-cards-toggle]");
    if (toggle) toggle.checked = enabled;
  }

  private async setShellTheme(enabled: boolean): Promise<void> {
    this.plugin.settings.applyShellTheme = enabled;
    await this.plugin.saveSettings();
    this.plugin.applyTheme();
    this.renderContent();
  }

  private openNativeSettings(): void {
    const app = this.app as unknown as AppWithSettings;
    app.setting?.open?.();
    app.setting?.openTabById?.(this.plugin.manifest.id);
  }
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
  return `${(bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0)} MB`;
}
