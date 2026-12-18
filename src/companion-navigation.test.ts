import { describe, expect, it } from "vitest";
import { exactNoteLink, FolderHistory } from "./companion-navigation";

describe("Vault Center companion folder history", () => {
  it("navigates up, back and forward without trimming real names", () => {
    const h = new FolderHistory<string>();
    h.visit("Career/Teaching /Materials");
    h.visit("Career/Teaching ");
    expect(h.step("back", () => true)).toBe("Career/Teaching /Materials");
    expect(h.step("forward", () => true)).toBe("Career/Teaching ");
    h.step("back", () => true);
    h.visit("Career/Teaching /Different");
    expect(h.canForward).toBe(false);
  });

  it("skips removed folders without falling back to another pane", () => {
    const h = new FolderHistory<string>();
    h.visit("A"); h.visit("A/B"); h.visit("A/B/C");
    expect(h.step("back", (path) => path === "A")).toBe("A");
    expect(h.canForward).toBe(false);
    h.reset();
    expect(h.current).toBeNull();
  });
});

describe("companion note links", () => {
  it("keeps directories to disambiguate identical basenames", () => {
    expect(exactNoteLink("Career/Teaching /Overview.md")).toBe("[[Career/Teaching /Overview]]");
    expect(exactNoteLink("Career/Elsewhere/Overview.md")).toBe("[[Career/Elsewhere/Overview]]");
  });
  it("uses an encoded Markdown link for wikilink delimiters", () => {
    expect(exactNoteLink("Career/Decision #1.md")).toBe("[Open file](<Career/Decision%20%231.md>)");
  });
});
