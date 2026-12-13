import { expect, it, vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { mountCaptureToday } from "./capture-today";

it("does not create an empty panel with Capture & Relate absent or outdated", () => {
  const host = vi.fn();
  expect(mountCaptureToday(undefined, host, "", {} as WorkspaceLeaf)).toBeUndefined();
  expect(mountCaptureToday({}, host, "", {} as WorkspaceLeaf)).toBeUndefined();
  expect(host).not.toHaveBeenCalled();
});
it("mounts the shared presentation with the last note path and preserves lifecycle cleanup", () => {
  const root = {} as HTMLElement, leaf = {} as WorkspaceLeaf, dispose = vi.fn();
  const bridge = { mountTodayRelatedV1: vi.fn(() => dispose) };
  expect(mountCaptureToday(bridge, () => root, "Program.md", leaf)).toBe(dispose);
  expect(bridge.mountTodayRelatedV1).toHaveBeenCalledWith(root, "Program.md", leaf);
});
