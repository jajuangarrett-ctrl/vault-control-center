const PROVIDERS = [
  { pluginId: "fjg-file-focus-duo", command: "fjg-file-focus-duo:talk-to-vault", name: "FJG File Focus Duo" },
  { pluginId: "fjg-task-manager", command: "fjg-task-manager:talk-to-dashboard", name: "FJG Objective Manager" },
] as const;

type Provider = typeof PROVIDERS[number];
type Leaf = { getRoot(): unknown };
type Workspace<L extends Leaf> = {
  rootSplit: unknown;
  activeLeaf: L | null;
  iterateRootLeaves(callback: (leaf: L) => unknown): void;
  setActiveLeaf(leaf: L, options: { focus: false }): void;
};
export type TalkToVaultSelection = {
  folder: string; note: string;
  folderScope?: string;
  allowSource?: (path: string) => boolean;
  previewResult?: (path: string) => Promise<boolean>;
};
type EntryPoint = (selection: TalkToVaultSelection) => void | boolean;
type LaunchOptions = {
  entryPoint(provider: Provider): EntryPoint | undefined;
  execute(id: string): boolean;
  selection: TalkToVaultSelection;
  mobile?: boolean;
};
export type TalkToVaultResult =
  | { outcome: "opened"; provider: Provider; direct: boolean }
  | { outcome: "unavailable" | "failed" | "superseded" };

/** Use the same provider entry point as its own Talk to Vault button. Never
 * reveal a previously visited note: the visible dashboard owns this launch. */
export function launchTalkToVault<L extends Leaf>(
  workspace: Workspace<L>, origin: L, options: LaunchOptions
): TalkToVaultResult {
  let attached = false;
  workspace.iterateRootLeaves(leaf => { if (leaf === origin) attached = true; });
  if (!attached || origin.getRoot() !== workspace.rootSplit) return { outcome: "superseded" };
  try {
    const candidates = PROVIDERS.map(provider => ({ provider, open: options.entryPoint(provider) }));
    // Touch activation may precede Obsidian's native click-to-focus. Select the
    // pane the user actually tapped, without focusing a note or showing a keyboard.
    if (workspace.activeLeaf !== origin) {
      try { workspace.setActiveLeaf(origin, { focus: false }); }
      catch (error) { if (!options.mobile) throw error; }
    }
    const anchored = workspace.activeLeaf === origin;
    if (!anchored && !options.mobile) return { outcome: "superseded" };
    for (const { provider, open } of candidates) {
      // Mobile Duo docks against the workspace geometry, not the active
      // tab. The current preview context was provided explicitly by the caller.
      if (!open || (!anchored && provider.pluginId !== "fjg-file-focus-duo")) continue;
      if (open(options.selection) === false) return { outcome: "unavailable" };
      return { outcome: "opened", provider, direct: true };
    }
    if (!anchored) return { outcome: "superseded" };
    // The legacy command uses vault-wide search and cannot honor a locked scope.
    if (options.selection.folderScope !== undefined) return { outcome: "unavailable" };
    for (const provider of PROVIDERS) {
      if (options.execute(provider.command)) return { outcome: "opened", provider, direct: false };
    }
    return { outcome: "unavailable" };
  } catch {
    // A failing provider may already have mounted chat. Never launch a second one.
    return { outcome: "failed" };
  }
}
