type Point = Pick<Touch, "clientX" | "clientY">;

const editableSelector = "textarea, input, [contenteditable='true'], [contenteditable='plaintext-only']";
const ignoredStart = "a, button, input, select, .cm-gutters, .cm-selectionHandle";

function focusedEditor(container: HTMLElement): HTMLElement | null {
  const el = container.ownerDocument.activeElement as HTMLElement | null;
  return el && container.contains(el) && el.matches(editableSelector) ? el : null;
}

/** Blur only this embedded editor; keep the note and edit session open. */
export function hideEmbeddedEditorKeyboard(container: HTMLElement): boolean {
  const editor = focusedEditor(container);
  if (!editor) return false;
  editor.blur();
  return true;
}

export function isDownwardEditorSwipe(start: Point, end: Point): boolean {
  const dy = end.clientY - start.clientY;
  return dy >= 56 && dy >= 1.5 * Math.abs(end.clientX - start.clientX);
}

/** The native editor keeps scrolling; the gesture never consumes touch events. */
export function bindEditorKeyboardSwipe(container: HTMLElement): () => void {
  let start: { point: Point; id: number; editor: HTMLElement } | null = null;
  const reset = () => { start = null; };
  const options = { capture: true, passive: true } as const;
  const onStart = (event: TouchEvent) => {
    reset();
    const editor = focusedEditor(container);
    const touch = event.touches[0];
    const target = event.target as Element | null;
    if (!editor || event.touches.length !== 1 || !touch || target?.closest?.(ignoredStart) ||
        container.ownerDocument.getSelection()?.isCollapsed === false) return;
    start = { point: {clientX:touch.clientX, clientY:touch.clientY}, id: touch.identifier, editor };
  };
  const onMove = (event: TouchEvent) => {
    if (!start) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !touch || touch.identifier !== start.id ||
        focusedEditor(container) !== start.editor ||
        container.ownerDocument.getSelection()?.isCollapsed === false) {
      reset();
      return;
    }
    if (isDownwardEditorSwipe(start.point, touch)) {
      reset();
      hideEmbeddedEditorKeyboard(container);
    }
  };
  container.addEventListener("touchstart", onStart, options);
  container.addEventListener("touchmove", onMove, options);
  container.addEventListener("touchend", reset, options);
  container.addEventListener("touchcancel", reset, options);
  return () => {
    reset();
    container.removeEventListener("touchstart", onStart, true);
    container.removeEventListener("touchmove", onMove, true);
    container.removeEventListener("touchend", reset, true);
    container.removeEventListener("touchcancel", reset, true);
  };
}
