export function isSystemAbsolutePath(path: unknown): path is string {
  return typeof path === "string" && /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(path);
}

export function bindFolderPathCopy(button: HTMLElement, path: string, copy?: (path: string) => void): void {
  if (!copy) return;
  const oldTitle = button.getAttribute("title");
  button.setAttribute("title", (oldTitle ? oldTitle + " · " : "") + "Shift–Option–click to copy folder system path");
  button.addEventListener("click", event => {
    if (event.button !== 0 || !event.shiftKey || !event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    copy(path);
  }, { capture: true });
}
