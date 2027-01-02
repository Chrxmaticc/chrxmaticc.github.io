"use client";

// Spotify in the app: one provider owns the Web Playback SDK player and playback state.
// The header dock and the Music tab read the same state, so music keeps playing while you chat.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import { api } from "./shared";

declare global {
  interface Window {
    Spotify?: any;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

interface Playback {
  isPlaying: boolean;
  track: string;
  artists: string;
  album: string;
  image: string;
  url: string;
  progressMs: number;
  durationMs: number;
  device: string;
  deviceId: string;
  deviceType: string;
  volume: number | null;
  shuffle: boolean;
  repeat: string;
}

interface TrackResult {
  track: string;
  artists: string;
  album: string;
  image: string;
  durationMs: number;
  uri: string;
  url: string;
}

interface DeviceRow {
  id: string;
  name: string;
  type: string;
  active: boolean;
  volume: number | null;
  restricted?: boolean;
}

type SdkState = "idle" | "loading" | "ready" | "error";

interface SpotifyCtxValue {
  info: any;
  pb: Playback | null;
  position: number;
  loading: boolean;
  busy: string;
  err: string;
  msg: string;
  results: TrackResult[];
  searching: boolean;
  searched: boolean;
  devices: DeviceRow[];
  sdk: SdkState;
  sdkErr: string;
  webDeviceId: string;
  refresh: () => Promise<void>;
  control: (action: string, extra?: Record<string, unknown>) => Promise<any>;
  togglePlay: () => Promise<any>;
  seekTo: (ms: number) => Promise<any>;
  search: (q: string) => Promise<void>;
  playTrack: (uri: string) => Promise<void>;
  loadDevices: () => Promise<void>;
  disconnect: () => Promise<void>;
}

const Ctx = createContext<SpotifyCtxValue | null>(null);

export function useSpotify(): SpotifyCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSpotify must be used inside SpotifyProvider");
  return c;
}

const PLAYBACK_ACTIONS = ["play", "pause", "next", "previous", "play_uri", "seek", "volume", "shuffle", "repeat", "queue", "play_query"];

function fmtTime(ms: number): string {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function SpotifyProvider({ children }: { children: React.ReactNode }) {
  const [info, setInfo] = useState<any>(null);
  const [pb, setPb] = useState<Playback | null>(null);
  const [position, setPosition] = useState(0);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [results, setResults] = useState<TrackResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [sdk, setSdk] = useState<SdkState>("idle");
  const [sdkErr, setSdkErr] = useState("");
  const [webDeviceId, setWebDeviceId] = useState("");

  const playerRef = useRef<any>(null);
  const webDeviceRef = useRef("");
  const sdkStartedRef = useRef(false);

  const applyPb = useCallback((next: Playback | null) => {
    setPb(next);
    if (next && typeof next.progressMs === "number") setPosition(next.progressMs);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api("/api/apps/spotify");
      setInfo(d);
      if (d.playback) {
        applyPb(d.playback as Playback);
      } else if (webDeviceRef.current) {
        setPb((prev) => (prev ? { ...prev, isPlaying: false } : prev));
      } else {
        applyPb(null);
        setPosition(0);
      }
      if (d.connected && d.streamingScope) setErr("");
    } catch (e: any) {
      setErr(e.message || "could not load Spotify");
    }
  }, [applyPb]);

  useEffect(() => {
    void load();
    const iv = setInterval(() => {
      if (document.visibilityState !== "hidden") void load();
    }, 5000);
    const onRefresh = () => void load();
    window.addEventListener("chromed-spotify-refresh", onRefresh);
    return () => {
      clearInterval(iv);
      window.removeEventListener("chromed-spotify-refresh", onRefresh);
    };
  }, [load]);

  // Tick the progress bar while a track plays. Polls correct any drift.
  useEffect(() => {
    if (!pb?.isPlaying) return;
    const iv = setInterval(() => {
      setPosition((p) => {
        const dur = pb.durationMs || 0;
        const next = p + 1000;
        return dur ? Math.min(dur, next) : next;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [pb?.isPlaying, pb?.durationMs]);

  // Start the browser Spotify player once Spotify is connected with the streaming scope.
  useEffect(() => {
    if (!info?.connected || !info?.streamingScope) return;
    if (sdkStartedRef.current) return;
    sdkStartedRef.current = true;
    setSdk("loading");
    setSdkErr("");

    const start = () => {
      if (playerRef.current || !window.Spotify) return;
      let devId = "";
      const player = new window.Spotify.Player({
        name: "chromed web",
        getOAuthToken: (cb: (token: string) => void) => {
          fetch("/api/apps/spotify/token", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (d?.accessToken) cb(d.accessToken);
              else {
                setSdk("error");
                setSdkErr("Spotify login expired for the browser player. Reconnect Spotify below.");
              }
            })
            .catch(() => {
              setSdk("error");
              setSdkErr("Could not get a Spotify token for the browser player.");
            });
        },
        volume: 0.8,
      });
      playerRef.current = player;

      player.addListener("ready", ({ device_id }: { device_id: string }) => {
        devId = device_id;
        webDeviceRef.current = device_id;
        setWebDeviceId(device_id);
        setSdk("ready");
        setSdkErr("");
        try {
          localStorage.setItem("chromed.spotify.device", device_id);
        } catch {}
      });
      player.addListener("not_ready", () => {
        webDeviceRef.current = "";
        setWebDeviceId("");
        setSdk("loading");
      });
      player.addListener("player_state_changed", (state: any) => {
        if (!state) return;
        const tr = state.track_window?.current_track;
        if (!tr) {
          setPb((prev) => (prev ? { ...prev, isPlaying: false } : prev));
          return;
        }
        const images: any[] = tr.album?.images || [];
        setPb((prev) => ({
          isPlaying: !state.paused,
          track: tr.name || "",
          artists: (tr.artists || []).map((a: any) => a.name).filter(Boolean).join(", "),
          album: tr.album?.name || "",
          image: images[1]?.url || images[0]?.url || "",
          url: prev?.url || "",
          progressMs: Number(state.position) || 0,
          durationMs: Number(state.duration) || 0,
          device: "this browser",
          deviceId: devId || webDeviceRef.current,
          deviceType: "Computer",
          volume: prev?.volume ?? null,
          shuffle: Boolean(state.shuffle),
          repeat: state.repeat_mode === 2 ? "track" : state.repeat_mode === 1 ? "context" : "off",
        }));
        setPosition(Number(state.position) || 0);
      });
      const onError = (kind: string) => ({ message }: { message?: string }) => {
        if (kind === "account_error") {
          setSdk("error");
          setSdkErr("Spotify Premium is needed to play music in this browser. Controls still work on your other Spotify devices.");
        } else if (kind === "authentication_error") {
          setSdk("error");
          setSdkErr("Spotify login expired for the browser player. Reconnect Spotify below.");
        } else if (kind === "initialization_error") {
          setSdk("error");
          setSdkErr(message || "The browser player could not start. A content blocker may be blocking Spotify.");
        }
      };
      player.addListener("initialization_error", onError("initialization_error"));
      player.addListener("authentication_error", onError("authentication_error"));
      player.addListener("account_error", onError("account_error"));
      player.addListener("playback_error", ({ message }: { message?: string }) => {
        setSdkErr(message ? `Playback error: ${message}` : "Playback error.");
      });
      player.connect();
    };

    if (window.Spotify) {
      start();
      return;
    }
    window.onSpotifyWebPlaybackSDKReady = start;
    let script = document.getElementById("spotify-web-playback-sdk") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "spotify-web-playback-sdk";
      script.src = "https://sdk.scdn.co/spotify-player.js";
      script.async = true;
      script.onerror = () => {
        setSdk("error");
        setSdkErr("Could not load the Spotify player script. A content blocker may be blocking sdk.scdn.co.");
      };
      document.body.appendChild(script);
    }
  }, [info?.connected, info?.streamingScope]);

  // Stop the browser player when the app unmounts.
  useEffect(() => {
    return () => {
      try {
        playerRef.current?.disconnect();
      } catch {}
      playerRef.current = null;
      webDeviceRef.current = "";
      try {
        localStorage.removeItem("chromed.spotify.device");
      } catch {}
    };
  }, []);

  const control = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      setBusy(action);
      setErr("");
      setMsg("");
      const body: Record<string, unknown> = { ...extra, action };
      if (!("deviceId" in extra) && webDeviceRef.current && PLAYBACK_ACTIONS.includes(action)) {
        body.deviceId = webDeviceRef.current;
      }
      try {
        const d = await api("/api/apps/spotify", { method: "POST", body: JSON.stringify(body) });
        if (d?.error) setErr(String(d.error));
        else if (d?.message) setMsg(String(d.message));
        await load();
        return d;
      } catch (e: any) {
        setErr(e.message || "Spotify action failed");
        return { error: e.message || "Spotify action failed" };
      } finally {
        setBusy("");
      }
    },
    [load]
  );

  const togglePlay = useCallback(async () => {
    if (busy) return;
    if (pb?.isPlaying) return control("pause");
    if (!pb) {
      setErr("Search for a song below and pick one to start playing in this browser.");
      return;
    }
    if (webDeviceRef.current && pb.deviceId !== webDeviceRef.current) {
      const moved = await control("transfer", { deviceId: webDeviceRef.current, play: true });
      if (moved?.ok) return moved;
      return moved;
    }
    return control("play");
  }, [busy, pb, control]);

  const seekTo = useCallback(
    async (ms: number) => {
      const value = Math.max(0, Math.round(ms));
      setPosition(value);
      setPb((prev) => (prev ? { ...prev, progressMs: value } : prev));
      return control("seek", { value });
    },
    [control]
  );

  const search = useCallback(async (q: string) => {
    const query = String(q || "").trim();
    if (!query) return;
    setSearching(true);
    setErr("");
    setSearched(true);
    try {
      const d = await api("/api/apps/spotify", { method: "POST", body: JSON.stringify({ action: "search", query }) });
      if (d?.error) {
        setErr(String(d.error));
        setResults([]);
      } else {
        setResults(Array.isArray(d?.results) ? d.results : []);
      }
    } catch (e: any) {
      setErr(e.message || "search failed");
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  const playTrack = useCallback(
    async (uri: string) => {
      if (!uri) return;
      await control("play_uri", { uri });
    },
    [control]
  );

  const loadDevices = useCallback(async () => {
    try {
      const d = await api("/api/apps/spotify", { method: "POST", body: JSON.stringify({ action: "devices" }) });
      if (d?.error) {
        setDevices([]);
        return;
      }
      setDevices(Array.isArray(d?.devices) ? d.devices : []);
    } catch {
      setDevices([]);
    }
  }, []);

  const disconnect = useCallback(async () => {
    try {
      await api("/api/apps/spotify", { method: "DELETE" });
    } catch (e: any) {
      setErr(e.message || "could not disconnect Spotify");
      return;
    }
    try {
      playerRef.current?.disconnect();
    } catch {}
    playerRef.current = null;
    sdkStartedRef.current = false;
    webDeviceRef.current = "";
    setWebDeviceId("");
    setSdk("idle");
    setSdkErr("");
    try {
      localStorage.removeItem("chromed.spotify.device");
    } catch {}
    setErr("");
    setMsg("");
    setResults([]);
    setDevices([]);
    applyPb(null);
    setPosition(0);
    await load();
  }, [applyPb, load]);

  const value = useMemo<SpotifyCtxValue>(
    () => ({
      info,
      pb,
      position,
      loading: !info,
      busy,
      err,
      msg,
      results,
      searching,
      searched,
      devices,
      sdk,
      sdkErr,
      webDeviceId,
      refresh: load,
      control,
      togglePlay,
      seekTo,
      search,
      playTrack,
      loadDevices,
      disconnect,
    }),
    [info, pb, position, busy, err, msg, results, searching, searched, devices, sdk, sdkErr, webDeviceId, load, control, togglePlay, seekTo, search, playTrack, loadDevices, disconnect]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Compact player chip in the app header. Opens the Music tab. */
export function MusicDock({ onOpen }: { onOpen: () => void }) {
  const s = useSpotify();
  if (!s.info?.connected) return null;
  const text = s.pb ? `${s.pb.track}${s.pb.artists ? ` — ${s.pb.artists}` : ""}` : "music";
  return (
    <button type="button" className="music-dock" onClick={onOpen} title="Open Music">
      {s.pb?.image ? (
        <img src={s.pb.image} alt="" />
      ) : (
        <span className="music-dock-ico">
          <Icon name="music" size={13} />
        </span>
      )}
      <span>{text}</span>
      {s.pb && (
        <Icon name={s.pb.isPlaying ? "pause" : "play"} size={12} />
      )}
    </button>
  );
}

function sdkLabel(s: SdkState): string {
  if (s === "ready") return "in-browser player ready";
  if (s === "loading") return "starting browser player…";
  if (s === "error") return "browser player off";
  return "browser player idle";
}

/** Music tab: full player, in-browser playback, search, devices and command hints. */
export function MusicPanel() {
  const s = useSpotify();
  const [q, setQ] = useState("");
  const [vol, setVol] = useState(80);
  const [seekPos, setSeekPos] = useState<number | null>(null);
  const [copied, setCopied] = useState("");

  const pb = s.pb;
  const playingHere = Boolean(pb && s.webDeviceId && pb.deviceId === s.webDeviceId);
  const dur = pb?.durationMs || 0;
  const shownPos = Math.min(dur || Number.MAX_SAFE_INTEGER, Math.max(0, seekPos ?? s.position));
  const pct = dur ? Math.min(100, Math.round((shownPos / dur) * 1000) / 10) : 0;

  useEffect(() => {
    if (pb?.volume != null) setVol(pb.volume);
  }, [pb?.volume]);

  useEffect(() => {
    if (s.info?.connected) void s.loadDevices();
  }, [s.info?.connected, s.loadDevices]);

  useEffect(() => {
    if (!pb) setSeekPos(null);
  }, [pb]);

  const commitSeek = () => {
    if (seekPos == null || !pb || !dur) return;
    const ms = seekPos;
    setSeekPos(null);
    void s.seekTo(ms);
  };

  const cycleRepeat = () => {
    const cur = pb?.repeat || "off";
    const next = cur === "off" ? "context" : cur === "context" ? "track" : "off";
    void s.control("repeat", { value: next });
  };

  const copy = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      setTimeout(() => setCopied(""), 1600);
    } catch {}
  };

  if (s.loading) {
    return (
      <div className="page">
        <div className="page-inner music-panel">
          <h2>Music</h2>
          <p className="page-lead">loading Spotify…</p>
        </div>
      </div>
    );
  }

  const configured = Boolean(s.info?.configured);
  const connected = Boolean(s.info?.connected);

  return (
    <div className="page">
      <div className="page-inner music-panel">
        <h2>Music</h2>
        <p className="page-lead">
          Lock in. Play Spotify right in this tab, then keep chatting while it runs. In chat, <code>/music play daft punk</code>,{" "}
          <code>/music pause</code> or <code>/music next</code> work without the AI.
        </p>

        {!configured && (
          <div className="dc-card">
            <h3>
              <Icon name="music" size={18} /> Spotify is not set up on this server yet
            </h3>
            <p className="dc-desc">
              In the Spotify Developer Dashboard, make an app and add this redirect URL: <code>{s.info?.redirectUri || "https://chrom.ing.wales/api/apps/spotify/callback"}</code>. On Vercel add{" "}
              <code>SPOTIFY_CLIENT_ID</code> and <code>SPOTIFY_CLIENT_SECRET</code>, and set <code>APP_URL</code> to{" "}
              <code>https://chrom.ing.wales</code>. Then come back here.
            </p>
          </div>
        )}

        {configured && !connected && (
          <div className="music-connect">
            <div className="music-connect-art">
              <Icon name="music" size={30} />
            </div>
            <div>
              <b>Connect Spotify to lock in.</b>
              <p>
                Play music in this tab, search songs, move playback between devices, and run <code>/music</code> commands. In-browser playback needs Spotify Premium; controlling another Spotify device works on Free too.
              </p>
            </div>
            <a className="btn pri" href="/api/apps/spotify/start">
              <Icon name="music" size={15} /> connect Spotify
            </a>
          </div>
        )}

        {configured && connected && (
          <>
            {!s.info?.streamingScope && (
              <div className="music-warn">
                <Icon name="alert" size={15} />
                <span>This Spotify login does not include in-browser playback yet. Reconnect Spotify once to turn it on.</span>
                <a href="/api/apps/spotify/start">reconnect Spotify</a>
              </div>
            )}
            {s.sdkErr && (
              <div className="music-warn">
                <Icon name="alert" size={15} />
                <span>{s.sdkErr}</span>
                {s.sdk === "error" && s.info?.streamingScope && (
                  <a href="/api/apps/spotify/start">reconnect Spotify</a>
                )}
              </div>
            )}

            <section className="music-now" aria-label="Now playing">
              {pb?.image ? (
                <div className="music-now-top">
                  <img className="music-art" src={pb.image} alt="" />
                  <div className="music-now-meta">
                    <span className="music-kicker">
                      <i className={pb.isPlaying ? "" : "paused"} /> {pb.isPlaying ? "now playing" : "paused"}
                    </span>
                    <h3>{pb.url ? <a href={pb.url} target="_blank" rel="noreferrer">{pb.track}</a> : pb.track}</h3>
                    <div className="music-artists">{pb.artists}</div>
                    {pb.album && <div className="music-album">{pb.album}</div>}
                    <div className="music-badges">
                      <span className={`music-badge ${playingHere ? "on" : ""}`}>
                        <Icon name={playingHere ? "music" : "cpu"} size={12} />
                        {playingHere ? "playing in this tab" : pb.device ? pb.device : "no device"}
                      </span>
                      <span className={`music-badge ${s.sdk === "ready" ? "on" : ""}`}>{sdkLabel(s.sdk)}</span>
                      {pb.shuffle && <span className="music-badge on">shuffle</span>}
                      {pb.repeat !== "off" && <span className="music-badge on">repeat {pb.repeat}</span>}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="music-now-top">
                  <div className="music-art ph">
                    <Icon name="music" size={40} />
                  </div>
                  <div className="music-now-meta">
                    <span className="music-kicker">
                      <i className="paused" /> nothing playing right now
                    </span>
                    <h3>ready when you are.</h3>
                    <div className="music-artists">
                      {s.sdk === "ready"
                        ? "Search for a song below and pick one. It plays right in this tab."
                        : "Start a song on any Spotify device, or connect the browser player and search below."}
                    </div>
                    <div className="music-badges">
                      <span className={`music-badge ${s.sdk === "ready" ? "on" : ""}`}>{sdkLabel(s.sdk)}</span>
                      <span className="music-badge">connected as {s.info?.userName || "Spotify user"}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="music-progress">
                <input
                  type="range"
                  className="music-range"
                  min={0}
                  max={dur || 1}
                  step={1000}
                  value={dur ? shownPos : 0}
                  disabled={!pb || !dur}
                  onChange={(e) => setSeekPos(Number(e.target.value))}
                  onPointerUp={commitSeek}
                  onKeyUp={(e) => {
                    if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) commitSeek();
                  }}
                  style={{ "--pct": `${pct}%` } as React.CSSProperties}
                  aria-label="Seek"
                />
                <div className="music-times">
                  <span>{fmtTime(shownPos)}</span>
                  <span>{dur ? fmtTime(dur) : "0:00"}</span>
                </div>
              </div>

              <div className="music-controls">
                <button
                  type="button"
                  className={`music-btn ${pb?.shuffle ? "on" : ""}`}
                  onClick={() => void s.control("shuffle", { value: !pb?.shuffle })}
                  disabled={Boolean(s.busy) || !pb}
                  title="Shuffle"
                  aria-label="Shuffle"
                  aria-pressed={Boolean(pb?.shuffle)}
                >
                  <Icon name="shuffle" size={16} />
                </button>
                <button type="button" className="music-btn" onClick={() => void s.control("previous")} disabled={Boolean(s.busy)} title="Previous track" aria-label="Previous track">
                  <Icon name="back" size={17} />
                </button>
                <button
                  type="button"
                  className="music-btn big"
                  onClick={() => void s.togglePlay()}
                  disabled={Boolean(s.busy)}
                  title={pb?.isPlaying ? "Pause" : "Play"}
                  aria-label={pb?.isPlaying ? "Pause" : "Play"}
                >
                  <Icon name={pb?.isPlaying ? "pause" : "play"} size={22} />
                </button>
                <button type="button" className="music-btn" onClick={() => void s.control("next")} disabled={Boolean(s.busy)} title="Next track" aria-label="Next track">
                  <Icon name="skip" size={17} />
                </button>
                <button
                  type="button"
                  className={`music-btn ${pb?.repeat && pb.repeat !== "off" ? "on" : ""}`}
                  onClick={cycleRepeat}
                  disabled={Boolean(s.busy) || !pb}
                  title={`Repeat: ${pb?.repeat || "off"}`}
                  aria-label={`Repeat: ${pb?.repeat || "off"}`}
                >
                  <Icon name="repeat" size={16} />
                </button>
                <div className="music-vol">
                  <Icon name="volume" size={15} />
                  <input
                    type="range"
                    className="music-range"
                    min={0}
                    max={100}
                    step={1}
                    value={vol}
                    disabled={Boolean(s.busy) || !connected}
                    onChange={(e) => setVol(Number(e.target.value))}
                    onPointerUp={() => void s.control("volume", { value: vol })}
                    onKeyUp={(e) => {
                      if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) void s.control("volume", { value: vol });
                    }}
                    style={{ "--pct": `${Math.min(100, Math.max(0, vol))}%` } as React.CSSProperties}
                    aria-label="Volume"
                  />
                </div>
              </div>

              <div className="music-actions">
                {s.sdk === "ready" && pb && !playingHere && (
                  <button type="button" className="btn pri sm" onClick={() => void s.control("transfer", { deviceId: s.webDeviceId, play: Boolean(pb) })} disabled={Boolean(s.busy)}>
                    <Icon name="music" size={14} /> play in this tab
                  </button>
                )}
                <button type="button" className="btn sm" onClick={() => void s.refresh()} disabled={Boolean(s.busy)}>
                  <Icon name="refresh" size={14} /> refresh
                </button>
                <button type="button" className="btn sm" onClick={() => { void s.loadDevices(); }} disabled={Boolean(s.busy)}>
                  <Icon name="cpu" size={14} /> devices
                </button>
                <button type="button" className="btn sm" onClick={() => void s.disconnect()} disabled={Boolean(s.busy)}>
                  <Icon name="x" size={14} /> disconnect
                </button>
              </div>

              {(s.err || s.msg) && (
                <p className={s.err ? "err" : ""} style={{ marginTop: 12, fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>
                  <Icon name={s.err ? "alert" : "check"} size={13} /> {s.err || s.msg}
                </p>
              )}
            </section>

            <div className="music-cols">
              <section className="music-box" aria-label="Search Spotify">
                <h3>
                  <Icon name="search" size={17} /> find a song
                </h3>
                <form
                  className="music-search-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void s.search(q);
                  }}
                >
                  <input
                    className="inp"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="song, artist or album…"
                    aria-label="Search Spotify"
                  />
                  <button className="btn" type="submit" disabled={s.searching || !q.trim()}>
                    <Icon name="search" size={14} /> {s.searching ? "searching…" : "search"}
                  </button>
                </form>
                {s.results.length > 0 && (
                  <div className="music-results">
                    {s.results.map((r) => (
                      <button
                        key={r.uri || `${r.track}-${r.artists}`}
                        type="button"
                        className="music-result"
                        onClick={() => void s.playTrack(r.uri)}
                        disabled={Boolean(s.busy)}
                        title={s.sdk === "ready" ? "Play in this tab" : "Play on the active Spotify device"}
                      >
                        {r.image ? <img src={r.image} alt="" /> : <span className="ph"><Icon name="music" size={16} /></span>}
                        <div>
                          <b>{r.track}</b>
                          <small>
                            {[r.artists, r.album].filter(Boolean).join(" · ")}
                          </small>
                        </div>
                        <em>{r.durationMs ? fmtTime(r.durationMs) : ""}</em>
                      </button>
                    ))}
                  </div>
                )}
                {s.searched && !s.searching && s.results.length === 0 && (
                  <p className="music-empty">No songs on that search. Try another artist or song name.</p>
                )}
                {!s.searched && (
                  <p className="music-empty">
                    {s.sdk === "ready"
                      ? "Pick a result and it starts playing right here, in this tab."
                      : "Results play on your active Spotify device. Reconnect Spotify if the browser player is off."}
                  </p>
                )}
              </section>

              <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
                <section className="music-box" aria-label="Spotify devices">
                  <h3>
                    <Icon name="cpu" size={17} /> devices
                  </h3>
                  {s.devices.length === 0 ? (
                    <p className="music-empty">No open Spotify devices. The browser player shows up here once it is ready.</p>
                  ) : (
                    <div className="music-devices">
                      {s.devices.map((d) => {
                        const isWeb = Boolean(s.webDeviceId && d.id === s.webDeviceId);
                        const active = Boolean(pb && d.id && pb.deviceId === d.id) || (isWeb && playingHere);
                        return (
                          <button
                            key={d.id || d.name}
                            type="button"
                            className={`music-device ${active ? "active" : ""}`}
                            onClick={() => void s.control("transfer", { deviceId: d.id, play: Boolean(pb && pb.isPlaying) })}
                            disabled={Boolean(s.busy) || !d.id}
                            title="Move playback to this device"
                          >
                            <Icon name={isWeb ? "music" : "cpu"} size={15} />
                            <span className="grow">
                              <b>{isWeb ? "this browser" : d.name}</b>
                              <small>
                                {isWeb ? "chromed web" : d.type ? d.type.toLowerCase() : "spotify"}
                                {d.volume != null ? ` · ${d.volume}%` : ""}
                              </small>
                            </span>
                            {active && <em>active</em>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="music-box" aria-label="Chat commands">
                  <h3>
                    <Icon name="command" size={17} /> chat commands
                  </h3>
                  <div className="music-cmds">
                    {[
                      ["/music play <song>", "plays a song, here when the browser player is ready"],
                      ["/music pause", "pauses playback"],
                      ["/music next", "skips to the next track"],
                      ["/music prev", "goes back a track"],
                      ["/music queue <song>", "adds a song to the queue"],
                      ["/music search <song>", "lists matching songs"],
                      ["/music volume 60", "sets volume (0-100)"],
                      ["/music shuffle on", "turns shuffle on or off"],
                      ["/music repeat track", "off, context or track"],
                      ["/music here", "moves playback to this browser"],
                      ["/music now", "shows what is playing"],
                    ].map(([cmd, hint]) => (
                      <div key={cmd} style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="link-btn"
                          style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "var(--text)", textAlign: "left" }}
                          onClick={() => void copy(cmd, cmd)}
                          title="Copy command"
                        >
                          <code>{cmd}</code>
                        </button>
                        <span>{copied === cmd ? "copied" : hint}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
