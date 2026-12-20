// App settings stored in the account's settings collection.

import { getSetting, setSetting } from "./store";

export interface AutoApprove {
  /** Send email at once without an approval step. */
  email: boolean;
  /** Commit files and open issues at once without an approval step. */
  repo: boolean;
}

export const DEFAULT_AUTO_APPROVE: AutoApprove = { email: false, repo: false };

export async function getAutoApprove(userId: string): Promise<AutoApprove> {
  const v = await getSetting<Partial<AutoApprove> | null>(userId, "autoApprove", null);
  return { email: Boolean(v?.email), repo: Boolean(v?.repo) };
}

export async function setAutoApprove(userId: string, patch: Partial<AutoApprove>): Promise<AutoApprove> {
  const cur = await getAutoApprove(userId);
  const next: AutoApprove = {
    email: patch.email === undefined ? cur.email : Boolean(patch.email),
    repo: patch.repo === undefined ? cur.repo : Boolean(patch.repo),
  };
  await setSetting(userId, "autoApprove", next);
  return next;
}

/* ── names ─────────────────────────────────────────────── */

export interface Profile {
  /** What the AI calls the user. */
  callUser: string;
  /** What the user calls the AI. */
  aiName: string;
}

export const DEFAULT_PROFILE: Profile = { callUser: "", aiName: "" };

function cleanName(v: unknown, max = 40) {
  return String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export async function getProfile(userId: string): Promise<Profile> {
  const v = await getSetting<Partial<Profile> | null>(userId, "profile", null);
  return { callUser: cleanName(v?.callUser), aiName: cleanName(v?.aiName) };
}

export async function setProfile(userId: string, patch: Partial<Profile>): Promise<Profile> {
  const cur = await getProfile(userId);
  const next: Profile = {
    callUser: patch.callUser === undefined ? cur.callUser : cleanName(patch.callUser),
    aiName: patch.aiName === undefined ? cur.aiName : cleanName(patch.aiName),
  };
  await setSetting(userId, "profile", next);
  return next;
}

/* ── appearance ────────────────────────────────────────── */

export type ThemeKey = "white" | "black" | "mono" | "red" | "blue" | "green" | "purple" | "orange";
export type LayoutKey = "open" | "compact";

export const THEME_KEYS: ThemeKey[] = ["white", "black", "mono", "red", "blue", "green", "purple", "orange"];
export const LAYOUT_KEYS: LayoutKey[] = ["open", "compact"];

export interface Appearance {
  theme: ThemeKey;
  layout: LayoutKey;
}

export const DEFAULT_APPEARANCE: Appearance = { theme: "white", layout: "open" };

export async function getAppearance(userId: string): Promise<Appearance> {
  const v = await getSetting<Partial<Appearance> | null>(userId, "appearance", null);
  const theme = THEME_KEYS.includes(v?.theme as ThemeKey) ? (v!.theme as ThemeKey) : DEFAULT_APPEARANCE.theme;
  const layout = LAYOUT_KEYS.includes(v?.layout as LayoutKey) ? (v!.layout as LayoutKey) : DEFAULT_APPEARANCE.layout;
  return { theme, layout };
}

export async function setAppearance(userId: string, patch: Partial<Appearance>): Promise<Appearance> {
  const cur = await getAppearance(userId);
  const next: Appearance = {
    theme: THEME_KEYS.includes(patch.theme as ThemeKey) ? (patch.theme as ThemeKey) : cur.theme,
    layout: LAYOUT_KEYS.includes(patch.layout as LayoutKey) ? (patch.layout as LayoutKey) : cur.layout,
  };
  await setSetting(userId, "appearance", next);
  return next;
}

/* ── Spotify token ─────────────────────────────────────── */

export interface SpotifyToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  userName?: string;
  scope?: string;
}

export async function getSpotifyToken(userId: string): Promise<SpotifyToken | null> {
  return await getSetting<SpotifyToken | null>(userId, "spotify", null);
}

export async function setSpotifyToken(userId: string, token: SpotifyToken | null) {
  await setSetting(userId, "spotify", token);
}
