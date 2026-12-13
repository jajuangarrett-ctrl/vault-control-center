import type { WorkspaceLeaf } from "obsidian";

interface CaptureTodayBridge {
  mountTodayRelatedV1(root: HTMLElement, path: string, leaf: WorkspaceLeaf): () => void;
}

export function mountCaptureToday(provider: unknown, createHost: () => HTMLElement, path: string, leaf: WorkspaceLeaf): (() => void) | undefined {
  const bridge = provider as Partial<CaptureTodayBridge> | null;
  if (typeof bridge?.mountTodayRelatedV1 !== "function") return;
  const host = createHost();
  try {
    return bridge.mountTodayRelatedV1(host, path, leaf);
  } catch {
    host.textContent = "Capture & Relate could not load. Try reopening Vault Control Center.";
  }
}
