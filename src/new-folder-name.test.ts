import { describe, expect, it } from "vitest";
import { newFolderName } from "./new-folder-name";

describe("newFolderName", () => {
  it.each([[" Recruitment 2027 ", "Recruitment 2027"], ["Résumé", "Résumé"], ["Notes.md", "Notes.md"], ["Round 1.2", "Round 1.2"]])(
    "accepts the exact single folder name %s",
    (input, name) => expect(newFolderName(input)).toBe(name),
  );
  it.each(["", ".", "..", "../folder", "a/b", "a\\b", ".hidden", "trailing.", "a:b", "CON", "a\nb", "é".repeat(128)])(
    "rejects invalid folder names (%j)",
    input => expect(() => newFolderName(input)).toThrow(),
  );
});
