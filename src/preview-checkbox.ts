/** Candidate offsets come from Obsidian's parsed Markdown list items, never from
 * text search or from the visible label (which can be repeated). */
export interface PreviewTask {
  task?: string;
  position: { start: { offset: number }; end: { offset: number } };
}

export function previewTaskOffsets(markdown: string, items: PreviewTask[]): number[] {
  return items.filter(item => item.task !== undefined).map(item => {
    const start = item.position.start.offset;
    const end = markdown.indexOf("\n", start);
    const line = markdown.slice(start, end < 0 ? undefined : end);
    const marker = /^([\t ]*(?:>[\t ]*)*(?:[-+*]|\d{1,9}[.)])[\t ]+\[)([^\]\r\n])\](?=[\t \r]|$)/.exec(line);
    return start >= 0 && marker && marker[2] === item.task ? start + marker[1].length : -1;
  });
}

export function togglePreviewTask(markdown: string, offset: number): string | null {
  if (offset < 0 || markdown[offset - 1] !== "[" || markdown[offset + 1] !== "]") return null;
  const current = markdown[offset];
  if (current !== " " && current !== "x" && current !== "X") return null;
  return markdown.slice(0, offset) + (current === " " ? "x" : " ") + markdown.slice(offset + 1);
}

/** A detached render of the proposed change must alter exactly the tapped
 * rendered item. This rejects stale metadata, embeds, and ambiguous mappings. */
export function confirmsPreviewTask(before: string[], after: string[], index: number, expected: string): boolean {
  return confirmsPreviewTaskBatch(before, after, new Map([[index, expected]]));
}

/** Validate all queued changes in one render without allowing any bystander
 * checkbox to change or move. */
export function confirmsPreviewTaskBatch(
  before: string[], after: string[], expected: ReadonlyMap<number, string>
): boolean {
  return expected.size > 0 && before.length === after.length &&
    Array.from(expected).every(([i, state]) => i >= 0 && i < before.length && before[i] !== state) &&
    before.every((state, i) => after[i] === (expected.get(i) ?? state));
}
