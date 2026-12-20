import { describe, expect, it } from "vitest";
import { newMarkdownFilename } from "./new-note-name";

describe("newMarkdownFilename", () => {
  it.each([[" Meeting notes ", "Meeting notes.md"], ["Résumé.MD", "Résumé.md"], ["Week 1.2", "Week 1.2.md"]])(
    "creates a Markdown filename for %s",
    (input, filename) => expect(newMarkdownFilename(input)).toBe(filename),
  );

  it.each(["", ".md", "../note", "folder/note", "folder\\note", ".hidden", "trailing.", "a:b", "CON", "a\nb", "é".repeat(127)])(
    "rejects invalid or path-like names (%j)",
    input => expect(() => newMarkdownFilename(input)).toThrow(),
  );
});
