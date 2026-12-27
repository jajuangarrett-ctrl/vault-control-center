import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class MockItemView {
    app: unknown;

    constructor(leaf: { app?: unknown } = {}) {
      this.app = leaf.app;
    }

    getState(): Record<string, unknown> {
      return {};
    }

    async setState(): Promise<void> {}
  }

  return {
    Component: class {},
    FuzzySuggestModal: class {},
    Modal: class {},
    ItemView: MockItemView,
    MarkdownRenderer: { render: vi.fn() },
    MarkdownView: class extends MockItemView {},
    Notice: class {},
    Platform: {isMobile:false},
    TFile: class {},
    TFolder: class {},
    Vault: class {},
    getFrontMatterInfo: () => ({ contentStart: 0 }),
    normalizePath: (path: string) => path,
    parseLinktext: (path: string) => ({ path, subpath: "" }),
    requestUrl: vi.fn(),
    setIcon: vi.fn(),
  };
});

import { TFolder, Platform } from "obsidian";
import type { DashboardData, DashboardFileItem, DashboardProgram } from "./data";
import { VaultControlCenterView } from "./view";

describe("background dashboard refresh", () => {
  it("defers hidden data work and refreshes when the view becomes visible", async () => {
    const view = Object.create(VaultControlCenterView.prototype);
    let visible = false;
    view.contentEl = { isShown: () => visible };
    view.refresh = vi.fn().mockResolvedValue(undefined);
    await view.refreshWhenVisible();
    await view.refreshWhenVisible();
    expect(view.refresh).not.toHaveBeenCalled();
    expect(view.backgroundRefreshPending).toBe(true);
    visible = true;
    view.onResize();
    expect(view.refresh).toHaveBeenCalledTimes(1);
    expect(view.backgroundRefreshPending).toBe(false);
    view.onResize();
    expect(view.refresh).toHaveBeenCalledTimes(1);
  });

  it("honors an explicit refresh even while hidden", async () => {
    const view = Object.create(VaultControlCenterView.prototype);
    view.contentEl = { isShown: () => false };
    view.refresh = vi.fn().mockResolvedValue(undefined);
    await view.refreshWhenVisible(true);
    expect(view.refresh).toHaveBeenCalledWith(true);
    expect(view.backgroundRefreshPending).toBe(false);
  });
});

describe("background Markdown preview preservation", () => {
  function setup() {
    const file = { path: "note.md" };
    const rendered = { file, path: file.path, body: { isConnected: true }, source: "- [ ] A" };
    const read = vi.fn().mockResolvedValue(rendered.source);
    const instance = Object.assign(Object.create(VaultControlCenterView.prototype), {
      markdownPreview: rendered,
      activePreviewFile: file,
      markdownPaneMode: "preview",
      previewTaskWrites: new Map<string, Promise<void>>(),
      app: { vault: { getAbstractFileByPath: () => file, read } },
    });
    return { instance, rendered, read };
  }

  it("keeps the mounted note after waiting for a checkbox already updated in place", async () => {
    const { instance, rendered, read } = setup();
    let finish!: () => void;
    const write = new Promise<void>(resolve => { finish = resolve; }).finally(() => {
      rendered.source = "- [x] A";
      read.mockResolvedValue(rendered.source);
      instance.previewTaskWrites.delete("note.md");
    });
    instance.previewTaskWrites.set("note.md", write);
    const keep = instance.keepCurrentMarkdownPreview();
    expect(read).not.toHaveBeenCalled();
    finish();
    await expect(keep).resolves.toBe(true);
  });

  it("allows real source edits and renames to refresh the preview", async () => {
    const { instance, rendered, read } = setup();
    read.mockResolvedValue("- [ ] A changed elsewhere");
    await expect(instance.keepCurrentMarkdownPreview()).resolves.toBe(false);
    read.mockResolvedValue(rendered.source);
    rendered.file.path = "renamed.md";
    await expect(instance.keepCurrentMarkdownPreview()).resolves.toBe(false);
  });
});

interface FolderRailViewInternals {
  route: string;
  rootEl: HTMLElement | null;
  data: unknown;
  folderRailCollapsed: boolean;
  searchInputEl: HTMLInputElement | null;
  renderState: {
    query: string;
    selectedAreaPath: string;
    selectedAreaFolderPath: string;
    selectedProgramPath: string;
    selectedProgramFolderPath: string;
  };
  syncFolderRailAttribute: () => void;
  currentFolderPath: () => string;
  canCopyCurrentFolderPath: () => boolean;
  copyCurrentFolderPath: (path?: string, fullPath?: boolean) => Promise<boolean>;
  renderContext: () => {
    setFolderRailCollapsed: (collapsed: boolean) => void;
    clearSearch: () => void;
    selectAreaFolder: (path: string) => void;
    selectProgramFolder: (path: string) => void;
    copyFolderPath: (path: string, fullPath?: boolean) => void;
  };
}

class AttributeHost {
  private readonly attributes = new Map<string, string>();

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
}

describe("folder rail state", () => {
  it("starts closed even with an older workspace default, and restores an explicit choice", async () => {
    const source = makeView();
    expect(source.getState().folderListCollapsed).toBe(true);
    await source.setState({ route: "areas", folderRailCollapsed: false }, {} as never);
    expect(source.getState().folderListCollapsed).toBe(true);

    const internals = source as unknown as FolderRailViewInternals;
    internals.data = dashboardData({});
    internals.renderContext().setFolderRailCollapsed(false);
    expect(source.app.workspace.requestSaveLayout).toHaveBeenCalledOnce();
    const restored = makeView();
    await restored.setState(source.getState(), {} as never);
    expect(restored.getState()).toMatchObject({ route: "areas", folderListCollapsed: false });
  });

  it("synchronizes the collapsed layout attribute through the render context", () => {
    const view = makeView();
    const internals = view as unknown as FolderRailViewInternals;
    const root = new AttributeHost();
    internals.route = "areas";
    internals.rootEl = root as unknown as HTMLElement;
    internals.data = {};

    const context = internals.renderContext();
    context.setFolderRailCollapsed(true);

    expect(root.getAttribute("data-folder-rail-collapsed")).toBe("true");
    expect(view.getState().folderListCollapsed).toBe(true);

    context.setFolderRailCollapsed(false);
    expect(root.getAttribute("data-folder-rail-collapsed")).toBeNull();
    expect(view.getState().folderListCollapsed).toBe(false);
  });

  it("only applies the layout attribute on Areas and Programs routes", () => {
    const view = makeView();
    const internals = view as unknown as FolderRailViewInternals;
    const root = new AttributeHost();
    internals.rootEl = root as unknown as HTMLElement;
    internals.folderRailCollapsed = true;

    internals.route = "programs";
    internals.syncFolderRailAttribute();
    expect(root.getAttribute("data-folder-rail-collapsed")).toBe("true");

    internals.renderState.query = "cw";
    internals.syncFolderRailAttribute();
    expect(root.getAttribute("data-folder-rail-collapsed")).toBeNull();

    internals.renderState.query = "";
    internals.syncFolderRailAttribute();
    expect(root.getAttribute("data-folder-rail-collapsed")).toBe("true");

    internals.route = "recent";
    internals.syncFolderRailAttribute();
    expect(root.getAttribute("data-folder-rail-collapsed")).toBeNull();
  });

  it("clears search without changing the pre-search folder selection", () => {
    const view = makeView();
    const internals = view as unknown as FolderRailViewInternals;
    const focus = vi.fn();
    const searchInput = { value: "cw", focus } as unknown as HTMLInputElement;
    internals.data = {};
    internals.searchInputEl = searchInput;
    internals.renderState.query = "cw";
    internals.renderState.selectedAreaPath = "03 Areas/Recruitment";
    internals.renderState.selectedAreaFolderPath =
      "03 Areas/Recruitment/Hire CalWORKs - ISSP Counselor";
    internals.renderState.selectedProgramPath = "02 Programs/BSSP";
    internals.renderState.selectedProgramFolderPath = "02 Programs/BSSP/Events";

    internals.renderContext().clearSearch();

    expect(internals.renderState.query).toBe("");
    expect(searchInput.value).toBe("");
    expect(internals.renderState.selectedAreaPath).toBe("03 Areas/Recruitment");
    expect(internals.renderState.selectedAreaFolderPath).toBe(
      "03 Areas/Recruitment/Hire CalWORKs - ISSP Counselor"
    );
    expect(internals.renderState.selectedProgramPath).toBe("02 Programs/BSSP");
    expect(internals.renderState.selectedProgramFolderPath).toBe(
      "02 Programs/BSSP/Events"
    );
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe("copy current folder path", () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    writeText.mockReset();
    writeText.mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal("window", {
      setTimeout: (callback: TimerHandler) => {
        if (typeof callback === "function") callback();
        return 1;
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("copies the active Programs root, child, and breadcrumb parent as vault-relative paths", async () => {
    const program = folderRoot(
      "Rising Scholar Program",
      "02 Programs/Rising Scholar Program",
      [
        dashboardFile(
          "02 Programs/Rising Scholar Program/Overview.md",
          "programs"
        ),
        dashboardFile(
          "02 Programs/Rising Scholar Program/Grant Administration/Budget.md",
          "programs"
        ),
      ]
    );
    const data = dashboardData({ programs: [program] });
    const view = makeView(folderPaths(data));
    const internals = view as unknown as FolderRailViewInternals;
    internals.data = data;
    internals.route = "programs";
    internals.renderState.selectedProgramPath = program.path;
    internals.renderState.selectedProgramFolderPath = program.path;

    expect(internals.canCopyCurrentFolderPath()).toBe(true);
    expect(await internals.copyCurrentFolderPath()).toBe(true);

    const context = internals.renderContext();
    const child = `${program.path}/Grant Administration`;
    context.selectProgramFolder(child);
    expect(internals.currentFolderPath()).toBe(child);
    context.copyFolderPath(child);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));

    context.selectProgramFolder(program.path);
    expect(internals.currentFolderPath()).toBe(program.path);
    expect(await internals.copyCurrentFolderPath()).toBe(true);

    expect(writeText.mock.calls.map(([path]) => path)).toEqual([
      program.path,
      child,
      program.path,
    ]);
    expect(writeText.mock.calls.flat().join("\n")).not.toContain("/Users/");
  });

  it("keeps the copied Areas path current after drilling down and returning to its parent", async () => {
    const area = folderRoot("Scheduling", "03 Areas/Scheduling", [
      dashboardFile("03 Areas/Scheduling/Calendar.md", "areas"),
      dashboardFile(
        "03 Areas/Scheduling/Academic Calendar/2026 Dates.md",
        "areas"
      ),
    ]);
    const data = dashboardData({ areas: [area] });
    const view = makeView(folderPaths(data));
    const internals = view as unknown as FolderRailViewInternals;
    internals.data = data;
    internals.route = "areas";
    internals.renderState.selectedAreaPath = area.path;
    internals.renderState.selectedAreaFolderPath = area.path;
    const context = internals.renderContext();

    const child = `${area.path}/Academic Calendar`;
    context.selectAreaFolder(child);
    expect(await internals.copyCurrentFolderPath()).toBe(true);

    context.selectAreaFolder(area.path);
    expect(await internals.copyCurrentFolderPath()).toBe(true);

    expect(writeText.mock.calls.map(([path]) => path)).toEqual([
      child,
      area.path,
    ]);
    expect(writeText.mock.calls.flat().join("\n")).not.toContain("/Users/");
  });

  it("copies the full path of the currently browsed folder, never a stale selection or a file", async () => {
    const root = "03 Areas/Career";
    const child = `${root}/Teaching`;
    const file = `${child}/Lesson.md`;
    const area = folderRoot("Career", root, [dashboardFile(file, "areas")]);
    const data = dashboardData({ areas: [area] });
    const getFullPath = vi.fn((path: string) => `/Vault Test/${path}`);
    const view = makeView(folderPaths(data), { getFullPath });
    const internals = view as unknown as FolderRailViewInternals;
    internals.data = data;
    internals.route = "areas";
    internals.renderState.selectedAreaPath = root;
    internals.renderState.selectedAreaFolderPath = root;
    const context = internals.renderContext();
    context.selectAreaFolder(child);
    expect(await internals.copyCurrentFolderPath(root, true)).toBe(false);
    expect(await internals.copyCurrentFolderPath(file, true)).toBe(false);
    expect(await internals.copyCurrentFolderPath(child)).toBe(true);
    context.copyFolderPath(child, true);
    await vi.waitFor(() => expect(writeText.mock.calls.flat()).toEqual([child, `/Vault Test/${child}`]));
    expect(getFullPath.mock.calls).toEqual([[child]]);
  });

  it("never copies a relative value when the system-path action is unavailable", async () => {
    const root="03 Areas/Career", area=folderRoot("Career",root,[]);
    const data=dashboardData({areas:[area]});
    const getFullPath=vi.fn(()=>root);
    const view=makeView(folderPaths(data),{getFullPath});
    const internals=view as unknown as FolderRailViewInternals;
    internals.data=data;internals.route="areas";
    internals.renderState.selectedAreaPath=root;internals.renderState.selectedAreaFolderPath=root;
    expect(await internals.copyCurrentFolderPath(root,true)).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    expect(await internals.copyCurrentFolderPath(root)).toBe(true);
    expect(writeText).toHaveBeenCalledWith(root);
  });

  it("rejects copying outside Areas or Programs and never writes an absolute path", async () => {
    const program = folderRoot(
      "Rising Scholar Program",
      "02 Programs/Rising Scholar Program",
      [dashboardFile("02 Programs/Rising Scholar Program/Overview.md", "programs")]
    );
    const data = dashboardData({ programs: [program] });
    const view = makeView(folderPaths(data));
    const internals = view as unknown as FolderRailViewInternals;
    internals.data = data;
    internals.route = "recent";
    internals.renderState.selectedProgramPath = program.path;
    internals.renderState.selectedProgramFolderPath = program.path;

    expect(internals.currentFolderPath()).toBe("");
    expect(internals.canCopyCurrentFolderPath()).toBe(false);
    expect(await internals.copyCurrentFolderPath()).toBe(false);
    expect(
      await internals.copyCurrentFolderPath(
        `/Users/franklingarrett/FJG Vault/${program.path}`
      )
    ).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });
});

function makeView(knownFolderPaths: ReadonlySet<string> = new Set(), adapter: object = {}): VaultControlCenterView {
  const folder = Object.create(TFolder.prototype) as TFolder;
  return new VaultControlCenterView(
    {
      app: {
        workspace: { requestSaveLayout: vi.fn() },
        vault: {
          adapter,
          getAbstractFileByPath: (path: string) =>
            knownFolderPaths.has(path) ? folder : null,
        },
      },
    } as never,
    { settings: {}, fileReview: { snapshot: { rows: [], dismissedRows: [], coverage: [], message: "" } } } as never
  );
}

function folderRoot(
  name: string,
  path: string,
  files: DashboardFileItem[]
): DashboardProgram {
  return { name, path, count: files.length, files };
}

function dashboardFile(
  path: string,
  category: DashboardFileItem["category"]
): DashboardFileItem {
  const name = path.split("/").at(-1) ?? path;
  return {
    title: name.replace(/\.[^.]+$/, ""),
    name,
    path,
    extension: name.split(".").at(-1) ?? "",
    modifiedAt: 1,
    createdAt: 1,
    size: 1,
    category,
  };
}

function dashboardData({
  programs = [],
  areas = [],
}: {
  programs?: DashboardProgram[];
  areas?: DashboardProgram[];
}): DashboardData {
  const areasRoot = folderRoot(
    "All Areas",
    "03 Areas",
    areas.flatMap((area) => area.files)
  );
  return {
    programs,
    areas,
    areasRoot,
  } as DashboardData;
}

function folderPaths(data: DashboardData): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const root of [data.areasRoot, ...data.areas, ...data.programs]) {
    paths.add(root.path);
    for (const file of root.files) {
      const segments = file.path.split("/");
      while (segments.length > 1) {
        segments.pop();
        paths.add(segments.join("/"));
      }
    }
  }
  return paths;
}

describe("dashboard keyboard boundaries", () => {
  it("does not intercept slash keys sent outside the dashboard, including native modals", () => {
    const view = makeView() as any;
    view.rootEl = { isConnected: true, contains: () => false };
    view.app = { workspace: { getActiveViewOfType: () => view } };
    view.searchInputEl = { focus: vi.fn() };
    const event = { key: "/", target: { matches: () => false }, preventDefault: vi.fn() };
    view.handleKeyboard(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(view.searchInputEl.focus).not.toHaveBeenCalled();
  });
});

describe("mobile folder detail navigation", () => {
  afterEach(()=>{ (Platform as any).isMobile=false; vi.unstubAllGlobals(); });
  it("collapses the roots after a narrow mobile selection, scrolls controls into view, and can reopen without losing selection", () => {
    (Platform as any).isMobile=true;
    const view=makeView() as any;
    const scrollIntoView=vi.fn(), focus=vi.fn();
    view.contentRegionEl={clientWidth:390,querySelector:(selector:string)=>selector.includes("heading")?{focus}:selector.includes("program-layout")?{clientWidth:342}:{scrollIntoView}};
    view.rootEl=new AttributeHost();
    view.data=dashboardData({});
    view.route="areas";
    view.renderContent=vi.fn(()=>view.syncFolderRailAttribute());
    view.currentFolderPath=()=>"03 Areas/Department/Subfolder";
    const dispatchEvent=vi.fn();
    vi.stubGlobal("window",{setTimeout:(fn:()=>void)=>fn(),dispatchEvent});
    vi.stubGlobal("CustomEvent",class {constructor(public type:string,public options:unknown){}});
    view.focusFolderHeading();
    expect(view.rootEl.getAttribute("data-folder-rail-collapsed")).toBe("true");
    expect(scrollIntoView).toHaveBeenCalledWith({block:"start",behavior:"instant"});
    expect(view.rootEl.getAttribute("data-mobile-folder-detail")).toBe("true");
    expect(view.rootEl.getAttribute("data-folder-drill-down")).toBe("true");
    expect(dispatchEvent).toHaveBeenCalledOnce();
    expect(view.folderRailCollapsed).toBe(true);
    view.renderContext().setFolderRailCollapsed(false);
    expect(view.rootEl.getAttribute("data-folder-rail-collapsed")).toBeNull();
    expect(view.currentFolderPath()).toBe("03 Areas/Department/Subfolder");
    expect(view.rootEl.getAttribute("data-mobile-folder-detail")).toBe("true");
    view.contentRegionEl.querySelector=(selector:string)=>selector.includes("heading")?{focus}:selector.includes("program-layout")?{clientWidth:867}:{scrollIntoView};
    view.focusFolderHeading();
    expect(view.effectiveFolderRailCollapsed()).toBe(false);
  });
  it("keeps desktop selection focus without changing the preference",()=>{
    const view=makeView() as any;
    const focus=vi.fn();
    view.contentRegionEl={clientWidth:867,querySelector:()=>({focus})};
    view.renderContent=vi.fn();
    vi.stubGlobal("window",{setTimeout:(fn:()=>void)=>fn()});
    view.focusFolderHeading();
    expect(focus).toHaveBeenCalledWith({preventScroll:true});
    expect(view.renderContent).toHaveBeenCalledOnce();
    expect(view.mobileFolderDetail).toBe(true);
    expect(view.effectiveFolderRailCollapsed()).toBe(true);
  });
});

describe("mobile Back and tab return",()=>{
 afterEach(()=>{(Platform as any).isMobile=false;vi.unstubAllGlobals();});
 it.each(["areas","programs"])("returns to the %s list when its active tab is tapped again", route=>{
  (Platform as any).isMobile=true;
  const view=makeView() as any;view.route=route;view.data=dashboardData({});
  view.folderRailCollapsed=true;view.mobileFolderDetail=true;
  view.renderState.query="stale filter";view.searchInputEl={value:"stale filter"};
  view.rootEl=new AttributeHost();view.renderContent=vi.fn(()=>view.syncFolderRailAttribute());
  view.contentEl={scrollTo:vi.fn()};view.contentRegionEl={querySelector:()=>null,scrollTo:vi.fn()};
  view.navigate(route);
  expect(view.contentEl.scrollTo).toHaveBeenCalledWith({top:0});
  expect(view.contentRegionEl.scrollTo).not.toHaveBeenCalled();
  expect(view.effectiveFolderRailCollapsed()).toBe(false);
  expect(view.folderRailCollapsed).toBe(true); // mobile Back does not overwrite the saved desktop preference
  expect(view.renderState.query).toBe("");
  expect(view.rootEl.getAttribute("data-mobile-folder-detail")).toBeNull();
  expect(view.rootEl.getAttribute("data-mobile-folder-roots")).toBe("true");
  // Returning again at the top remains an explicit list view, not a scroll-only no-op.
  view.showFolderRoots();
  expect(view.rootEl.getAttribute("data-mobile-folder-roots")).toBe("true");
  vi.stubGlobal("window",{setTimeout:vi.fn(),dispatchEvent:vi.fn()});
  view.currentFolderPath=()=>"";
  view.focusFolderHeading();
  expect(view.rootEl.getAttribute("data-mobile-folder-roots")).toBeNull();
 });
 it("scrolls the actual mobile host when changing tabs",()=>{
  (Platform as any).isMobile=true;
  const view=makeView() as any;view.route="areas";
  view.closePreview=vi.fn();view.renderRouteTabs=vi.fn();view.renderMobileDock=vi.fn();view.renderContent=vi.fn();
  view.contentEl={scrollTo:vi.fn()};view.contentRegionEl={scrollTo:vi.fn()};
  view.navigate("programs");
  expect(view.route).toBe("programs");
  expect(view.contentEl.scrollTo).toHaveBeenCalledWith({top:0});
  expect(view.contentRegionEl.scrollTo).not.toHaveBeenCalled();
 });
 it("keeps explicit Hide list usable on a wide mobile panel",()=>{
  (Platform as any).isMobile=true;
  const view=makeView() as any;view.data=dashboardData({});view.route="areas";view.rootEl=new AttributeHost();
  view.contentRegionEl={clientWidth:867,querySelector:()=>null};
  view.renderContext().setFolderRailCollapsed(true);
  expect(view.effectiveFolderRailCollapsed()).toBe(true);
  expect(view.folderRailCollapsed).toBe(true);
  view.renderContext().setFolderRailCollapsed(false);
  expect(view.effectiveFolderRailCollapsed()).toBe(false);
 });
});
