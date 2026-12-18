import { describe, expect, it, vi } from "vitest";
import { takeFileFolderGesture } from "./file-folder-gesture";

describe("file folder gesture", () => {
  const event = (overrides = {}) => ({
    button: 0, shiftKey: true, altKey: false, ctrlKey: false, metaKey: false,
    preventDefault: vi.fn(), stopImmediatePropagation: vi.fn(), ...overrides,
  });
  it("consumes Shift-left-click before a row's usual open handler", () => {
    const shift = event();
    expect(takeFileFolderGesture(shift)).toBe(true);
    expect(shift.preventDefault).toHaveBeenCalledOnce();
    expect(shift.stopImmediatePropagation).toHaveBeenCalledOnce();
  });
  it.each([{shiftKey:false},{altKey:true},{metaKey:true},{ctrlKey:true},{button:2}])(
    "leaves ordinary and other modified clicks alone: %o", flags => {
      const other = event(flags);
      expect(takeFileFolderGesture(other)).toBe(false);
      expect(other.preventDefault).not.toHaveBeenCalled();
    });
});
