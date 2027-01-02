// Theme catalog shared by the site UI and the settings API.

export type ThemeKey = "skylight" | "oled" | "dark" | "lightwhite" | "dusk" | "sage" | "sand";
export type ThemeMode = "dark" | "light";

export interface ThemeInfo {
  key: ThemeKey;
  label: string;
  blurb: string;
  mode: ThemeMode;
  swatch: string;
}

export const THEMES: ThemeInfo[] = [
  {
    key: "skylight",
    label: "Skylight",
    blurb: "sky, drifting clouds, serif type and paper cards",
    mode: "light",
    swatch: "linear-gradient(180deg,#aebbe8 0%,#cfd2ee 38%,#f1dccf 72%,#f8cbab 100%)",
  },
  {
    key: "dark",
    label: "Dark",
    blurb: "warm charcoal with quiet clay accents",
    mode: "dark",
    swatch: "linear-gradient(135deg,#1b1a18 0 55%,#cf9273 55% 100%)",
  },
  {
    key: "oled",
    label: "OLED",
    blurb: "true black with soft bone accents",
    mode: "dark",
    swatch: "linear-gradient(135deg,#000000 0 55%,#d4ccb9 55% 100%)",
  },
  {
    key: "lightwhite",
    label: "Light White",
    blurb: "clean paper white and ink",
    mode: "light",
    swatch: "linear-gradient(135deg,#f6f4ef 0 55%,#1c1b19 55% 100%)",
  },
  {
    key: "dusk",
    label: "Dusk",
    blurb: "calm blue slate for late nights",
    mode: "dark",
    swatch: "linear-gradient(135deg,#161a22 0 55%,#8fa4c4 55% 100%)",
  },
  {
    key: "sage",
    label: "Sage",
    blurb: "soft grey green",
    mode: "light",
    swatch: "linear-gradient(135deg,#edeee8 0 55%,#5d745f 55% 100%)",
  },
  {
    key: "sand",
    label: "Sand",
    blurb: "warm paper and muted clay",
    mode: "light",
    swatch: "linear-gradient(135deg,#f0ebe1 0 55%,#9a7450 55% 100%)",
  },
];

export const THEME_KEYS: ThemeKey[] = THEMES.map((t) => t.key);
export const DEFAULT_THEME: ThemeKey = "skylight";

const LEGACY: Record<string, ThemeKey> = {
  gold: "dark",
  mono: "lightwhite",
  white: "lightwhite",
  black: "oled",
};

/** Turn a stored theme (including old mono/gold/white/black values) into a valid ThemeKey. */
export function normalizeTheme(v: unknown, fallback: ThemeKey = DEFAULT_THEME): ThemeKey {
  if (typeof v === "string") {
    if (THEME_KEYS.includes(v as ThemeKey)) return v as ThemeKey;
    if (LEGACY[v]) return LEGACY[v];
  }
  return fallback;
}

export function themeMode(key: ThemeKey): ThemeMode {
  return THEMES.find((t) => t.key === key)?.mode || "light";
}

export function themeInfo(key: ThemeKey): ThemeInfo {
  return THEMES.find((t) => t.key === key) || THEMES[0];
}
