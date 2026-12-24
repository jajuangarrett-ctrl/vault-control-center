import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DARK_PALETTES, DEFAULT_SETTINGS } from "./types";
import { normalizeDarkPalette, oppositeTheme } from "./theme";

function luminance(hex: string): number {
  return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
}
function contrast(a: string, b: string): number {
  const [lo, hi] = [luminance(a), luminance(b)].sort((a, b) => a - b);
  return (hi + .05) / (lo + .05);
}
describe("Dark theme palettes", () => {
  it("defaults existing users and invalid saved values to original navy", () => {
    expect(DEFAULT_SETTINGS.darkPalette).toBe("original");
    for (const bad of [undefined, null, "brown", "warm-mocha", ""]) {
      expect(normalizeDarkPalette(bad)).toBe("original");
    }
    expect(oppositeTheme("dark")).toBe("light");
    expect(oppositeTheme("light")).toBe("dark");
  });
  const css = readFileSync("styles.css", "utf8");
  for (const palette of DARK_PALETTES.filter(p => p.id !== "original")) {
    it(palette.label + " has readable white text, muted labels, links and selection accent", () => {
      expect(normalizeDarkPalette(palette.id)).toBe(palette.id);
      const block = css.split('.fjg-vcc[data-theme="dark"][data-dark-palette="' + palette.id + '"] {')[1].split("}")[0];
      const token = (name: string) => {
        const val = block.match(new RegExp("--vcc-palette-" + name + ": (#[a-fA-F0-9]{6});"))?.[1];
        expect(val).toBeTruthy();
        return val!;
      };
      for (const surface of ["chrome", "reading", "raised", "hover"]) {
        const background = token(surface);
        expect(contrast("#FFFFFF", background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(token("muted"), background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(token("link"), background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(token("accent"), background)).toBeGreaterThanOrEqual(3);
      }
    });
  }
});
