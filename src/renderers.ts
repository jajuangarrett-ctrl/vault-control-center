import { bindFolderPathCopy } from "./folder-path-copy";
import { bindFileFolderGesture } from "./file-folder-gesture";
import { bindNavigationTap } from "./mobile-tab-tap";
import { createControlButton } from "./dom";
import { Menu, Notice, Platform, setIcon } from "obsidian";
import { TASK_INBOX_PATH } from "./data";
import type {
  AiFolderKey,
  DashboardBookmark,
  DashboardData,
  DashboardFileCategory,
  DashboardFileItem,
  DashboardFolderRoot,
  DashboardProgram,
} from "./data";
import {
  createButton,
  createEmptyState,
  createIcon,
  createPanel,
  formatRelativeTime,
  initialsFor,
  matchesQuery,
} from "./dom";
import {
  buildProgramFolderView,
  programFolderMatchesNavigationQuery,
  programMatchesNavigationQuery,
  searchProgramFiles,
} from "./program-navigation";
import { renderHtmlCatalog, type HtmlCatalogControls } from "./html-catalog-renderer";
import { renderMobileMailCacheBridge } from "./mail-cache-remote-renderer";
import type { createRemoteMailClient } from "./mail-cache-remote";
import { renderMailCacheBridge } from "./mail-cache-bridge-renderer";
import type { MailCacheBridgeTransport } from "./mail-cache-bridge";
import { filterReviewRows, type FileReviewSnapshot, type ReviewRow } from "./file-review";
import { renderReviewPath } from "./file-review-path";
import type { TaskboardSnapshot } from "./taskboard";
import {
  DEFAULT_SETTINGS,
  DARK_PALETTES,
  type DarkPalette,
  type ClipboardTemplateId,
  type DashboardRoute,
  type DashboardSettings,
  type DashboardTheme,
} from "./types";

import { vaultFolderParent, type VaultFolderListing } from "./vault-browser";

export type RecentFilter = "all" | DashboardFileCategory;
export type BookmarkFilter = "all" | DashboardBookmark["type"];
export type FolderContentsTab = "files" | "folders";

export interface DashboardRenderState {
  query: string;
  selectedAreaPath: string;
  selectedAreaFolderPath: string;
  selectedProgramPath: string;
  selectedProgramFolderPath: string;
  selectedTaskFolderPath: string;
  selectedTaskSubfolderPath: string;
  selectedAiQueue: AiFolderKey;
  recentFilter: RecentFilter;
  bookmarkFilter: BookmarkFilter;
}

export interface DashboardRenderContext {
  data: DashboardData;
  taskboard: TaskboardSnapshot;
  htmlCatalog: HtmlCatalogControls;
  fileReview: FileReviewSnapshot;
  reviewFilters: { query: string; folder: string };
  reviewFiltersChanged: () => void;
  fileReviewRefreshing: boolean;
  refreshReviewFiles: () => void;
  moveReviewFile: (row: ReviewRow) => void;
  openReviewFile: (row: ReviewRow) => void;
  settings: DashboardSettings;
  state: DashboardRenderState;
  activePreviewPath: string;
  allFiles: VaultFolderListing | null;
  allFilesQuery: string;
  folderHomeAvailable: (path: string) => boolean;
  renderFolderHome: (parent: HTMLElement, path: string, name: string, back: () => void, browse: () => void) => void;
  browseFolderHomeFiles: (path: string) => void;
  showFolderHomeButton: (parent: HTMLElement, path: string) => void;
  openAllFiles: () => void;
  selectVaultFolder: (path: string) => void;
  folderRailId: string;
  folderRailCollapsed: boolean;
  setFolderRailCollapsed: (collapsed: boolean) => void;
  showFolderRoots: () => void;
  folderContentsTab: (path: string) => FolderContentsTab;
  setFolderContentsTab: (path: string, tab: FolderContentsTab) => void;
  clearSearch: () => void;
  navigate: (route: DashboardRoute) => void;
  openFile: (path: string) => void;
  newNote: (folder: string) => void;
  newFolder: (folder: string) => void;
  browseFileFolder: (path: string) => void;
  openBookmark: (bookmark: DashboardBookmark) => void;
  openExternal: (url: string) => void;
  capture: (commandId: string, label: string) => void;
  openTalkToVault: () => void;
  openDailyNote: () => void;
  selectArea: (path: string) => void;
  selectAreaFolder: (path: string) => void;
  selectProgram: (path: string) => void;
  selectProgramFolder: (path: string) => void;
  selectTaskFolder: (path: string) => void;
  selectTaskSubfolder: (path: string) => void;
  copyFolderPath: (path: string, fullPath?: boolean) => void;
  copyFullFolderPath?: (path: string) => void;
  selectAiQueue: (key: AiFolderKey) => void;
  setRecentFilter: (filter: RecentFilter) => void;
  setBookmarkFilter: (filter: BookmarkFilter) => void;
  copyTemplate: (id: ClipboardTemplateId) => void;
  updateTemplate: (id: ClipboardTemplateId, value: string) => void;
  resetTemplate: (id: ClipboardTemplateId) => void;
  setTheme: (theme: DashboardTheme) => void;
  setDarkPalette: (palette: DarkPalette) => void;
  setShellTheme: (enabled: boolean) => void;
  setGlassHomeCards: (enabled: boolean) => void;
  openNativeSettings: () => void;
}

interface ProgramActivityGroup {
  label: string;
  icon: string;
  tone: "positive" | "attention" | "planning";
  programs: DashboardProgram[];
}

const AI_QUEUE_ORDER: AiFolderKey[] = [
  "emailQueue",
  "formattedNotes",
  "ownerInbox",
  "teamInbox",
];

export function renderRoute(
  route: DashboardRoute,
  parent: HTMLElement,
  context: DashboardRenderContext | null,
  mailCacheBridge: MailCacheBridgeTransport | null = null,
  mobileMailClient: ReturnType<typeof createRemoteMailClient> | null = null,
): (() => void) | undefined {
  parent.empty();
  const view = parent.createDiv({ cls: "fjg-vcc-route-view", attr: { "data-route": route } });

  if (route === "automations") return mobileMailClient ? renderMobileMailCacheBridge(view, mobileMailClient) : renderMailCacheBridge(view, mailCacheBridge);
  if (!context) return;

  switch (route) {
    case "home":
      renderHome(view, context);
      break;
    case "all-files":
      return renderAllFiles(view, context);
    case "areas":
      renderAreas(view, context);
      break;
    case "programs":
      renderPrograms(view, context);
      break;
    case "task-folders":
      renderTaskFolders(view, context);
      break;
    case "html":
      return renderHtmlCatalog(view, context.htmlCatalog);
    case "ai-team":
      renderAiTeam(view, context);
      break;
    case "file-review":
      renderFileReview(view, context);
      break;
    case "recent":
      renderRecent(view, context);
      break;
    case "bookmarks":
      renderBookmarks(view, context);
      break;
    case "people":
      renderPeople(view, context);
      break;
    case "clipboard":
      renderClipboard(view, context);
      break;
    case "settings":
      renderSettings(view, context);
      break;
  }
}

export function renderFileReview(parent: HTMLElement, context: DashboardRenderContext): void {
  const snapshot = context.fileReview;
  const panel = createPanel(parent, `File review · ${snapshot.rows.length} files`, { className: "fjg-vcc-file-review" });
  panel.body.createEl("p", { cls: "fjg-vcc-review-intro", text: "Browse files in the inboxes and Wiki, including their subfolders. Open a file to review it, or choose Move to change its location." });
  const controls = panel.body.createDiv({ cls: "fjg-vcc-review-controls" });
  const search = controls.createEl("input", { type: "search", placeholder: "Search filenames or paths", attr: { "aria-label": "Search file review" } });
  const filter = controls.createEl("select", { attr: { "aria-label": "Filter file review by location" } });
  filter.createEl("option", { value: "", text: "All review folders" });
  for (const source of snapshot.coverage) filter.createEl("option", { value: source.path, text: source.label });
  createButton(controls, {
    label: context.fileReviewRefreshing ? "Refreshing…" : "Refresh files",
    icon: "refresh-cw",
    className: "fjg-vcc-button",
    disabled: context.fileReviewRefreshing,
    title: "Rescan all review folders",
    onClick: context.refreshReviewFiles,
  });
  search.value = context.reviewFilters.query;
  filter.value = context.reviewFilters.folder;
  const count = panel.body.createDiv({ cls: "fjg-vcc-review-count", attr: { "aria-live": "polite" } });
  const list = panel.body.createDiv({ cls: "fjg-vcc-review-list" });
  const renderRows = () => {
    context.reviewFilters.query = search.value;
    context.reviewFilters.folder = filter.value;
    context.reviewFiltersChanged();
    list.empty();
    const rows = filterReviewRows(snapshot, [context.state.query, search.value].filter(Boolean).join(" "), filter.value);
    count.setText(`${rows.length} ${rows.length === 1 ? "file" : "files"} available for review`);
    if (!rows.length) createEmptyState(list, snapshot.rows.length ? "No files match" : "File Review is empty",
      snapshot.rows.length ? "Clear the search or choose another review folder." : "New files in the review folders appear here automatically.", "files");
    for (const source of snapshot.coverage) {
      const group = rows.filter(row => row.sourcePath === source.path);
      if (!group.length) continue;
      const section = list.createDiv({ cls: "fjg-vcc-review-day" });
      section.createEl("h3", { text: `${source.label} · ${group.length} ${group.length === 1 ? "file" : "files"}` });
      const entries = section.createDiv();
      const pageSize = 50;
      let shown = 0;
      let showMore: HTMLButtonElement | undefined;
      const renderPage = () => {
        const end = Math.min(shown + pageSize, group.length);
        for (const row of group.slice(shown, end)) {
          const entry = entries.createDiv({ cls: "fjg-vcc-review-row" });
          const main = entry.createDiv({ cls: "fjg-vcc-review-main" });
          const path = row.currentPath!;
          const filename = createButton(main, { label: row.file!.name, className: "fjg-vcc-review-filename", onClick: () => context.openReviewFile(row) });
          bindFileFolderGesture(filename, path, context.browseFileFolder);
          const pathLink = renderReviewPath(main, row, context.openReviewFile);
          if (row.file?.path === path) bindFileFolderGesture(pathLink, path, context.browseFileFolder);
          const actions = entry.createDiv({ cls: "fjg-vcc-review-actions" });
          createButton(actions, { label: "Move", icon: "folder-input", className: "fjg-vcc-button is-primary",
            title: `Choose a destination for ${row.file!.name}`, onClick: () => context.moveReviewFile(row) });
        }
        shown = end;
        if (showMore) {
          showMore.setText(`Show ${Math.min(pageSize, group.length - shown)} more in ${source.label}`);
          showMore.hidden = shown >= group.length;
        }
      };
      renderPage();
      if (shown < group.length) {
        showMore = createButton(section, {
          label: `Show ${Math.min(pageSize, group.length - shown)} more in ${source.label}`,
          className: "fjg-vcc-button",
          onClick: renderPage,
        });
      }
    }
  };
  search.addEventListener("input", renderRows);
  filter.addEventListener("change", renderRows);
  renderRows();
  const coverage = panel.body.createEl("details", { cls: "fjg-vcc-review-coverage" });
  coverage.createEl("summary", { text: "Review folders" });
  coverage.createEl("p", { text: snapshot.message });
  for (const source of snapshot.coverage) coverage.createDiv({ text: `${source.path}: ${source.message}` });
}

function renderHome(parent: HTMLElement, context: DashboardRenderContext): void {
  parent.toggleAttribute("data-glass-cards", context.settings.glassHomeCards);
  renderTalkToVault(parent, context);
  renderCaptureActions(parent, context);
  renderSignals(parent, context);

  const workGrid = parent.createDiv({ cls: "fjg-vcc-work-grid" });
  renderCurrentWork(workGrid, context);

  const latest = createPanel(
    workGrid,
    context.data.recentMode === "viewed" ? "Recently viewed" : "Latest files",
    {
      actionLabel: "View all",
      actionIcon: "arrow-right",
      onAction: () => context.navigate("recent"),
    }
  );
  renderRecentFileList(
    latest.body,
    filteredFiles(context.data.recent, context.state.query).slice(0, 9),
    context
  );

  const people = createPanel(workGrid, "People radar", {
    actionLabel: "Preview contact list",
    actionIcon: "contact-round",
    onAction: () => context.openFile(context.settings.contactListPath),
  });
  renderPeopleRows(
    people.body,
    filteredFiles(context.data.people.files, context.state.query).slice(0, 9),
    context
  );

  renderTaskManagement(parent, context);
}

function renderTalkToVault(parent: HTMLElement, context: DashboardRenderContext): void {
  const button = createControlButton(parent, {
    cls: "fjg-vcc-talk-to-vault",
    attr: { type: "button" },
  });
  createIcon(button, "audio-lines");
  button.createSpan({ text: "Talk to Vault" });
  createIcon(button, "chevron-right");
  bindNavigationTap(button, Platform.isMobile, context.openTalkToVault);
}

function renderCaptureActions(parent: HTMLElement, context: DashboardRenderContext): void {
  const actions = [
    { label: "Daily note", icon: "calendar-days", command: null, dailyNote: true },
    { label: "Thought", icon: "square-pen", command: "thought-capture:capture" },
    { label: "Email", icon: "mail", command: "email-capture:capture" },
    { label: "Agenda item", icon: "list", command: "agenda-capture:capture" },
    { label: "All Files", icon: "folder-open", command: null },
  ];
  const grid = parent.createDiv({ cls: "fjg-vcc-capture-grid", attr: { "aria-label": "Capture" } });

  for (const action of actions) {
    const button = createControlButton(grid, {
      cls: "fjg-vcc-capture-action",
      attr: { type: "button", "aria-label": action.dailyNote ? "Open today’s daily note" : action.command ? `Capture ${action.label}` : action.label },
    });
    createIcon(button, action.icon);
    button.createSpan({ cls: "fjg-vcc-capture-label", text: action.label });
    button.createSpan({ cls: "fjg-vcc-capture-open", text: "Open" });
    button.addEventListener("click", () => {
      if (action.dailyNote) context.openDailyNote();
      else if (action.command) context.capture(action.command, action.label);
      else context.openAllFiles();
    });
  }
}

export function renderNewNoteButton(parent: HTMLElement, folder: string, onCreate: (folder: string) => void): void {
  createButton(parent, {
    label: "New note",
    icon: "file-plus",
    className: "fjg-vcc-folder-copy-path fjg-vcc-folder-new-note",
    title: "Create a Markdown note in this folder",
    onClick: () => onCreate(folder),
  });
}

export function renderNewFolderButton(parent: HTMLElement, folder: string, onCreate: (folder: string) => void): void {
  createButton(parent, {
    label: "New folder",
    icon: "folder-plus",
    className: "fjg-vcc-folder-copy-path fjg-vcc-folder-new-folder",
    title: "Create a subfolder in this folder",
    onClick: () => onCreate(folder),
  });
}

function renderAllFiles(parent: HTMLElement, context: DashboardRenderContext): (() => void) | undefined {
  const snapshot = context.allFiles;
  if (!snapshot) return;
  const panel = createPanel(parent, "All Files", {
    className: "fjg-vcc-all-files",
    actionLabel: "Back to Home",
    actionIcon: "arrow-left",
    onAction: () => context.navigate("home"),
  });
  const last = snapshot.breadcrumbs[snapshot.breadcrumbs.length - 1];
  const ancestors = snapshot.breadcrumbs.slice(0, -1).reverse();
  if (!context.allFilesQuery.trim() && context.folderHomeAvailable(snapshot.path)) {
    context.renderFolderHome(panel.body, snapshot.path, last.name, () => snapshot.path ? context.selectVaultFolder(vaultFolderParent(snapshot.path)) : context.navigate("home"), () => context.browseFolderHomeFiles(snapshot.path));
    return;
  }
  const toolbar = panel.body.createEl("nav", {
    cls: "fjg-vcc-folder-toolbar fjg-vcc-all-files-location",
    attr: { "aria-label": "Vault folder navigation" },
  });
  // The callback only shows the switch when this folder is in plain list mode.
  context.showFolderHomeButton(toolbar, snapshot.path);
  let pathMenu: Menu | null = null;
  if (ancestors.length) {
    const up = createControlButton(toolbar, {
      cls: "fjg-vcc-folder-up",
      attr: { type: "button", "aria-label": "Go up one folder", title: `Up to ${ancestors[0].name}` },
    });
    createIcon(up, "arrow-up");
    up.addEventListener("click", () => context.selectVaultFolder(vaultFolderParent(snapshot.path)));
  }
  const heading = toolbar.createEl("h3", {
    cls: "fjg-vcc-folder-heading",
    attr: { tabindex: "-1" },
  });
  if (!ancestors.length) {
    heading.createSpan({ cls: "fjg-vcc-all-files-folder-name", text: last.name });
  } else {
    const trigger = createControlButton(heading, {
      cls: "fjg-vcc-all-files-path-toggle",
      attr: {
        type: "button",
        title: snapshot.path,
        "aria-label": `${last.name}: jump to a parent folder`,
        "aria-haspopup": "menu",
        "aria-expanded": "false",
      },
    });
    trigger.createSpan({ cls: "fjg-vcc-all-files-folder-name", text: last.name });
    createIcon(trigger, "chevron-down");
    bindFolderPathCopy(trigger, snapshot.path, context.copyFullFolderPath);
    trigger.addEventListener("click", () => {
      if (pathMenu) { pathMenu.close(); return; }
      const menu = new Menu().setUseNativeMenu(false);
      pathMenu = menu;
      for (const ancestor of ancestors) {
        menu.addItem(item => item
          .setTitle(ancestor.name)
          .setIcon(ancestor.path ? "folder" : "home")
          .onClick(() => context.selectVaultFolder(ancestor.path)));
      }
      menu.onHide(() => {
        pathMenu = null;
        trigger.setAttribute("aria-expanded", "false");
        if (trigger.isConnected) trigger.focus({ preventScroll: true });
      });
      const rect = trigger.getBoundingClientRect();
      trigger.setAttribute("aria-expanded", "true");
      menu.showAtPosition({ x: rect.left, y: rect.bottom }, trigger.ownerDocument);
    });
  }

  renderNewNoteButton(toolbar, snapshot.path, context.newNote);
  renderNewFolderButton(toolbar, snapshot.path, context.newFolder);

  const query = context.allFilesQuery;
  const folders = snapshot.folders.filter(({ name }) => matchesQuery(query, name));
  const files = snapshot.files.filter(({ title, name }) => matchesQuery(query, title, name));

  if (folders.length) {
    panel.body.createDiv({ cls: "fjg-vcc-section-label", text: "Folders" });
    const list = panel.body.createDiv({ cls: "fjg-vcc-folder-list", attr: { "aria-label": `Folders in ${last.name}` } });
    for (const folder of folders) {
      const button = createControlButton(list, {
        cls: "fjg-vcc-folder-chip",
        attr: { type: "button", "aria-label": `Open folder ${folder.name}` },
      });
      bindFolderPathCopy(button, folder.path, context.copyFullFolderPath);
      createIcon(button, "folder-closed");
      button.createSpan({ cls: "fjg-vcc-folder-name", text: folder.name });
      button.addEventListener("click", () => context.selectVaultFolder(folder.path));
    }
  }
  if (files.length) {
    panel.body.createDiv({ cls: "fjg-vcc-section-label fjg-vcc-files-label", text: "Files in this folder" });
    renderFileList(panel.body, files, context);
  }
  if (!folders.length && !files.length) {
    createEmptyState(
      panel.body,
      query.trim() ? "No items match" : snapshot.path ? "This folder is empty" : "No visible files or folders",
      query.trim() ? "Try another name or clear the filter." : "Go up or return to Home.",
      "folder-search"
    );
  }
  return () => pathMenu?.close();
}

function renderSignals(parent: HTMLElement, context: DashboardRenderContext): void {
  const { metrics } = context.data;
  const signals: Array<{
    label: string;
    value: number;
    icon: string;
    route: DashboardRoute;
    attention?: boolean;
  }> = [
    { label: "Programs", value: metrics.programs, icon: "folder", route: "programs" },
    {
      label: "AI queues",
      value: metrics.aiQueues,
      icon: "bot",
      route: "ai-team",
      attention: metrics.aiQueues > 0,
    },
    { label: "Agenda files", value: metrics.agenda, icon: "notebook-tabs", route: "people" },
  ];
  const strip = parent.createDiv({ cls: "fjg-vcc-signal-strip", attr: { "aria-label": "Vault signals" } });

  for (const signal of signals) {
    const button = createControlButton(strip, {
      cls: "fjg-vcc-signal",
      attr: { type: "button", "aria-label": `${signal.label}: ${signal.value}` },
    });
    createIcon(button, signal.icon);
    const copy = button.createSpan({ cls: "fjg-vcc-signal-copy" });
    copy.createSpan({ cls: "fjg-vcc-signal-label", text: signal.label });
    const value = copy.createSpan({ cls: "fjg-vcc-signal-value", text: String(signal.value) });
    if (signal.attention) value.createSpan({ cls: "fjg-vcc-attention-dot", attr: { "aria-hidden": "true" } });
    button.addEventListener("click", () => context.navigate(signal.route));
  }
  const triage = createControlButton(strip, {
    cls: "fjg-vcc-signal",
    attr: { type: "button", "aria-label": "Open Comprehensive Email Triage" },
  });
  triage.createSpan({ cls: "fjg-vcc-signal-emoji", text: "📄", attr: { "aria-hidden": "true" } });
  const copy = triage.createSpan({ cls: "fjg-vcc-signal-copy" });
  copy.createSpan({ cls: "fjg-vcc-signal-label", text: "Email Triage" });
  copy.createSpan({ cls: "fjg-vcc-signal-value fjg-vcc-signal-action", text: "Open" });
  const triagePath = "00 Inbox/Email Triage/Comprehensive Email Triage.md";
  bindFileFolderGesture(triage, triagePath, context.browseFileFolder);
  triage.addEventListener("click", () => context.openFile(triagePath));
}

function renderCurrentWork(parent: HTMLElement, context: DashboardRenderContext): void {
  const panel = createPanel(parent, "Current work", {
    actionLabel: "All programs",
    actionIcon: "arrow-right",
    onAction: () => context.navigate("programs"),
    className: "fjg-vcc-current-work",
  });
  const matching = context.data.programs.filter((program) =>
    matchesQuery(context.state.query, program.name, program.path)
  );
  const groups = groupProgramsByActivity(matching);

  if (!matching.length) {
    createEmptyState(panel.body, "No programs match", "Clear search or check the Programs folder setting.", "folder-search");
    return;
  }

  for (const group of groups) {
    if (!group.programs.length) continue;
    const status = group.tone === "attention" ? "warning" : group.tone;
    const groupEl = panel.body.createDiv({ cls: "fjg-vcc-group", attr: { "data-status": status } });
    const header = createControlButton(groupEl, {
      cls: "fjg-vcc-group-header",
      attr: { type: "button", "aria-expanded": "true" },
    });
    createIcon(header, group.icon);
    header.createSpan({ text: group.label });
    header.createSpan({ cls: "fjg-vcc-group-count", text: String(group.programs.length) });
    const body = groupEl.createDiv({ cls: "fjg-vcc-group-body" });
    header.addEventListener("click", () => {
      const collapsed = groupEl.classList.toggle("is-collapsed");
      header.setAttribute("aria-expanded", String(!collapsed));
    });

    for (const program of group.programs.slice(0, 6)) {
      const timestamp = programModifiedAt(program);
      const activity = activityScore(timestamp);
      const row = createControlButton(body, {
        cls: "fjg-vcc-progress-row",
        attr: { type: "button", "aria-label": `Open ${program.name}`, "data-status": status },
      });
      row.createSpan({ cls: "fjg-vcc-progress-name", text: program.name });
      const track = row.createSpan({ cls: "fjg-vcc-progress-track", attr: { "aria-hidden": "true" } });
      const bar = track.createSpan({ cls: "fjg-vcc-progress-bar" });
      bar.style.width = `${activity}%`;
      row.createSpan({ cls: "fjg-vcc-progress-value", text: timestamp ? formatRelativeTime(timestamp) : "No files" });
      row.createSpan({ cls: "fjg-vcc-progress-count", text: String(program.count) });
      row.addEventListener("click", () => {
        context.selectProgram(program.path);
        context.navigate("programs");
      });
    }
  }
}

function renderTaskManagement(parent: HTMLElement, context: DashboardRenderContext): void {
  const remote = context.taskboard;
  const open = remote.openCount;
  const total = remote.totalCount;
  const panel = createPanel(parent, "Task management", {
    actionLabel: "Task Manager",
    actionIcon: "list-checks",
    onAction: () => context.capture("fjg-task-manager:open-dashboard", "FJG Task Manager"),
    className: "fjg-vcc-task-panel",
  });
  const summary = panel.body.createDiv({ cls: "fjg-vcc-task-summary" });
  summary.createEl("strong", { text: `${open} open` });
  summary.createSpan({ text: ` of ${total} total tasks` });
  summary.createSpan({
    cls: "fjg-vcc-badge",
    text: "Obsidian task workspaces",
  });
  const visible = remote.items
    .filter((task) => matchesQuery(context.state.query, task.title, task.project, task.assignee))
    .slice(0, 8);
  const list = panel.body.createDiv({ cls: "fjg-vcc-row-list" });
  for (const task of visible) {
    const row = createControlButton(list, { cls: "fjg-vcc-row", attr: { type: "button", "data-tone": "task" } });
    createIcon(row, "circle-dot", "fjg-vcc-row-icon");
    const main = row.createDiv({ cls: "fjg-vcc-row-main" });
    main.createSpan({ cls: "fjg-vcc-row-title", text: task.title });
    main.createSpan({ cls: "fjg-vcc-row-meta", text: ["Do First", task.project, task.assignee].filter(Boolean).join(" · ") });
    row.createSpan({ cls: "fjg-vcc-row-end", text: task.dueDate || "No due date" });
    bindFileFolderGesture(row, task.vaultPath, context.browseFileFolder);
    row.addEventListener("click", () => context.openFile(task.vaultPath));
  }
}

interface FolderCollectionOptions {
  roots: DashboardFolderRoot[];
  selectedRootPath: string;
  selectedFolderPath: string;
  title: string;
  article: "a" | "an";
  singular: string;
  sourceName: string;
  listCount?: number;
  showRootPaths?: boolean;
  selectRoot: (path: string) => void;
  selectFolder: (path: string) => void;
}

function renderAreas(parent: HTMLElement, context: DashboardRenderContext): void {
  renderFolderCollection(parent, context, {
    roots: [context.data.areasRoot, ...context.data.areas],
    selectedRootPath: context.state.selectedAreaPath,
    selectedFolderPath: context.state.selectedAreaFolderPath,
    title: "Areas",
    article: "an",
    singular: "area",
    sourceName: "Areas",
    listCount: context.data.areas.length,
    selectRoot: context.selectArea,
    selectFolder: context.selectAreaFolder,
  });
}

function renderPrograms(parent: HTMLElement, context: DashboardRenderContext): void {
  renderFolderCollection(parent, context, {
    roots: context.data.programs,
    selectedRootPath: context.state.selectedProgramPath,
    selectedFolderPath: context.state.selectedProgramFolderPath,
    title: "Programs",
    article: "a",
    singular: "program",
    sourceName: "Programs",
    selectRoot: context.selectProgram,
    selectFolder: context.selectProgramFolder,
  });
}

function renderTaskFolders(parent: HTMLElement, context: DashboardRenderContext): void {
  renderFolderCollection(parent, context, {
    roots: context.data.taskFolders,
    selectedRootPath: context.state.selectedTaskFolderPath,
    selectedFolderPath: context.state.selectedTaskSubfolderPath,
    title: "Tasks Folders",
    article: "a",
    singular: "folder",
    sourceName: "Tasks",
    showRootPaths: true,
    selectRoot: context.selectTaskFolder,
    selectFolder: context.selectTaskSubfolder,
  });
}

function renderFolderCollection(
  parent: HTMLElement,
  context: DashboardRenderContext,
  options: FolderCollectionOptions
): void {
  const query = context.state.query.trim();
  if (query && !options.showRootPaths) {
    renderFolderCollectionSearch(parent, context, options, query);
    return;
  }

  const matches = options.roots.filter((root) =>
    options.showRootPaths ? matchesQuery(query, root.name, root.path) : programMatchesNavigationQuery(root, query)
  );
  const selected =
    options.showRootPaths && query ? undefined
      : matches.find((root) => root.path === options.selectedRootPath) ?? (options.showRootPaths ? undefined : matches[0]);
  const layout = parent.createDiv({ cls: "fjg-vcc-page-layout fjg-vcc-program-layout" });
  const listPanel = createPanel(layout, `${options.title} · ${options.listCount ?? matches.length}`, {
    className: "fjg-vcc-folder-rail",
  });
  listPanel.body.id = context.folderRailId;
  if (!options.showRootPaths || selected) {
    let railCollapsed = context.folderRailCollapsed;
    let railToggle: HTMLButtonElement;
    const syncRailToggle = (): void => {
      const label = `${railCollapsed ? "Show" : "Hide"} ${options.title.toLocaleLowerCase()} list`;
      railToggle.setAttribute("aria-label", label);
      railToggle.setAttribute("aria-expanded", String(!railCollapsed));
      railToggle.setAttribute("title", label);
      const icon = railToggle.querySelector<HTMLElement>(".fjg-vcc-icon");
      if (icon) setIcon(icon, railCollapsed ? "panel-left-open" : "panel-left-close");
      const labels = railToggle.querySelectorAll<HTMLSpanElement>("span");
      const textLabel = labels.item(labels.length - 1);
      if (textLabel) textLabel.textContent = label;
    };
    railToggle = createButton(listPanel.header, {
      label: `${railCollapsed ? "Show" : "Hide"} ${options.title.toLocaleLowerCase()} list`,
      icon: railCollapsed ? "panel-left-open" : "panel-left-close",
      className: "fjg-vcc-text-action fjg-vcc-folder-rail-toggle",
      onClick: () => {
        railCollapsed = !railCollapsed;
        context.setFolderRailCollapsed(railCollapsed);
        syncRailToggle();
      },
    });
    railToggle.setAttribute("aria-controls", context.folderRailId);
    syncRailToggle();
  }

  if (!matches.length) {
    createEmptyState(
      listPanel.body,
      `No ${options.title.toLowerCase()} match`,
      options.showRootPaths
        ? (query ? "Try another folder name or path." : "Folders with Tasks in the name and Inbox / Files appear here when available.")
        : `Clear search or verify the ${options.sourceName} folder.`,
      "folder-search"
    );
  } else {
    const list = listPanel.body.createDiv({ cls: "fjg-vcc-select-list" });
    for (const root of matches) {
      const row = createControlButton(list, {
        cls: `fjg-vcc-row fjg-vcc-select-row${root.path === selected?.path ? " is-selected" : ""}`,
        attr: { type: "button", "aria-pressed": String(root.path === selected?.path) },
      });
      createIcon(row, "folder", "fjg-vcc-row-icon");
      const main = row.createDiv({ cls: "fjg-vcc-row-main" });
      main.createSpan({ cls: "fjg-vcc-row-title", text: root.name });
      if (options.showRootPaths) {
        if (root.path === TASK_INBOX_PATH) {
          main.createSpan({ cls: "fjg-vcc-row-meta fjg-vcc-task-folder-path", text: root.path });
        }
        row.createSpan({ cls: "fjg-vcc-row-end", text: `${root.count} file${root.count === 1 ? "" : "s"}` });
      } else {
        main.createSpan({ cls: "fjg-vcc-row-meta", text: `${root.count} files` });
        row.createSpan({ cls: "fjg-vcc-row-end", text: formatRelativeTime(programModifiedAt(root)) });
      }
      bindFolderPathCopy(row, root.path, context.copyFullFolderPath);
      row.addEventListener("click", () => options.selectRoot(root.path));
    }
  }

  const folderView = selected
    ? buildProgramFolderView(
        selected,
        options.selectedFolderPath || selected.path
      )
    : null;
  const hasHome = Boolean(folderView && context.folderHomeAvailable(folderView.path));
  const detail = createPanel(layout, selected?.name ?? `${options.title} detail`, {
    actionLabel: !hasHome && folderView?.latestFile ? "Preview latest" : undefined,
    actionIcon: "file-up",
    onAction: !hasHome && folderView?.latestFile
      ? () => context.openFile(folderView.latestFile?.path ?? "")
      : undefined,
  });
  const latest = detail.header.querySelector<HTMLButtonElement>(".fjg-vcc-text-action");
  if (latest && folderView?.latestFile) bindFileFolderGesture(latest, folderView.latestFile.path, context.browseFileFolder);
  if (!selected || !folderView) {
    createEmptyState(
      detail.body,
      `Choose ${options.article} ${options.singular}`,
      `Select ${options.article} ${options.singular} to inspect its files.`,
      "folder-open"
    );
    return;
  }

  if (hasHome) {
    context.renderFolderHome(detail.body, folderView.path, folderView.name, () => folderView.parentPath ? options.selectFolder(folderView.parentPath) : context.showFolderRoots(), () => context.browseFolderHomeFiles(folderView.path));
    return;
  }
  const summary = detail.body.createDiv({ cls: "fjg-vcc-detail-summary" });
  summary.createEl("strong", {
    text: `${folderView.count} file${folderView.count === 1 ? "" : "s"}`,
  });
  summary.createSpan({
    text:
      folderView.path === selected.path
        ? `Latest activity ${formatRelativeTime(folderView.latestModifiedAt)}`
        : `${selected.count} in ${selected.name} · Latest activity ${formatRelativeTime(folderView.latestModifiedAt)}`,
  });

  const browser = detail.body.createDiv({ cls: "fjg-vcc-program-browser" });
  const toolbar = browser.createDiv({ cls: "fjg-vcc-folder-toolbar" });
  {
    createButton(toolbar, {
      label: folderView.parentPath ? (Platform.isMobile ? "Back" : "Up") : `Back to ${options.title}`,
      icon: Platform.isMobile ? "arrow-left" : "arrow-up",
      className: `fjg-vcc-folder-up${!options.showRootPaths && !Platform.isMobile && !folderView.parentPath ? " fjg-vcc-narrow-folder-back" : ""}`,
      ariaLabel: folderView.parentPath ? (Platform.isMobile ? `Go back from ${folderView.name}` : `Go up from ${folderView.name}`) : `Back to ${options.title} list`,
      onClick: () => folderView.parentPath ? options.selectFolder(folderView.parentPath) : context.showFolderRoots(),
    });
  }
  const breadcrumbs = toolbar.createEl("nav", {
    cls: "fjg-vcc-folder-breadcrumbs",
    attr: { "aria-label": `${options.title} folder path` },
  });
  for (const [index, breadcrumb] of folderView.breadcrumbs.entries()) {
    if (index > 0) {
      breadcrumbs.createSpan({
        cls: "fjg-vcc-folder-separator",
        text: "/",
        attr: { "aria-hidden": "true" },
      });
    }
    const isCurrent = breadcrumb.path === folderView.path;
    if (isCurrent) {
      breadcrumbs.createSpan({
        cls: "fjg-vcc-folder-current",
        text: breadcrumb.name,
        attr: { "aria-current": "page" },
      });
    } else {
      const crumb = createButton(breadcrumbs, {
        label: breadcrumb.name,
        className: "fjg-vcc-folder-crumb",
        onClick: () => options.selectFolder(breadcrumb.path),
      });
      bindFolderPathCopy(crumb, breadcrumb.path, context.copyFullFolderPath);
    }
  }
  context.showFolderHomeButton(toolbar, folderView.path);
  const copyActions = toolbar.createDiv({
    cls: "fjg-vcc-folder-copy-actions",
    attr: { role: "group", "aria-label": "Folder actions" },
  });
  renderNewNoteButton(copyActions, folderView.path, context.newNote);
  renderNewFolderButton(copyActions, folderView.path, context.newFolder);
  createButton(copyActions, {
    label: "Copy Folder System Path",
    icon: "folder-closed",
    className: "fjg-vcc-folder-copy-path",
    ariaLabel: `Copy folder system path for ${folderView.name}`,
    title: "Copy the current folder's absolute system path on this device",
    onClick: () => context.copyFolderPath(folderView.path, true),
  });
  createButton(copyActions, {
    label: "Copy Relative Path",
    icon: "copy",
    className: "fjg-vcc-folder-copy-path",
    ariaLabel: `Copy vault-relative path for ${folderView.name}`,
    title: "Copy the current vault-relative folder path (⌘⇧C)",
    onClick: () => context.copyFolderPath(folderView.path),
  });

  browser.createEl("h3", {
    cls: "fjg-vcc-folder-heading",
    text: folderView.name,
    attr: { tabindex: "-1" },
  });

  const visibleFolders = folderView.folders.filter((folder) =>
    programFolderMatchesNavigationQuery(selected, folder, context.state.query)
  );
  const visibleFiles = folderView.files.filter((file) =>
    fileMatches(file, context.state.query)
  );

  const mixed = visibleFolders.length > 0 && visibleFiles.length > 0;
  const chooser = mixed ? browser.createDiv({
    cls: "fjg-vcc-folder-content-switch",
    attr: { role: "group", "aria-label": "Folder contents" },
  }) : null;
  const contents = browser.createDiv({ cls: "fjg-vcc-folder-contents" });
  const renderContents = (tab: FolderContentsTab) => {
    contents.empty();
    if (tab === "files") {
      if (!mixed) contents.createDiv({ cls: "fjg-vcc-section-label fjg-vcc-files-label", text: "Files in this folder" });
      renderFileList(contents, visibleFiles, context);
    } else {
      if (!mixed) contents.createDiv({ cls: "fjg-vcc-section-label", text: "Folders" });
      const folderList = contents.createDiv({
        cls: "fjg-vcc-folder-list",
        attr: { "aria-label": `Folders in ${folderView.name}` },
      });
      for (const folder of visibleFolders) {
        const button = createControlButton(folderList, {
          cls: "fjg-vcc-folder-chip",
          attr: {
            type: "button",
            "aria-label": `Open folder ${folder.name}, ${folder.count} file${folder.count === 1 ? "" : "s"}`,
          },
        });
        createIcon(button, "folder-closed");
        button.createSpan({ cls: "fjg-vcc-folder-name", text: folder.name });
        button.createSpan({ cls: "fjg-vcc-folder-count", text: String(folder.count) });
        bindFolderPathCopy(button, folder.path, context.copyFullFolderPath);
        button.addEventListener("click", () => options.selectFolder(folder.path));
      }
    }
  };
  if (chooser) {
    const buttons = new Map<FolderContentsTab, HTMLButtonElement>();
    const activate = (tab: FolderContentsTab) => {
      for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === tab));
      renderContents(tab);
    };
    for (const [tab, count] of [["files", visibleFiles.length], ["folders", visibleFolders.length]] as const) {
      const label = tab === "files" ? "Files" : "Subfolders";
      buttons.set(tab, createButton(chooser, {
        label: `${label} · ${count}`,
        className: "fjg-vcc-folder-content-option",
        onClick: () => {
          context.setFolderContentsTab(folderView.path, tab);
          activate(tab);
        },
      }));
    }
    activate(context.folderContentsTab(folderView.path));
  } else if (visibleFiles.length || visibleFolders.length) {
    renderContents(visibleFiles.length ? "files" : "folders");
  } else {
    createEmptyState(
      contents,
      context.state.query ? "No items match" : "This folder is empty",
      context.state.query ? "Clear search or go up to another folder." : "Go up to choose another folder.",
      "folder-search"
    );
  }
}

function renderFolderCollectionSearch(
  parent: HTMLElement,
  context: DashboardRenderContext,
  options: FolderCollectionOptions,
  query: string
): void {
  const results = searchProgramFiles(options.roots, query);
  const layout = parent.createDiv({
    cls: "fjg-vcc-page-layout fjg-vcc-folder-search-layout",
    attr: { "data-layout": "wide-list" },
  });
  const detail = createPanel(
    layout,
    `${options.title} search · ${results.length}`,
    {
      actionLabel: "Clear search",
      actionIcon: "x",
      onAction: context.clearSearch,
      className: "fjg-vcc-folder-search-panel",
    }
  );
  const summary = detail.body.createDiv({
    cls: "fjg-vcc-detail-summary fjg-vcc-folder-search-summary",
    attr: { role: "status", "aria-live": "polite", "aria-atomic": "true" },
  });
  summary.createEl("strong", {
    text: `${results.length} matching file${results.length === 1 ? "" : "s"}`,
  });
  summary.createSpan({
    text: `Across ${options.title} · File names and folder paths matching “${query}”`,
  });

  const resultsRegion = detail.body.createEl("section", {
    cls: "fjg-vcc-folder-search-results",
    attr: { "aria-label": `${options.title} file search results` },
  });
  if (!results.length) {
    createEmptyState(
      resultsRegion,
      `No files match “${query}”`,
      `Try another file or folder name, or clear search to browse ${options.title}.`,
      "file-search"
    );
    return;
  }

  resultsRegion.createDiv({
    cls: "fjg-vcc-section-label fjg-vcc-files-label",
    text: "All matching files",
  });
  renderFileList(resultsRegion, results, context, { compactLocation: true });
}

function renderAiTeam(parent: HTMLElement, context: DashboardRenderContext): void {
  const cards = parent.createDiv({ cls: "fjg-vcc-queue-grid" });
  for (const key of AI_QUEUE_ORDER) {
    const queue = context.data.aiQueues[key];
    const button = createControlButton(cards, {
      cls: `fjg-vcc-queue-card${context.state.selectedAiQueue === key ? " is-selected" : ""}`,
      attr: { type: "button", "aria-pressed": String(context.state.selectedAiQueue === key) },
    });
    createIcon(button, queueIcon(key));
    const copy = button.createSpan({ cls: "fjg-vcc-signal-copy" });
    copy.createSpan({ cls: "fjg-vcc-signal-label", text: queue.label });
    copy.createSpan({ cls: "fjg-vcc-signal-value", text: String(queue.count) });
    button.addEventListener("click", () => context.selectAiQueue(key));
  }

  const queue = context.data.aiQueues[context.state.selectedAiQueue];
  const panel = createPanel(parent, queue.label);
  panel.header.createSpan({
    cls: "fjg-vcc-badge",
    text: `${queue.count} ${queue.scope === "direct" ? "direct " : ""}files`,
  });
  if (queue.scope === "direct") {
    panel.body.createEl("p", {
      cls: "fjg-vcc-panel-note",
      text: "Direct supported files are counted as active inbox items; nested folders are not included.",
    });
  }
  renderFileList(panel.body, queue.files.filter((file) => fileMatches(file, context.state.query)), context);
}

function renderRecent(parent: HTMLElement, context: DashboardRenderContext): void {
  const filters: Array<{ id: RecentFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "programs", label: "Programs" },
    { id: "ai", label: "AI Team" },
    { id: "people", label: "People" },
    { id: "tasks", label: "Tasks" },
    { id: "areas", label: "Areas" },
    { id: "vault", label: "Vault" },
  ];
  renderFilterBar(parent, filters, context.state.recentFilter, context.setRecentFilter);
  const files = context.data.recent.filter(
    (file) =>
      (context.state.recentFilter === "all" || file.category === context.state.recentFilter) &&
      fileMatches(file, context.state.query)
  );
  const panel = createPanel(
    parent,
    `${context.data.recentMode === "viewed" ? "Recently viewed" : "Recent files"} · ${files.length}`
  );
  renderRecentFileList(panel.body, files, context);
}

function renderBookmarks(parent: HTMLElement, context: DashboardRenderContext): void {
  const filters: Array<{ id: BookmarkFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "file", label: "Files" },
    { id: "folder", label: "Folders" },
    { id: "url", label: "Links" },
  ];
  renderFilterBar(parent, filters, context.state.bookmarkFilter, context.setBookmarkFilter);
  const bookmarks = context.data.bookmarks.filter(
    (bookmark) =>
      (context.state.bookmarkFilter === "all" || bookmark.type === context.state.bookmarkFilter) &&
      matchesQuery(context.state.query, bookmark.label, bookmark.displayTarget, bookmark.group)
  );
  const panel = createPanel(parent, `Visible bookmarks · ${bookmarks.length}`);
  if (!bookmarks.length) {
    createEmptyState(panel.body, "No bookmarks match", "Sensitive bookmarks stay hidden automatically.", "bookmark-x");
  }
  for (const bookmark of bookmarks) {
    const previewsFile = bookmark.type !== "url";
    const row = createControlButton(panel.body, {
      cls: `fjg-vcc-row${bookmark.type === "file" && context.activePreviewPath === bookmark.target ? " is-selected" : ""}`,
      attr: {
        type: "button",
        "aria-label": `${previewsFile ? "Preview" : "Open"} ${bookmark.label}`,
        ...(bookmark.type === "file"
          ? {
              "aria-current": context.activePreviewPath === bookmark.target ? "true" : "false",
              "data-file-path": bookmark.target,
            }
          : {}),
      },
    });
    createIcon(row, bookmark.type === "url" ? "external-link" : bookmark.type, "fjg-vcc-row-icon");
    const main = row.createDiv({ cls: "fjg-vcc-row-main" });
    main.createSpan({ cls: "fjg-vcc-row-title", text: bookmark.label });
    main.createSpan({ cls: "fjg-vcc-row-path", text: bookmark.group || bookmark.displayTarget });
    row.createSpan({ cls: "fjg-vcc-row-end", text: bookmark.type });
    if (bookmark.type === "file") bindFileFolderGesture(row, bookmark.target, context.browseFileFolder);
    row.addEventListener("click", () => context.openBookmark(bookmark));
  }
  if (context.data.metrics.hiddenBookmarks > 0) {
    panel.panel.createDiv({
      cls: "fjg-vcc-panel-footer",
      text: `${context.data.metrics.hiddenBookmarks} sensitive or internal bookmark${context.data.metrics.hiddenBookmarks === 1 ? "" : "s"} hidden.`,
    });
  }
}

function renderPeople(parent: HTMLElement, context: DashboardRenderContext): void {
  const toolbar = parent.createDiv({ cls: "fjg-vcc-toolbar" });
  toolbar.createEl("p", {
    text: `${context.data.people.count} agenda files ready for one-to-one and team follow-up.`,
  });
  createButton(toolbar, {
    label: "Preview contact list",
    icon: "contact-round",
    className: "fjg-vcc-button",
    onClick: () => context.openFile(context.settings.contactListPath),
  });
  const panel = createPanel(parent, "Agenda radar");
  const files = context.data.people.files.filter((file) => fileMatches(file, context.state.query));
  renderPeopleRows(panel.body, files, context);
}

function renderClipboard(parent: HTMLElement, context: DashboardRenderContext): void {
  const definitions: Array<{ id: ClipboardTemplateId; label: string; description: string }> = [
    { id: "meetingFollowUp", label: "Meeting follow-up", description: "Decisions, owners, and next steps." },
    { id: "programUpdate", label: "Program update", description: "Progress, risks, and milestones." },
    { id: "emailHandoff", label: "Email handoff", description: "Context, ask, deadline, and signature." },
  ];
  parent.createEl("p", {
    cls: "fjg-vcc-route-intro",
    text: "Edit reusable text in place. Templates remain in this plugin's local preferences.",
  });
  const layout = parent.createDiv({ cls: "fjg-vcc-template-layout" });

  for (const definition of definitions) {
    const panel = createPanel(layout, definition.label);
    panel.body.createEl("p", { cls: "fjg-vcc-panel-note", text: definition.description });
    const textarea = panel.body.createEl("textarea", {
      cls: "fjg-vcc-editor",
      attr: { "aria-label": `${definition.label} template`, rows: "12" },
    });
    textarea.value = context.settings.clipboardTemplates[definition.id];
    textarea.addEventListener("input", () => context.updateTemplate(definition.id, textarea.value));
    const actions = panel.body.createDiv({ cls: "fjg-vcc-form-actions" });
    createButton(actions, {
      label: "Copy",
      icon: "copy",
      className: "fjg-vcc-button is-primary",
      onClick: () => context.copyTemplate(definition.id),
    });
    createButton(actions, {
      label: "Reset",
      icon: "rotate-ccw",
      className: "fjg-vcc-button",
      onClick: () => context.resetTemplate(definition.id),
    });
  }
}

function renderSettings(parent: HTMLElement, context: DashboardRenderContext): void {
  const appearance = parent.createEl("section", { cls: "fjg-vcc-settings-section" });
  appearance.createEl("h2", { text: "Appearance" });
  appearance.createEl("p", { text: "The dashboard structure stays fixed while theme tokens change." });
  const themeOptions = appearance.createDiv({ cls: "fjg-vcc-theme-options" });
  for (const theme of ["dark", "light"] as const) {
    const button = createControlButton(themeOptions, {
      cls: `fjg-vcc-theme-option${context.settings.theme === theme ? " is-selected" : ""}`,
      attr: { type: "button", "aria-pressed": String(context.settings.theme === theme) },
    });
    button.createSpan({ cls: "fjg-vcc-theme-swatch", attr: { "data-theme": theme, "aria-hidden": "true" } });
    button.createSpan({ text: theme === "dark" ? "Throwback dark" : "Throwback light" });
    button.addEventListener("click", () => context.setTheme(theme));
  }
  const paletteLabel = appearance.createEl("label", { cls: "fjg-vcc-dark-palette-row" });
  paletteLabel.createSpan({ cls: "fjg-vcc-dark-palette-label", text: "Dark theme palette" });
  const paletteSelect = paletteLabel.createEl("select", {
    cls: "fjg-vcc-dark-palette-select",
    attr: { "data-vcc-dark-palette-select": "", "aria-label": "Dark theme palette", "data-ignore-swipe": "true" },
  });
  for (const palette of DARK_PALETTES) paletteSelect.createEl("option", { text: palette.label, value: palette.id });
  paletteSelect.value = context.settings.darkPalette;
  paletteSelect.addEventListener("change", () => context.setDarkPalette(paletteSelect.value as DarkPalette));
  appearance.createEl("p", { text: "The palette is remembered when you switch to light mode and back." });

  const glassLabel = appearance.createEl("label", { cls: "fjg-vcc-toggle-row" });
  const glassToggle = glassLabel.createEl("input", {
    attr: { type: "checkbox", "data-glass-home-cards-toggle": "" },
  });
  glassToggle.checked = context.settings.glassHomeCards;
  glassLabel.createSpan({ text: "Glass Home cards" });
  glassToggle.addEventListener("change", () => context.setGlassHomeCards(glassToggle.checked));

  const shellLabel = appearance.createEl("label", { cls: "fjg-vcc-toggle-row" });
  const shellToggle = shellLabel.createEl("input", { attr: { type: "checkbox" } });
  shellToggle.checked = context.settings.applyShellTheme;
  shellLabel.createSpan({ text: "Coordinate Obsidian shell colors" });
  shellToggle.addEventListener("change", () => context.setShellTheme(shellToggle.checked));

  const sources = parent.createEl("section", { cls: "fjg-vcc-settings-section" });
  const sourcesHeader = sources.createDiv({ cls: "fjg-vcc-panel-header" });
  sourcesHeader.createEl("h2", { text: "Live sources" });
  createButton(sourcesHeader, {
    label: "Open plugin settings",
    icon: "sliders-horizontal",
    className: "fjg-vcc-button",
    onClick: context.openNativeSettings,
  });
  const sourceList = sources.createDiv({ cls: "fjg-vcc-source-list" });
  renderSourceRow(sourceList, "Areas", context.data.sources.areasFolder.path, context.data.sources.areasFolder.status);
  renderSourceRow(sourceList, "Programs", context.data.sources.programsFolder.path, context.data.sources.programsFolder.status);
  renderSourceRow(sourceList, "People", context.data.sources.peopleFolder.path, context.data.sources.peopleFolder.status);
  for (const key of AI_QUEUE_ORDER) {
    const source = context.data.sources.aiFolders[key];
    renderSourceRow(sourceList, context.data.aiQueues[key].label, source.path, source.status);
  }
  renderSourceRow(sourceList, "Bookmarks", context.data.sources.bookmarks.path, context.data.sources.bookmarks.status);
  renderSourceRow(sourceList, "Tasks", context.data.sources.tasksFile.path, context.data.sources.tasksFile.status);

  const privacy = parent.createEl("section", { cls: "fjg-vcc-settings-section" });
  privacy.createEl("h2", { text: "Privacy boundary" });
  privacy.createEl("p", {
    text: "Indexes are derived in memory. Sensitive and archived paths are excluded before rendering. Only a capped list of safe preview paths is kept in Obsidian workspace state so Recent stays accurate; no vault content or snapshot is written to plugin data.",
  });
}

export function renderFileList(
  parent: HTMLElement,
  files: DashboardFileItem[],
  context: DashboardRenderContext,
  options: { compactLocation?: boolean } = {}
): void {
  if (!files.length) {
    createEmptyState(parent, "No files match", "Clear search or verify this source in Settings.", "file-search");
    return;
  }
  const list = parent.createDiv({ cls: "fjg-vcc-row-list" });
  for (const file of files) renderFileRow(list, file, context, undefined, options.compactLocation);
}

function renderRecentFileList(
  parent: HTMLElement,
  files: DashboardFileItem[],
  context: DashboardRenderContext
): void {
  if (!files.length) {
    createEmptyState(
      parent,
      context.data.recentMode === "viewed"
        ? "No recently viewed files match"
        : "No files match",
      "Clear search or open a file in Obsidian.",
      "file-search"
    );
    return;
  }
  const list = parent.createDiv({ cls: "fjg-vcc-row-list" });
  for (const file of files) {
    renderFileRow(
      list,
      file,
      context,
      context.data.recentMode === "viewed" ? "Viewed" : undefined
    );
  }
}

function renderFileRow(
  parent: HTMLElement,
  file: DashboardFileItem,
  context: DashboardRenderContext,
  endText?: string,
  compactLocation = false
): void {
  const row = createControlButton(parent, {
    cls: `fjg-vcc-row${context.activePreviewPath === file.path ? " is-selected" : ""}`,
    attr: {
      type: "button",
      "aria-label": `Preview ${file.title}, in ${file.path}`,
      "aria-current": context.activePreviewPath === file.path ? "true" : "false",
      "data-file-path": file.path,
    },
  });
  createIcon(row, iconForExtension(file.extension), "fjg-vcc-row-icon");
  const main = row.createDiv({ cls: "fjg-vcc-row-main" });
  main.createSpan({ cls: "fjg-vcc-row-title", text: file.title });
  if (compactLocation) {
    const folders = file.path.split("/").slice(0, -1);
    const shortLocation = (folders.length > 2 ? "… / " : "") + folders.slice(-2).join(" / ");
    main.createSpan({
      cls: "fjg-vcc-row-path",
      text: shortLocation || "Vault root",
      attr: { title: file.path },
    });
    row.title = file.path;
  } else {
    main.createSpan({ cls: "fjg-vcc-row-path", text: file.path });
  }
  row.createSpan({
    cls: "fjg-vcc-row-end",
    text: endText ?? formatRelativeTime(file.modifiedAt),
  });
  bindFileFolderGesture(row, file.path, context.browseFileFolder);
  row.addEventListener("click", () => context.openFile(file.path));
}

function renderPeopleRows(
  parent: HTMLElement,
  files: DashboardFileItem[],
  context: DashboardRenderContext
): void {
  if (!files.length) {
    createEmptyState(parent, "No agenda files match", "Clear search or verify the People folder.", "users-round");
    return;
  }
  const list = parent.createDiv({ cls: "fjg-vcc-row-list" });
  for (const file of files) {
    const row = createControlButton(list, {
      cls: `fjg-vcc-row${context.activePreviewPath === file.path ? " is-selected" : ""}`,
      attr: {
        type: "button",
        "aria-label": `Preview agenda for ${file.title}`,
        "aria-current": context.activePreviewPath === file.path ? "true" : "false",
        "data-file-path": file.path,
      },
    });
    row.createSpan({ cls: "fjg-vcc-avatar", text: initialsFor(file.title) });
    const main = row.createDiv({ cls: "fjg-vcc-row-main" });
    main.createSpan({ cls: "fjg-vcc-row-title", text: file.title });
    main.createSpan({ cls: "fjg-vcc-row-meta", text: "Agenda file" });
    row.createSpan({ cls: "fjg-vcc-row-end", text: formatRelativeTime(file.modifiedAt) });
    bindFileFolderGesture(row, file.path, context.browseFileFolder);
    row.addEventListener("click", () => context.openFile(file.path));
  }
}

function renderFilterBar<T extends string>(
  parent: HTMLElement,
  filters: Array<{ id: T; label: string }>,
  current: T,
  onChange: (filter: T) => void
): void {
  const bar = parent.createDiv({ cls: "fjg-vcc-filter-bar", attr: { "aria-label": "Filters" } });
  for (const filter of filters) {
    const button = createControlButton(bar, {
      cls: `fjg-vcc-filter-chip${filter.id === current ? " is-selected" : ""}`,
      text: filter.label,
      attr: { type: "button", "aria-pressed": String(filter.id === current) },
    });
    button.addEventListener("click", () => onChange(filter.id));
  }
}

function renderSourceRow(parent: HTMLElement, label: string, path: string, status: string): void {
  const row = parent.createDiv({ cls: "fjg-vcc-row fjg-vcc-source-row" });
  createIcon(row, status === "available" ? "circle-check" : "circle-alert", "fjg-vcc-row-icon");
  const main = row.createDiv({ cls: "fjg-vcc-row-main" });
  main.createSpan({ cls: "fjg-vcc-row-title", text: label });
  main.createSpan({ cls: "fjg-vcc-row-path", text: path || "Not configured" });
  row.createSpan({ cls: `fjg-vcc-status is-${status}`, text: status });
}

function filteredFiles(files: DashboardFileItem[], query: string): DashboardFileItem[] {
  return files.filter((file) => fileMatches(file, query));
}

function fileMatches(file: DashboardFileItem, query: string): boolean {
  return matchesQuery(query, file.title, file.path, file.extension, file.category);
}

function programModifiedAt(program: DashboardFolderRoot): number {
  return program.files.reduce((latest, file) => Math.max(latest, file.modifiedAt), 0);
}

function groupProgramsByActivity(programs: DashboardProgram[]): ProgramActivityGroup[] {
  const groups: ProgramActivityGroup[] = [
    { label: "Active this week", icon: "chevron-down", tone: "positive", programs: [] },
    { label: "Needs a look", icon: "chevron-down", tone: "attention", programs: [] },
    { label: "Planning", icon: "chevron-down", tone: "planning", programs: [] },
  ];
  const now = Date.now();
  for (const program of programs) {
    const timestamp = programModifiedAt(program);
    const ageDays = timestamp ? (now - timestamp) / 86_400_000 : Number.POSITIVE_INFINITY;
    if (ageDays <= 7) groups[0].programs.push(program);
    else if (ageDays <= 45) groups[1].programs.push(program);
    else groups[2].programs.push(program);
  }
  for (const group of groups) {
    group.programs.sort((left, right) => programModifiedAt(right) - programModifiedAt(left));
  }
  return groups;
}

function activityScore(timestamp: number): number {
  if (!timestamp) return 8;
  const ageDays = Math.max(0, (Date.now() - timestamp) / 86_400_000);
  return Math.max(8, Math.round(100 - Math.min(92, ageDays * 2)));
}

function iconForExtension(extension: string): string {
  const icons: Record<string, string> = {
    md: "file-text",
    pdf: "file-type-2",
    html: "code-2",
    json: "braces",
    canvas: "layout-dashboard",
    csv: "table-2",
    xlsx: "sheet",
    xls: "sheet",
    docx: "file-type",
    png: "image",
    jpg: "image",
    jpeg: "image",
    gif: "image",
    webp: "image",
    bmp: "image",
    svg: "image",
    mp3: "audio-lines",
    wav: "audio-lines",
    m4a: "audio-lines",
    ogg: "audio-lines",
    oga: "audio-lines",
    flac: "audio-lines",
    aac: "audio-lines",
    opus: "audio-lines",
    mp4: "video",
    m4v: "video",
    webm: "video",
    mov: "video",
    ogv: "video",
    mkv: "video",
  };
  return icons[extension] ?? "file";
}

function queueIcon(key: AiFolderKey): string {
  return {
    emailQueue: "mail-check",
    formattedNotes: "notebook-text",
    ownerInbox: "inbox",
    teamInbox: "users",
  }[key];
}

export async function copyText(
  text: string,
  successMessage = "Copied to clipboard."
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    new Notice(successMessage);
    return true;
  } catch {
    new Notice("Clipboard access was not available.");
    return false;
  }
}

export function resetTemplateValue(id: ClipboardTemplateId): string {
  return DEFAULT_SETTINGS.clipboardTemplates[id];
}
