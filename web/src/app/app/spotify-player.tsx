"use client";

// Music in the app. No Spotify login, no OAuth scopes and no Web Playback SDK.
// Search runs on /api/spotify/search (server app key), playback runs in the official Spotify embed.
// The circular disc is our own player look; the embed card is what actually plays.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import { api } from "./shared";

export type SpotifyKind = "track" | "album" | "playlist";

export interface SpotifyPick {
  id: string;
  type: SpotifyKind;
  name: string;
  artist: string;
  image: string;
  url: string;
  embedUrl: string;
}

const NOW_KEY = "chromed.spotify.now";
const RECENT_KEY = "chromed.spotify.recent";
const KINDS: SpotifyKind[] = ["track", "album", "playlist"];

function embedFor(kind: SpotifyKind, id: string): string {
  return `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`;
}

export function normalizePick(v: any): SpotifyPick | null {
  if (!v || typeof v !== "object") return null;
  const id = String(v.id || "").trim();
  const type = String(v.type || "").toLowerCase() as SpotifyKind;
  const name = String(v.name || "").trim();
  if (!id || !name || !KINDS.includes(type)) return null;
  return {
    id,
    type,
    name,
    artist: String(v.artist || ""),
    image: String(v.image || ""),
    url: String(v.url || `https://open.spotify.com/${type}/${id}`),
    embedUrl: embedFor(type, id),
  };
}

/* ── tiny module store so chat code can publish a pick without hooks ── */

let currentPick: SpotifyPick | null = null;
let storeLoaded = false;
const listeners = new Set<() => void>();

function readStoredNow(): SpotifyPick | null {
  try {
    return normalizePick(JSON.parse(localStorage.getItem(NOW_KEY) || "null"));
  } catch {
    return null;
  }
}

function readRecent(): SpotifyPick[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: SpotifyPick[] = [];
    for (const item of raw) {
      const p = normalizePick(item);
      if (!p) continue;
      const key = `${p.type}:${p.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(p);
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function getSpotifyNow(): SpotifyPick | null {
  if (!storeLoaded && typeof window !== "undefined") {
    currentPick = readStoredNow();
    storeLoaded = true;
  }
  return currentPick;
}

export function getSpotifyRecent(): SpotifyPick[] {
  if (typeof window === "undefined") return [];
  return readRecent();
}

export function setSpotifyNow(pick: SpotifyPick | null) {
  const clean = normalizePick(pick);
  currentPick = clean;
  storeLoaded = true;
  try {
    if (clean) localStorage.setItem(NOW_KEY, JSON.stringify(clean));
    else localStorage.removeItem(NOW_KEY);
    if (clean) {
      const next = [clean, ...readRecent().filter((x) => !(x.type === clean.type && x.id === clean.id))].slice(0, 8);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    }
  } catch {}
  listeners.forEach((fn) => fn());
}

export async function searchSpotify(query: string, type: string = "any"): Promise<SpotifyPick> {
  const q = String(query || "").trim();
  if (!q) throw new Error("say which song, album or playlist to play.");
  const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type || "any")}`, { cache: "no-store" });
  const d: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || `Spotify search failed (${res.status})`);
  const pick = normalizePick(d);
  if (!pick) throw new Error("Spotify did not return a playable result.");
  return pick;
}

/** Search /api/spotify/search, then publish the result as the current pick. */
export async function spotifyPlayQuery(query: string, type: string = "any"): Promise<SpotifyPick> {
  const pick = await searchSpotify(query, type);
  setSpotifyNow(pick);
  return pick;
}

/** Read a spotify tool result (JSON from the agent tool) into a pick. */
export function pickFromToolResult(result: string): SpotifyPick | null {
  try {
    const d = JSON.parse(String(result || ""));
    if (!d || d.ok === false || !d.id) return null;
    return normalizePick({ id: d.id, type: d.type, name: d.name, artist: d.artist, embedUrl: d.embedUrl });
  } catch {
    return null;
  }
}

/** Newest Spotify result in a chat message's tool steps, if any. */
export function findSpotifyPick(steps?: { tool: string; result: string }[]): SpotifyPick | null {
  if (!steps?.length) return null;
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s?.tool === "spotify" && s.result) {
      const p = pickFromToolResult(s.result);
      if (p) return p;
    }
  }
  return null;
}

function useNowPick(): SpotifyPick | null {
  const [pick, setPick] = useState<SpotifyPick | null>(null);
  useEffect(() => {
    const sync = () => setPick(getSpotifyNow());
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);
  return pick;
}

/* ── provider ─────────────────────────────────────────── */

interface SpotifyCtxValue {
  info: any;
  loading: boolean;
  now: SpotifyPick | null;
  recent: SpotifyPick[];
  searching: boolean;
  err: string;
  setErr: (v: string) => void;
  search: (q: string, type?: string) => Promise<SpotifyPick | null>;
  play: (q: string, type?: string) => Promise<SpotifyPick | null>;
  select: (p: SpotifyPick | null) => void;
  clear: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<SpotifyCtxValue | null>(null);

export function useSpotify(): SpotifyCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSpotify must be used inside SpotifyProvider");
  return c;
}

export function SpotifyProvider({ children }: { children: React.ReactNode }) {
  const [info, setInfo] = useState<any>(null);
  const [recent, setRecent] = useState<SpotifyPick[]>([]);
  const [searching, setSearching] = useState(false);
  const [err, setErr] = useState("");
  const now = useNowPick();

  const load = useCallback(async () => {
    try {
      const d = await api("/api/apps/spotify");
      setInfo(d);
    } catch (e: any) {
      setErr(e?.message || "could not load Spotify");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setRecent(getSpotifyRecent());
  }, [now]);

  const search = useCallback(async (q: string, type: string = "any") => {
    setSearching(true);
    setErr("");
    try {
      const pick = await searchSpotify(q, type);
      setRecent(getSpotifyRecent());
      return pick;
    } catch (e: any) {
      setErr(e?.message || "Spotify search failed");
      return null;
    } finally {
      setSearching(false);
    }
  }, []);

  const play = useCallback(
    async (q: string, type: string = "any") => {
      setSearching(true);
      setErr("");
      try {
        const pick = await spotifyPlayQuery(q, type);
        setRecent(getSpotifyRecent());
        return pick;
      } catch (e: any) {
        setErr(e?.message || "Spotify search failed");
        return null;
      } finally {
        setSearching(false);
      }
    },
    []
  );

  const select = useCallback((p: SpotifyPick | null) => {
    setErr("");
    setSpotifyNow(p);
    setRecent(getSpotifyRecent());
  }, []);

  const clear = useCallback(() => setSpotifyNow(null), []);

  const value = useMemo<SpotifyCtxValue>(
    () => ({
      info,
      loading: !info,
      now,
      recent,
      searching,
      err,
      setErr,
      search,
      play,
      select,
      clear,
      refresh: load,
    }),
    [info, now, recent, searching, err, search, play, select, clear, load]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ── circular player pieces ───────────────────────────── */

/** Our own player look: a round record with the cover art as the label. */
export function CircularDisc({ pick, size = 228 }: { pick: SpotifyPick | null; size?: number }) {
  const initial = pick?.name?.trim().charAt(0).toUpperCase() || "";
  return (
    <div className={`sp-disc ${pick ? "has" : ""}`} style={{ width: size, height: size }}>
      <div className="sp-grooves" aria-hidden="true" />
      <div className="sp-disc-art">
        {pick?.image ? (
          <img src={pick.image} alt="" />
        ) : pick ? (
          initial ? <span className="sp-disc-letter">{initial}</span> : <Icon name="music" size={34} />
        ) : (
          <Icon name="music" size={36} />
        )}
      </div>
      <span className="sp-hole" aria-hidden="true" />
    </div>
  );
}

const KIND_LABEL: Record<SpotifyKind, string> = { track: "song", album: "album", playlist: "playlist" };

export function embedHeight(type: SpotifyKind): number {
  return type === "track" ? 152 : 380;
}

/** Official Spotify embed iframe. Users press Play right in the widget. */
export function SpotifyFrame({ pick, className = "sp-frame" }: { pick: SpotifyPick; className?: string }) {
  return (
    <iframe
      key={pick.embedUrl}
      className={className}
      src={pick.embedUrl}
      title={`Spotify player: ${pick.name}`}
      width="100%"
      height={embedHeight(pick.type)}
      frameBorder="0"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

/** Spotify player card shown in chat replies (from the agent tool or /music commands). */
export function SpotifyEmbedCard({ pick }: { pick: SpotifyPick }) {
  return (
    <div className="sp-card">
      <div className="sp-card-head">
        <span className="sp-card-badge">
          <Icon name="music" size={13} />
        </span>
        <div className="sp-card-meta">
          <b>{pick.name}</b>
          <small>{[KIND_LABEL[pick.type], pick.artist].filter(Boolean).join(" · ")}</small>
        </div>
        <a className="sp-card-link" href={pick.url} target="_blank" rel="noreferrer" title="Open in Spotify">
          <Icon name="external" size={13} /> open
        </a>
      </div>
      <SpotifyFrame pick={pick} className="sp-card-frame" />
      <div className="sp-card-foot">press play on the Spotify player above · no login needed</div>
    </div>
  );
}

/** Compact player chip in the app header. Opens the Music tab. */
export function MusicDock({ onOpen }: { onOpen: () => void }) {
  const s = useSpotify();
  if (!s.now) return null;
  const text = `${s.now.name}${s.now.artist ? ` — ${s.now.artist}` : ""}`;
  return (
    <button type="button" className="music-dock sp-dock" onClick={onOpen} title="Open Music">
      <span className="sp-dock-disc">
        {s.now.image ? <img src={s.now.image} alt="" /> : <Icon name="music" size={12} />}
      </span>
      <span className="sp-dock-text">{text}</span>
      <Icon name="play" size={11} />
    </button>
  );
}

/** Music tab: round custom player, official Spotify embed, search and chat hints. */
export function MusicPanel() {
  const s = useSpotify();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<SpotifyKind>("track");
  const [copied, setCopied] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim() || s.searching) return;
    void s.play(q, kind).then((pick) => {
      if (pick) setQ("");
    });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(""), 1600);
    } catch {}
  };

  if (s.loading) {
    return (
      <div className="page">
        <div className="page-inner music-panel">
          <h2>Music</h2>
          <p className="page-lead">loading the player…</p>
        </div>
      </div>
    );
  }

  const configured = Boolean(s.info?.configured);
  const now = s.now;

  return (
    <div className="page">
      <div className="page-inner music-panel">
        <h2>Music</h2>
        <p className="page-lead">
          Songs, albums and playlists from Spotify, right in this tab. No Spotify login, no Premium and no Spotify app. Search below or type{" "}
          <code>/music play daft punk</code> in chat. Press play on the Spotify card to listen.
        </p>

        {!configured && (
          <div className="dc-card sp-setup">
            <h3>
              <Icon name="music" size={18} /> Spotify is not set up on this server yet
            </h3>
            <p className="dc-desc">
              In the Spotify Developer Dashboard, make an app, then add <code>SPOTIFY_CLIENT_ID</code> and <code>SPOTIFY_CLIENT_SECRET</code> on
              Vercel. No redirect URL and no Spotify login are needed.
            </p>
          </div>
        )}

        {configured && (
          <>
            <form className="sp-search" onSubmit={submit} aria-label="Search Spotify">
              <div className="sp-kinds" role="group" aria-label="Result type">
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={kind === k ? "on" : ""}
                    onClick={() => setKind(k)}
                    aria-pressed={kind === k}
                  >
                    {KIND_LABEL[k]}
                  </button>
                ))}
              </div>
              <div className="sp-input-row">
                <Icon name="search" size={16} />
                <input
                  className="sp-input"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={
                    kind === "track"
                      ? "song or artist, like daft punk"
                      : kind === "album"
                        ? "album name, like discovery"
                        : "playlist name, like lofi beats"
                  }
                  aria-label="Search Spotify"
                  autoComplete="off"
                />
                <button className="sp-go" type="submit" disabled={s.searching || !q.trim()} aria-label="Find and load">
                  {s.searching ? <span className="sp-go-dot" /> : <Icon name="arrowRight" size={16} />}
                </button>
              </div>
              {s.err && (
                <p className="err sp-err">
                  <Icon name="alert" size={13} /> {s.err}
                </p>
              )}
            </form>

            <section className="sp-stage" aria-label="Player">
              <div className="sp-left">
                <button
                  type="button"
                  className="sp-disc-btn"
                  onClick={() => {
                    if (now) document.getElementById("sp-embed-anchor")?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  title={now ? "Go to the Spotify player" : "Search for music"}
                  aria-label={now ? "Go to the Spotify player" : "Search for music"}
                >
                  <CircularDisc pick={now} />
                  <span className="sp-disc-play" aria-hidden="true">
                    <Icon name="play" size={15} />
                  </span>
                </button>
                <div className="sp-meta">
                  {now ? (
                    <>
                      <span className="sp-kicker">{KIND_LABEL[now.type]} · spotify player</span>
                      <h3>{now.name}</h3>
                      {now.artist && <div className="sp-artist">{now.artist}</div>}
                      <div className="sp-meta-actions">
                        <a className="btn sm" href={now.url} target="_blank" rel="noreferrer">
                          <Icon name="external" size={13} /> open in Spotify
                        </a>
                        <button type="button" className="btn sm" onClick={() => s.select(null)} title="Clear the player">
                          <Icon name="x" size={13} /> clear
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="sp-kicker">nothing loaded yet</span>
                      <h3>pick a song.</h3>
                      <div className="sp-artist">Search above, or ask a bot in chat to play something.</div>
                    </>
                  )}
                </div>
              </div>

              <div className="sp-right" id="sp-embed-anchor">
                {now ? (
                  <div className="sp-embed-wrap">
                    <div className="sp-embed-head">
                      <span className="sp-live-dot" aria-hidden="true" />
                      <span>official spotify player</span>
                      <em>press play below to listen</em>
                    </div>
                    <SpotifyFrame pick={now} />
                  </div>
                ) : (
                  <div className="sp-empty">
                    <div className="sp-empty-ring" aria-hidden="true">
                      <Icon name="music" size={26} />
                    </div>
                    <b>the player will show up here.</b>
                    <p>Search a song, album or playlist. Spotify&apos;s own player opens on this side and you press play on it.</p>
                  </div>
                )}
              </div>
            </section>

            {s.recent.length > 0 && (
              <section className="sp-recent" aria-label="Recently opened">
                <h4>recent</h4>
                <div className="sp-recent-row">
                  {s.recent.map((p) => (
                    <button
                      key={`${p.type}:${p.id}`}
                      type="button"
                      className={`sp-recent-item ${now?.type === p.type && now?.id === p.id ? "on" : ""}`}
                      onClick={() => s.select(p)}
                      title={`${p.name}${p.artist ? ` — ${p.artist}` : ""}`}
                    >
                      <span className="sp-recent-disc">
                        {p.image ? <img src={p.image} alt="" /> : <Icon name="music" size={15} />}
                      </span>
                      <span className="sp-recent-meta">
                        <b>{p.name}</b>
                        <small>{p.artist || KIND_LABEL[p.type]}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <div className="music-cols">
              <section className="music-box" aria-label="Chat commands">
                <h3>
                  <Icon name="command" size={17} /> chat commands
                </h3>
                <div className="music-cmds">
                  {[
                    ["/music play <song>", "finds the top song and opens the player card in chat"],
                    ["/music album <album>", "finds an album and opens the player card"],
                    ["/music playlist <playlist>", "finds a playlist and opens the player card"],
                    ["/music now", "opens the player card for the last pick"],
                    ["/music help", "shows these commands"],
                  ].map(([cmd, hint]) => (
                    <div key={cmd} className="sp-cmd-row">
                      <button type="button" className="link-btn sp-cmd" onClick={() => void copy(cmd)} title="Copy command">
                        <code>{cmd}</code>
                      </button>
                      <span>{copied === cmd ? "copied" : hint}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="music-box" aria-label="How it works">
                <h3>
                  <Icon name="chat" size={17} /> from chat
                </h3>
                <p className="music-empty">
                  Ask a bot &quot;play daft punk&quot; and it uses the spotify tool. The site searches Spotify and drops the official player card
                  into the reply. You press play on the card. No login, no scopes, no browser player.
                </p>
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
