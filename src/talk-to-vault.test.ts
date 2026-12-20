import { describe, expect, it, vi } from "vitest";
import { launchTalkToVault } from "./talk-to-vault";

function fixture() {
  const main = {};
  const home = { getRoot: () => main };
  const previous = { getRoot: () => main };
  const leaves = [home, previous];
  const workspace = {
    rootSplit: main, activeLeaf: home,
    iterateRootLeaves: (cb: (leaf: typeof home) => unknown) => leaves.forEach(cb),
    setActiveLeaf: vi.fn((leaf: typeof home, _opts: {focus: false}) => { workspace.activeLeaf = leaf; }),
  };
  const open = vi.fn();
  const opts = {
    selection: { folder: "fixture", note: "fixture/current.md" },
    entryPoint: vi.fn().mockReturnValue(undefined),
    execute: vi.fn().mockReturnValue(false),
  };
  return { workspace, home, previous, leaves, open, opts, launch: () => launchTalkToVault(workspace, home, opts) };
}
describe("Vault Control Center chat", () => {
  it("opens the existing provider once on the current dashboard, with explicit selection", () => {
    const f = fixture();
    f.opts.entryPoint.mockReturnValueOnce(f.open);
    expect(f.launch()).toMatchObject({outcome:"opened", direct:true});
    expect(f.open).toHaveBeenCalledExactlyOnceWith(f.opts.selection);
    expect(f.workspace.activeLeaf).toBe(f.home);
    expect(f.workspace.setActiveLeaf).not.toHaveBeenCalled();
    expect(f.opts.execute).not.toHaveBeenCalled();
  });
  it("anchors to the dashboard if a touch reaches the handler before Obsidian focuses its tab", () => {
    const f = fixture();
    f.workspace.activeLeaf = f.previous;
    f.opts.entryPoint.mockReturnValueOnce(() => expect(f.workspace.activeLeaf).toBe(f.home));
    expect(f.launch()).toMatchObject({outcome:"opened", direct:true});
    expect(f.workspace.setActiveLeaf).toHaveBeenCalledExactlyOnceWith(f.home, {focus:false});
  });
  it("uses one compatible command when no direct provider is exposed", () => {
    const f = fixture();
    f.opts.execute.mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(f.launch()).toMatchObject({outcome:"opened", direct:false, provider:{pluginId:"fjg-task-manager"}});
    expect(f.opts.execute).toHaveBeenNthCalledWith(2, "fjg-task-manager:talk-to-dashboard");
  });
  it("does not open chat beside a closed dashboard", () => {
    const f = fixture();
    f.leaves.shift();
    expect(f.launch()).toEqual({outcome:"superseded"});
    expect(f.opts.execute).not.toHaveBeenCalled();
  });
  it("does not try a second provider after an uncertain failure", () => {
    const f = fixture();
    f.opts.entryPoint.mockReturnValueOnce(() => { throw Error("open failed"); });
    expect(f.launch()).toEqual({outcome:"failed"});
    expect(f.opts.execute).not.toHaveBeenCalled();
  });
  it("opens Duo on mobile even if Obsidian refuses the no-focus active-tab request", () => {
    const f = fixture();
    f.workspace.activeLeaf = f.previous;
    f.workspace.setActiveLeaf.mockImplementationOnce(() => { throw Error("native focus refused"); });
    f.opts.entryPoint.mockReturnValueOnce(f.open);
    expect(launchTalkToVault(f.workspace, f.home, {...f.opts, mobile:true})).toMatchObject({outcome:"opened", direct:true});
    expect(f.open).toHaveBeenCalledExactlyOnceWith(f.opts.selection);
    expect(f.opts.execute).not.toHaveBeenCalled();
  });

});

it("never falls back to a vault-wide command when opening a locked folder", () => {
  const f = fixture();
  f.opts.execute.mockReturnValue(true);
  expect(launchTalkToVault(f.workspace, f.home, {
    ...f.opts, selection: { folder: "fixture", note: "", folderScope: "fixture" },
  })).toMatchObject({ outcome: "unavailable" });
  expect(f.opts.execute).not.toHaveBeenCalled();
});
