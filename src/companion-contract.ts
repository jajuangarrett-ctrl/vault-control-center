import type { TAbstractFile, TFile, TFolder, WorkspaceLeaf } from "obsidian";

export const COMPANION_CONTEXT_EVENT = "fjg-vcc:companion-context-v1";
export const COMPANION_VIEW = "fjg-vcc-companion-actions";

export interface CompanionSelection {
  file: TFile | null;
  folder: TFolder;
}

export interface VaultCompanionBridge {
  readonly version: 1;
  context(leaf: WorkspaceLeaf): CompanionSelection | null;
  list(leaf: WorkspaceLeaf, folder: TFolder): TAbstractFile[] | null;
  parent(leaf: WorkspaceLeaf, entry: TAbstractFile): TFolder | null;
  reveal(leaf: WorkspaceLeaf, folder: TFolder): Promise<boolean>;
  preview(leaf: WorkspaceLeaf, file: TFile): Promise<boolean>;
}
