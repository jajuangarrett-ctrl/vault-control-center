import type { TAbstractFile, TFile, TFolder, WorkspaceLeaf } from "obsidian";

export const COMPANION_CONTEXT_EVENT = "fjg-vcc:companion-context-v1";
export const COMPANION_AVAILABILITY_EVENT = "fjg-vcc:companion-availability";
export const COMPANION_PLUGIN_ID = "fjg-vault-center-companion";

export interface CompanionQuickActions {
  readonly quickActionsAvailable: boolean;
  openQuickActions(leaf?: WorkspaceLeaf, trigger?: HTMLElement): void;
  openFolderSidebar?(leaf?: WorkspaceLeaf): Promise<void>;
}

export const COMPANION_VIEW = "fjg-vcc-companion-actions";

export interface CompanionSelection {
  file: TFile | null;
  folder: TFolder;
}

export type CompanionFolderAction = "overview" | "new-note" | "talk-folder" | "copy-index";
export type CompanionShortcut = "search" | "new-note" | "folders" | "talk" | "recent" | "bookmarks";

export interface VaultCompanionBridge {
  readonly version: 1;
  home?(leaf?: WorkspaceLeaf): Promise<void>;
  open?(leaf?: WorkspaceLeaf): Promise<WorkspaceLeaf | null>;
  shortcut?(leaf: WorkspaceLeaf, action: CompanionShortcut, selection?: CompanionSelection): Promise<void>;
  context(leaf: WorkspaceLeaf): CompanionSelection | null;
  list(leaf: WorkspaceLeaf, folder: TFolder): TAbstractFile[] | null;
  parent(leaf: WorkspaceLeaf, entry: TAbstractFile): TFolder | null;
  reveal(leaf: WorkspaceLeaf, folder: TFolder): Promise<boolean>;
  preview(leaf: WorkspaceLeaf, file: TFile): Promise<boolean>;
  /** A Folder Navigator pick also places the containing folder in the dashboard browser. */
  previewFromNavigator?(leaf: WorkspaceLeaf, file: TFile): Promise<boolean>;
  previewFromCompanion?(leaf: WorkspaceLeaf, file: TFile): Promise<boolean>;
  trashPreview?(leaf: WorkspaceLeaf, file: TFile): boolean;
  folderAction?(leaf: WorkspaceLeaf, folder: TFolder, action: CompanionFolderAction): Promise<void>;
}
