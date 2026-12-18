/** History is scoped to one panel and selected VCC pane; never persisted in the vault. */
export class FolderHistory<T> {
  current: T | null = null;
  private backStack: T[] = [];
  private forwardStack: T[] = [];

  get canBack(): boolean { return this.backStack.length > 0; }
  get canForward(): boolean { return this.forwardStack.length > 0; }

  reset(folder: T | null = null): void {
    this.current = folder;
    this.backStack = [];
    this.forwardStack = [];
  }

  visit(folder: T): void {
    if (folder === this.current) return;
    if (this.current !== null) this.backStack.push(this.current);
    this.current = folder;
    this.forwardStack = [];
  }

  step(direction: "back" | "forward", available: (folder: T) => boolean): T | null {
    const source = direction === "back" ? this.backStack : this.forwardStack;
    const destination = direction === "back" ? this.forwardStack : this.backStack;
    while (source.length) {
      const folder = source.pop()!;
      if (!available(folder)) continue;
      if (this.current !== null && available(this.current)) destination.push(this.current);
      this.current = folder;
      return folder;
    }
    return null;
  }
}

export function exactNoteLink(path: string): string {
  if (/[\[\]#|^%\n\r]/.test(path)) {
    return `[Open file](<${path.split("/").map(encodeURIComponent).join("/")}>)`;
  }
  return `[[${path.replace(/\.md$/i, "")}]]`;
}
