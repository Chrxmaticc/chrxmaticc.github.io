// Spotify search with the Client Credentials flow. No user login, no OAuth scopes and no Web Playback SDK.
// Playback happens in the official Spotify embed player on the page.
// Env vars on Vercel: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET.

export type SpotifyKind = "track" | "album" | "playlist";
export type SpotifySearchType = SpotifyKind | "any";

export interface SpotifyPick {
  id: string;
  type: SpotifyKind;
  name: string;
  artist: string;
  image: string;
  url: string;
  embedUrl: string;
}

export class SpotifyError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "SpotifyError";
    this.status = status;
  }
}

export function spotifyConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

export function spotifyEmbedUrl(type: SpotifyKind, id: string): string {
  return `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`;
}

export function normalizeSpotifyType(value: unknown): SpotifySearchType {
  const s = String(value || "").trim().toLowerCase();
  if (s === "track" || s === "song" || s === "tracks" || s === "songs") return "track";
  if (s === "album" || s === "albums") return "album";
  if (s === "playlist" || s === "playlists") return "playlist";
  return "any";
}

type TokenCache = { token: string; expiresAt: number };
const tokenBox: { current?: TokenCache } = ((globalThis as any).__chromedSpotifyToken ??= {});

/** App-only access token from Spotify's Client Credentials flow. Cached until shortly before it expires. */
async function spotifyToken(force = false): Promise<string> {
  const now = Date.now();
  if (!force && tokenBox.current && tokenBox.current.expiresAt > now + 60_000) return tokenBox.current.token;
  const id = process.env.SPOTIFY_CLIENT_ID || "";
  const secret = process.env.SPOTIFY_CLIENT_SECRET || "";
  if (!id || !secret) {
    throw new SpotifyError("Spotify is not set up on this server yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET on Vercel.", 503);
  }
  let r: Response;
  try {
    r = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
    });
  } catch {
    throw new SpotifyError("Could not reach Spotify. Try again in a moment.", 502);
  }
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || !d?.access_token) {
    throw new SpotifyError(
      d?.error_description || d?.error || `Spotify login failed (${r.status}). Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.`,
      502
    );
  }
  tokenBox.current = { token: String(d.access_token), expiresAt: now + (Number(d.expires_in) || 3600) * 1000 };
  return tokenBox.current.token;
}

function imageOf(x: any): string {
  const images: any[] = x?.images || x?.album?.images || [];
  return images[1]?.url || images[0]?.url || "";
}

function artistOf(x: any, kind: SpotifyKind): string {
  if (kind === "track") return (x?.artists || []).map((a: any) => a.name).filter(Boolean).join(", ");
  if (kind === "album") return (x?.artists || []).map((a: any) => a.name).filter(Boolean).join(", ");
  return String(x?.owner?.display_name || "");
}

function pickRow(x: any, kind: SpotifyKind): SpotifyPick | null {
  if (!x?.id) return null;
  const name = String(x.name || "");
  if (!name) return null;
  return {
    id: String(x.id),
    type: kind,
    name,
    artist: artistOf(x, kind),
    image: imageOf(x),
    url: String(x.external_urls?.spotify || `https://open.spotify.com/${kind}/${x.id}`),
    embedUrl: spotifyEmbedUrl(kind, String(x.id)),
  };
}

function topPick(data: any, type: SpotifySearchType): SpotifyPick | null {
  const order: SpotifyKind[] = type === "any" ? ["track", "album", "playlist"] : [type];
  for (const kind of order) {
    const items: any[] = kind === "track" ? data?.tracks?.items : kind === "album" ? data?.albums?.items : data?.playlists?.items;
    const row = pickRow((items || []).find(Boolean), kind);
    if (row) return row;
  }
  return null;
}

/**
 * Search Spotify's /v1/search endpoint for tracks, albums or playlists with the app token
 * and return the top result. type can be track, album, playlist or any.
 */
export async function spotifySearch(query: string, typeRaw?: unknown): Promise<SpotifyPick> {
  const q = String(query || "").trim();
  if (!q) throw new SpotifyError("say which song, album or playlist to play.", 400);
  if (q.length > 200) throw new SpotifyError("that search text is too long (200 characters max).", 400);
  const type = normalizeSpotifyType(typeRaw);
  const types = type === "any" ? "track,album,playlist" : type;

  const request = async (force: boolean) => {
    const token = await spotifyToken(force);
    return await fetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=${types}&limit=5`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  };

  let r: Response;
  try {
    r = await request(false);
    if (r.status === 401) r = await request(true);
  } catch (e: any) {
    if (e instanceof SpotifyError) throw e;
    throw new SpotifyError("Could not reach Spotify. Try again in a moment.", 502);
  }
  const data: any = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 429) throw new SpotifyError("Spotify is busy right now. Try again in a moment.", 429);
    const msg = data?.error?.message || data?.error_description || `Spotify returned ${r.status}`;
    throw new SpotifyError(typeof msg === "string" ? msg : "Spotify search failed.", 502);
  }
  const pick = topPick(data, type);
  if (!pick) throw new SpotifyError(`Nothing found on Spotify for "${q}".`, 404);
  return pick;
}
