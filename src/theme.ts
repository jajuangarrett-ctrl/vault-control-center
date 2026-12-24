import { DARK_PALETTES, type DashboardSettings, type DashboardTheme, type DarkPalette } from "./types";

const THEME_CLASSES = ["fjg-vcc-theme-dark", "fjg-vcc-theme-light"];
const SHELL_CLASS = "fjg-vcc-shell-enabled";

export function normalizeDarkPalette(value: unknown): DarkPalette {
  return DARK_PALETTES.find(palette => palette.id === value)?.id ?? "original";
}

export function applyDashboardTheme(settings: Pick<DashboardSettings, "theme" | "darkPalette" | "applyShellTheme">): void {
  const body = document.body;
  body.classList.remove(...THEME_CLASSES, SHELL_CLASS);
  body.classList.add(`fjg-vcc-theme-${settings.theme}`);
  const palette = normalizeDarkPalette(settings.darkPalette);
  if (settings.theme === "dark" && palette !== "original") {
    body.dataset.fjgVccDarkPalette = palette;
  } else {
    delete body.dataset.fjgVccDarkPalette;
  }

  if (settings.applyShellTheme) {
    body.classList.add(SHELL_CLASS);
  }
}

export function clearDashboardTheme(): void {
  document.body.classList.remove(...THEME_CLASSES, SHELL_CLASS);
  delete document.body.dataset.fjgVccDarkPalette;
}

export function oppositeTheme(theme: DashboardTheme): DashboardTheme {
  return theme === "dark" ? "light" : "dark";
}

