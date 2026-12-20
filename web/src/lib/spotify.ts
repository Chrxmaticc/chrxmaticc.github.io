// Spotify app connection: OAuth login and player control for each account.
// Env vars on Vercel: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET (and APP_URL for the redirect URL).
// Playback control needs Spotify Premium.

import crypto from "node:crypto";
import { getSpotifyToken, setSpotifyToken, type SpotifyToken } from "./settings";

const SCOPES = "user-read-playback-state user-modify-playback-state user-read-currently-playing";

export function spotifyConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

export function spotifyRedirectUri(origin: string): string {
  const base = (process.env.APP_URL || origin || "").replace(/\/+$/, "");
  return `${base}/api/apps/spotify/callback`;
}

function stateSecret() {
  return `${process.env.SESSION_SECRET || "insecure-dev-secret-change-me"}|spotify-state`;
}

function stateSig(v: string) {
  return crypto.createHmac("sha256", stateSecret()).update(v).digest("base64url");
}

/** Signed state so the callback knows which account started the login. */
export function makeSpotifyState(userId: string): string {
  const exp = Date.now() + 10 * 60 * 1000;
  const body = Buffer.from(JSON.stringify({ u: userId, exp })).toString("base64url");
  return `${body}.${stateSig(body)}`;
}

export function readSpotifyState(state: unknown): string | null {
  const parts = String(state || "").split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = stateSig(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!data?.u || typeof data.u !== "string") return null;
    if (Number(data.exp) < Date.now()) return null;
    return data.u;
  } catch {
    return null;
  }
}

export function spotifyAuthUrl(state: string, redirectUri: string): string {
  const p = new URLSearchParams({
    client_id: process.env.SPOTIFY_CLIENT_ID || "",
    response_type: "code",
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
    show_dialog: "true",
  });
  return `https://accounts.spotify.com/authorize?${p.toString()}`;
}

function basicAuth() {
  return Buffer.from(`${process.env.SPOTIFY_CLIENT_ID || ""}:${process.env.SPOTIFY_CLIENT_SECRET || ""}`).toString("base64");
}

export async function exchangeSpotifyCode(code: string, redirectUri: string) {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basicAuth()}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
    cache: "no-store",
  });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(d.error_description || d.error || "spotify token exchange failed");
  return d as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
}

/** Load the account's Spotify token, refreshing it when it is about to expire. */
export async function getFreshSpotifyToken(userId: string): Promise<SpotifyToken | null> {
  const t = await getSpotifyToken(userId);
  if (!t?.accessToken) return null;
  if (!t.expiresAt || t.expiresAt > Date.now() + 30_000) return t;
  if (!t.refreshToken) return t;
  try {
    const r = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { Authorization: `Basic ${basicAuth()}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refreshToken }),
      cache: "no-store",
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) return null;
    const next: SpotifyToken = {
      ...t,
      accessToken: d.access_token,
      refreshToken: d.refresh_token || t.refreshToken,
      expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000,
    };
    await setSpotifyToken(userId, next);
    return next;
  } catch {
    return null;
  }
}

export async function disconnectSpotify(userId: string) {
  await setSpotifyToken(userId, null);
}

type SpotifyResult = { ok: boolean; status: number; data?: any; error?: string };

async function sp(userId: string, path: string, init: RequestInit = {}): Promise<SpotifyResult> {
  const t = await getFreshSpotifyToken(userId);
  if (!t) return { ok: false, status: 401, error: "Spotify is not connected. Open Apps in the sidebar and connect Spotify." };
  let r: Response;
  try {
    r = await fetch(`https://api.spotify.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${t.accessToken}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers || {}),
      },
      cache: "no-store",
    });
  } catch (e: any) {
    return { ok: false, status: 0, error: `Could not reach Spotify: ${e?.message || "network error"}` };
  }
  if (r.status === 204) return { ok: true, status: 204, data: null };
  const text = await r.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!r.ok) {
    let msg: string = data?.error?.message || data?.error_description || data?.error || `Spotify returned ${r.status}`;
    if (typeof msg !== "string") msg = JSON.stringify(msg);
    if (r.status === 403 && /premium/i.test(msg)) msg = "Spotify Premium is needed to control playback.";
    if (r.status === 404 && /device/i.test(msg)) msg = "No active Spotify device. Open Spotify on your phone or computer, play something once, then try again.";
    if (r.status === 401) msg = "Spotify login expired. Disconnect and connect Spotify again in Apps.";
    return { ok: false, status: r.status, error: msg };
  }
  return { ok: true, status: r.status, data };
}

export async function spotifyStatus(userId: string) {
  const t = await getFreshSpotifyToken(userId);
  const connected = Boolean(t);
  if (!connected) return { connected: false, userName: "", playback: null as any, error: "" };
  const r = await sp(userId, "/me/player");
  if (!r.ok) {
    return { connected: true, userName: t?.userName || "", playback: null as any, error: r.status === 204 ? "" : r.error || "" };
  }
  const d: any = r.data;
  const item = d?.item || null;
  const playback = item
    ? {
        isPlaying: Boolean(d.is_playing),
        track: item.name || "",
        artists: Array.isArray(item.artists) ? item.artists.map((a: any) => a.name).filter(Boolean).join(", ") : "",
        album: item.album?.name || item.show?.name || "",
        image: item.album?.images?.[0]?.url || item.images?.[0]?.url || "",
        url: item.external_urls?.spotify || "",
        progressMs: Number(d.progress_ms) || 0,
        durationMs: Number(item.duration_ms) || 0,
        device: d.device?.name || "",
      }
    : null;
  return { connected: true, userName: t?.userName || "", playback, error: "" };
}

export type SpotifyAction = "status" | "play" | "pause" | "next" | "previous" | "play_query" | "search";

/** Run a player action for the account. Always resolves to a small JSON-friendly result. */
export async function spotifyControl(userId: string, action: SpotifyAction, query?: string) {
  const t = await getFreshSpotifyToken(userId);
  if (!t) {
    return { error: "Spotify is not connected. Open Apps in the sidebar and connect Spotify, then try again." };
  }
  if (action === "status") return await spotifyStatus(userId);
  if (action === "play") {
    const r = await sp(userId, "/me/player/play", { method: "PUT" });
    return r.ok ? { ok: true, message: "Playing." } : { error: r.error };
  }
  if (action === "pause") {
    const r = await sp(userId, "/me/player/pause", { method: "PUT" });
    return r.ok ? { ok: true, message: "Paused the music." } : { error: r.error };
  }
  if (action === "next") {
    const r = await sp(userId, "/me/player/next", { method: "POST" });
    return r.ok ? { ok: true, message: "Skipped to the next track." } : { error: r.error };
  }
  if (action === "previous") {
    const r = await sp(userId, "/me/player/previous", { method: "POST" });
    return r.ok ? { ok: true, message: "Went back to the previous track." } : { error: r.error };
  }
  const q = String(query || "").trim();
  if (!q) return { error: "say which song or artist to play" };
  const s = await sp(userId, `/search?type=track&limit=3&q=${encodeURIComponent(q)}`);
  if (!s.ok) return { error: s.error };
  const tracks: any[] = s.data?.tracks?.items || [];
  if (!tracks.length) return { error: `no songs found for "${q}"` };
  if (action === "search") {
    return {
      results: tracks.map((x) => ({
        track: x.name,
        artists: (x.artists || []).map((a: any) => a.name).join(", "),
        album: x.album?.name || "",
        uri: x.uri,
      })),
    };
  }
  const pick = tracks[0];
  const p = await sp(userId, "/me/player/play", { method: "PUT", body: JSON.stringify({ uris: [pick.uri] }) });
  if (!p.ok) return { error: p.error };
  const who = (pick.artists || []).map((a: any) => a.name).join(", ");
  return { ok: true, message: `Now playing: ${pick.name}${who ? ` — ${who}` : ""}` };
}
