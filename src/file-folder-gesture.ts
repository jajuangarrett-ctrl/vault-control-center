type Gesture = Pick<MouseEvent, "shiftKey" | "altKey" | "metaKey" | "ctrlKey" | "button" | "preventDefault" | "stopImmediatePropagation">;

/** Shift alone means browse. Preserve primary activation and other modifier gestures. */
export function takeFileFolderGesture(event: Gesture): boolean {
  if (!event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.button !== 0) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

export function bindFileFolderGesture(element: HTMLElement, path: string, browse: (path: string) => void): void {
  if (!path) return;
  const hint = "Shift-click to browse the containing folder";
  element.title = element.title ? element.title + " · " + hint : hint;
  element.addEventListener("click", (event) => {
    if (takeFileFolderGesture(event)) browse(path);
  }, { capture: true });
}
