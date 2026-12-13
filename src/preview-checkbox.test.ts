import { describe, expect, it } from "vitest";
import { confirmsPreviewTask, previewTaskOffsets, togglePreviewTask } from "./preview-checkbox";

const item = (offset: number, task = " ") => ({task, position: { start: {offset}, end: {offset: 0} }});

describe("preview task saving", () => {
  it("changes only the selected marker for repeated, nested and ordered items", () => {
    const lines = ["- [ ] Same", "  - [X] Same", "> 3. [ ] Same", "4) [/] Custom"];
    const text = lines.join("\r\n");
    const offsets = previewTaskOffsets(text, lines.map((_, i) => item(lines.slice(0,i).reduce((n,l) => n + l.length + 2, 0), [" ", "X", " ", "/"][i])));
    expect(togglePreviewTask(text, offsets[2])).toBe(lines.map((l, i) => i === 2 ? "> 3. [x] Same" : l).join("\r\n"));
    expect(togglePreviewTask(text, offsets[1])).toBe(lines.map((l, i) => i === 1 ? "  - [ ] Same" : l).join("\r\n"));
    expect(togglePreviewTask(text, offsets[3])).toBeNull();
  });
  it("ignores non-task metadata and rejects stale or invalid source positions", () => {
    expect(previewTaskOffsets("- [x] A", [{...item(0),task:undefined},item(0),item(4)])).toEqual([-1,-1]);
    expect(togglePreviewTask("- [ ] A", 0)).toBeNull();
  });
  it("requires an exact one-item render change", () => {
    expect(confirmsPreviewTask(["", "", "x"], ["", "x", "x"], 1, "x")).toBe(true);
    expect(confirmsPreviewTask(["", "", "x"], ["x", "", "x"], 1, "x")).toBe(false);
    expect(confirmsPreviewTask(["", "", "x"], ["x", "x", "x"], 1, "x")).toBe(false);
    expect(confirmsPreviewTask(["", "", "x"], ["", "x"], 1, "x")).toBe(false);
  });
});
