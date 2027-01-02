"use client";

// Client-side look state: theme, font and the Skylight start cards.
// Saved in localStorage per browser and mirrored to the account appearance theme.

import { DEFAULT_THEME, normalizeTheme, themeMode, type ThemeKey } from "@/lib/themes";

export type FontKey = "serif" | "sans";

export interface LookState {
  theme: ThemeKey;
  font: FontKey;
  cards: boolean;
}

export const THEME_EVENT = "chromed-theme";
export const THEME_LS = "chromed.theme.v3";
export const FONT_LS = "chromed.font.v1";
export const CARDS_LS = "chromed.cards.v1";

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function lsSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function hasStoredTheme(): boolean {
  return Boolean(lsGet(THEME_LS));
}

export function readLook(): LookState {
  const rawTheme = lsGet(THEME_LS);
  return {
    theme: rawTheme ? normalizeTheme(rawTheme, DEFAULT_THEME) : DEFAULT_THEME,
    font: lsGet(FONT_LS) === "sans" ? "sans" : "serif",
    cards: lsGet(CARDS_LS) !== "off",
  };
}

const TARGETS = ".app, .land, .admin, .lock";

function paintAttrs(el: HTMLElement | Document["documentElement"], st: LookState) {
  const mode = themeMode(st.theme);
  el.dataset.theme = st.theme;
  el.dataset.mode = mode;
  el.dataset.font = st.font;
  el.dataset.cards = st.cards ? "on" : "off";
}

/** Put the current look on <html> and every top-level surface. */
export function paintLook(st: LookState, announce = true) {
  if (typeof document === "undefined") return;
  paintAttrs(document.documentElement, st);
  document.querySelectorAll<HTMLElement>(TARGETS).forEach((el) => paintAttrs(el, st));
  if (announce) {
    try {
      window.dispatchEvent(new CustomEvent<LookState>(THEME_EVENT, { detail: st }));
    } catch {}
  }
}

/** Set attributes only when they are missing or different. Safe to call from a MutationObserver. */
export function ensureLookAttrs() {
  if (typeof document === "undefined") return;
  const st = readLook();
  const root = document.documentElement;
  if (root.dataset.theme !== st.theme || root.dataset.mode !== themeMode(st.theme)) paintAttrs(root, st);
  document.querySelectorAll<HTMLElement>(TARGETS).forEach((el) => {
    if (el.dataset.theme !== st.theme || el.dataset.mode !== themeMode(st.theme)) paintAttrs(el, st);
  });
}

/** Patch look state, save it, apply it, and optionally save the theme to the account. */
export function applyLook(patch: Partial<LookState>, opts: { persist?: boolean; sync?: boolean } = {}): LookState {
  const next: LookState = { ...readLook(), ...patch };
  if (opts.persist !== false) {
    lsSet(THEME_LS, next.theme);
    lsSet(FONT_LS, next.font);
    lsSet(CARDS_LS, next.cards ? "on" : "off");
  }
  paintLook(next);
  if (opts.sync) void syncTheme(next.theme);
  return next;
}

/** Save the chosen theme on the account. Ignored when not signed in. */
export async function syncTheme(theme: ThemeKey) {
  try {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ appearance: { theme } }),
    });
  } catch {}
}
