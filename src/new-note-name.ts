/** Accept a single portable Markdown filename, never a path. */
export function newMarkdownFilename(input: string): string {
  const name = input.trim().replace(/\.md$/i, "").trim();
  if (!name) throw new Error("Enter a note name.");
  if (name.startsWith(".") || name.endsWith(".") ||
      /[<>:"/\\|?*\u0000-\u001f\u007f]/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new Error("Use a note name without slashes, reserved characters, or leading or trailing periods.");
  }
  if (new TextEncoder().encode(name).length > 252) throw new Error("Use a shorter note name.");
  return name + ".md";
}
