import { expect, it, vi } from "vitest";
vi.mock("obsidian", () => ({ Platform: {}, setIcon: vi.fn() }));
import { buildFolderMarkdownIndex } from "./live-folder-overview";
import type { VaultFolderListing } from "./vault-browser";

it("includes the real files in nested folder order and safely encodes filenames", () => {
  const root = "Programs/Example";
  const reports = root + "/Reports";
  const nested = reports + "/Prior Year";
  const list = (path: string, names: string[], children: { path: string; name: string }[] = []): VaultFolderListing => ({
    path, breadcrumbs: [], folders: children,
    files: names.map(name => ({name, title:name, path:path + "/" + name, extension:"md", modifiedAt:0, createdAt:0, size:0, category:"programs"})),
  });
  const snapshots = new Map([
    [root, list(root, ["Read me.md"], [{ path: reports, name: "Reports" }])],
    [reports, list(reports, ["FY (1).pdf"], [{ path: nested, name: "Prior Year" }])],
    [nested, list(nested, ["Results #1.md"])],
  ]);
  expect(buildFolderMarkdownIndex("Example", root, path => snapshots.get(path) ?? null))
    .toBe("# Example · Folder Index\n\n- [Read me.md](Programs/Example/Read%20me.md)\n- **Reports**\n  - [FY (1).pdf](Programs/Example/Reports/FY%20%281%29.pdf)\n  - **Prior Year**\n    - [Results #1.md](Programs/Example/Reports/Prior%20Year/Results%20%231.md)\n");
});
