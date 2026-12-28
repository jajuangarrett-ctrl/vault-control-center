/** A single portable folder name, not a path. */
export function newFolderName(input: string): string {
  const name = input.trim();
  if (!name) throw new Error("Enter a folder name.");
  if (name.startsWith(".") || name.endsWith(".") ||
      /[<>:"/\\|?*\u0000-\u001f\u007f]/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new Error("Use a folder name without slashes, reserved characters, or leading or trailing periods.");
  }
  if (new TextEncoder().encode(name).length > 255) throw new Error("Use a shorter folder name.");
  return name;
}
