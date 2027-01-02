"use client";

// Extra settings (names, appearance, invite keys) and the Apps panel.
// Kept in a small file so the main panels stay easy to read.

import React, { useEffect, useState } from "react";
import { Icon, type IconName } from "../icons";
import { DEFAULT_PLUGINS, PLUGIN_LIST, type PluginKey, type PluginState } from "@/lib/plugin-meta";
import {
  api,
  copyToClipboard,
  DEFAULT_APPEARANCE,
  LAYOUT_OPTIONS,
  THEME_OPTIONS,
  type Appearance,
  type Profile,
} from "./shared";
import { StatusStrip, Switch } from "./admin-panels";
import { applyLook as applyThemeLook } from "../theme";

/* ── settings: names, appearance, invite keys + existing auto-approve ── */

export function SettingsPanel2({ status, refreshStatus }: { status: any; refreshStatus: () => Promise<any> }) {
  const [auto, setAuto] = useState<{ email: boolean; repo: boolean }>({
    email: Boolean(status?.autoApprove?.email),
    repo: Boolean(status?.autoApprove?.repo),
  });
  const [saving, setSaving] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [names, setNames] = useState<Profile>({
    callUser: status?.profile?.callUser || "",
    aiName: status?.profile?.aiName || "",
  });
  const [appearance, setAppearance] = useState<Appearance>({ ...DEFAULT_APPEARANCE, ...(status?.appearance || {}) });
  const [savingNames, setSavingNames] = useState(false);
  const [savingLook, setSavingLook] = useState(false);
  const [keys, setKeys] = useState<any[]>([]);
  const [keyMax, setKeyMax] = useState(5);
  const [keyMade, setKeyMade] = useState(0);
  const [keyLocked, setKeyLocked] = useState(false);
  const [keyMode, setKeyMode] = useState<"random" | "custom">("random");
  const [customKey, setCustomKey] = useState("");
  const [keyLabel, setKeyLabel] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newKey, setNewKey] = useState("");

  useEffect(() => {
    let alive = true;
    api("/api/settings")
      .then((d) => {
        if (!alive) return;
        if (d.autoApprove) setAuto({ email: Boolean(d.autoApprove.email), repo: Boolean(d.autoApprove.repo) });
        if (d.profile) setNames({ callUser: d.profile.callUser || "", aiName: d.profile.aiName || "" });
        if (d.appearance) setAppearance({ ...DEFAULT_APPEARANCE, ...d.appearance });
      })
      .catch(() => {});
    api("/api/keys")
      .then((d) => {
        if (!alive) return;
        setKeys(d.keys || []);
        setKeyMax(Number(d.max) || 5);
        setKeyMade(Number(d.made ?? (d.keys || []).length));
        setKeyLocked(Boolean(d.locked));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function toggle(key: "email" | "repo", value: boolean) {
    const prev = auto;
    const next = { ...auto, [key]: value };
    setAuto(next);
    setSaving(key);
    setMsg(null);
    try {
      const d = await api("/api/settings", { method: "PATCH", body: JSON.stringify({ autoApprove: { [key]: value } }) });
      const a = d.autoApprove || next;
      setAuto({ email: Boolean(a.email), repo: Boolean(a.repo) });
      setMsg({ ok: true, text: key === "email" ? `email auto-approve is now ${value ? "on" : "off"}` : `repo auto-approve is now ${value ? "on" : "off"}` });
      await refreshStatus();
    } catch (e: any) {
      setAuto(prev);
      setMsg({ ok: false, text: e.message || "could not save" });
    } finally {
      setSaving("");
    }
  }

  async function saveNames(e: React.FormEvent) {
    e.preventDefault();
    setSavingNames(true);
    setMsg(null);
    try {
      const d = await api("/api/settings", { method: "PATCH", body: JSON.stringify({ profile: names }) });
      if (d.profile) setNames({ callUser: d.profile.callUser || "", aiName: d.profile.aiName || "" });
      setMsg({ ok: true, text: "names saved" });
      await refreshStatus();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || "could not save" });
    } finally {
      setSavingNames(false);
    }
  }

  async function applyLook(patch: Partial<Appearance>) {
    const prev = appearance;
    setAppearance({ ...appearance, ...patch });
    setSavingLook(true);
    setMsg(null);
    try {
      const d = await api("/api/settings", { method: "PATCH", body: JSON.stringify({ appearance: patch }) });
      if (d.appearance) setAppearance({ ...DEFAULT_APPEARANCE, ...d.appearance });
      if (patch.theme) applyThemeLook({ theme: patch.theme }, { persist: true, sync: false });
      await refreshStatus();
    } catch (e: any) {
      setAppearance(prev);
      setMsg({ ok: false, text: e.message || "could not save" });
    } finally {
      setSavingLook(false);
    }
  }

  async function makeKey(e: React.FormEvent) {
    e.preventDefault();
    if (keyBusy) return;
    setKeyBusy(true);
    setKeyMsg(null);
    setNewKey("");
    try {
      const d = await api("/api/keys", {
        method: "POST",
        body: JSON.stringify({ mode: keyMode, custom: keyMode === "custom" ? customKey : "", label: keyLabel }),
      });
      setKeys((k) => [d.key, ...k]);
      const madeNow = Number(d.made ?? keyMade + 1);
      const lockedNow = Boolean(d.locked);
      setKeyMade(madeNow);
      setKeyLocked(lockedNow);
      setNewKey(lockedNow ? "" : d.key.key);
      setCustomKey("");
      setKeyLabel("");
      setKeyMsg(
        lockedNow
          ? { ok: false, text: `that was your ${keyMax}th key. all your keys are locked now and cannot be used or deleted.` }
          : { ok: true, text: "key made. copy it and send it to your friend." }
      );
    } catch (e: any) {
      setKeyMsg({ ok: false, text: e.message || "could not make the key" });
    } finally {
      setKeyBusy(false);
    }
  }

  async function deleteKey(key: string) {
    if (!confirm(`delete ${key}? this still counts toward your ${keyMax} keys for life.`)) return;
    try {
      await api("/api/keys", { method: "DELETE", body: JSON.stringify({ key }) });
      setKeys((k) => k.filter((x) => x.key !== key));
      if (newKey === key) setNewKey("");
    } catch (e: any) {
      setKeyMsg({ ok: false, text: e.message || "could not delete the key" });
    }
  }

  const autoCount = (auto.email ? 1 : 0) + (auto.repo ? 1 : 0);

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Settings</h2>
        <p className="lead">Choose your names, how chromed looks, and what your bots can do alone. Invite keys for friends live here too.</p>

        <div className="card settings-card">
          <h3><Icon name="shield" size={17} /> auto-approve actions</h3>
          <div className="desc">When a switch is on, that action runs at once with no approval step. When it is off, the action waits in Approvals. {autoCount === 2 ? "Right now every gated action is fully automatic." : autoCount === 1 ? "One action is automatic, the other asks first." : "Right now every gated action asks you first."}</div>

          <div className="setting-row">
            <span className="setting-ico"><Icon name="mail" size={18} /></span>
            <div className="setting-main">
              <b>email sends</b>
              <p>When on, a bot&apos;s <span className="mono">send_email</span> tool sends through Resend right away. When off, the draft waits for your OK. {status?.features?.emailSend ? "" : "Resend is not set up yet, so email cannot send either way."}</p>
            </div>
            <div className="setting-side">
              <span className={`state-tag ${auto.email ? "on" : ""}`}>{auto.email ? "auto" : "ask first"}</span>
              <Switch checked={auto.email} onChange={(v) => toggle("email", v)} disabled={saving === "email"} label="Auto-approve email sends" />
            </div>
          </div>

          <div className="setting-row">
            <span className="setting-ico"><Icon name="gitBranch" size={18} /></span>
            <div className="setting-main">
              <b>repo changes</b>
              <p>When on, bots commit files and open issues on your connected GitHub repo at once. When off, every commit and issue lands in Approvals first.</p>
            </div>
            <div className="setting-side">
              <span className={`state-tag ${auto.repo ? "on" : ""}`}>{auto.repo ? "auto" : "ask first"}</span>
              <Switch checked={auto.repo} onChange={(v) => toggle("repo", v)} disabled={saving === "repo"} label="Auto-approve repo changes" />
            </div>
          </div>

          {msg && <div className={`setting-msg ${msg.ok ? "" : "err"}`}><Icon name={msg.ok ? "check" : "alert"} size={14} /> {msg.text}</div>}
        </div>

        <form className="card" onSubmit={saveNames}>
          <h3><Icon name="users" size={17} /> names</h3>
          <div className="desc">Choose what the AI calls you, and what you call the AI. Bots use these names in every chat.</div>
          <div className="grid2">
            <div className="field">
              <label>what the AI calls you</label>
              <input className="inp" value={names.callUser} onChange={(e) => setNames((n) => ({ ...n, callUser: e.target.value }))} placeholder="e.g. boss" maxLength={40} />
            </div>
            <div className="field">
              <label>what you call the AI</label>
              <input className="inp" value={names.aiName} onChange={(e) => setNames((n) => ({ ...n, aiName: e.target.value }))} placeholder="e.g. Chromed" maxLength={40} />
            </div>
          </div>
          <div className="rowflex end">
            <button className="btn pri sm" disabled={savingNames}>{savingNames ? "saving…" : "save names"}</button>
          </div>
        </form>

        <div className="card">
          <h3><Icon name="sparkles" size={17} /> appearance</h3>
          <div className="desc">Pick a calm theme. Skylight has clouds, a serif font toggle and start cards; use the theme button in the corner to switch fast, toggle the font or hide the Skylight cards. Refresh the page after switching if the look does not update right away.</div>
          <div className="setting-main" style={{ marginBottom: 6 }}><b>theme</b></div>
          <div className="theme-grid">
            {THEME_OPTIONS.map((t) => (
              <button
                type="button"
                key={t.value}
                className={`theme-sw ${appearance.theme === t.value ? "on" : ""}`}
                onClick={() => applyLook({ theme: t.value })}
                disabled={savingLook}
                aria-pressed={appearance.theme === t.value}
                title={t.blurb}
              >
                <span className="theme-dot" style={{ background: t.swatch }} />
                {t.label}
                <small>{t.blurb}</small>
              </button>
            ))}
          </div>
          <div className="setting-main" style={{ margin: "14px 0 6px" }}><b>layout</b></div>
          <div className="layout-grid">
            {LAYOUT_OPTIONS.map((l) => (
              <button
                type="button"
                key={l.value}
                className={`layout-opt ${appearance.layout === l.value ? "on" : ""}`}
                onClick={() => applyLook({ layout: l.value })}
                disabled={savingLook}
                aria-pressed={appearance.layout === l.value}
              >
                <b>{l.label}</b>
                <small>{l.blurb}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h3><Icon name="key" size={17} /> invite keys <span className="tag">{keyMade}/{keyMax}</span></h3>
          <div className="desc">Chromed beta is invite only. You get {keyMax} invite keys for life: deleted keys still count. Give them out slowly — when you make your {keyMax}th key, all your keys lock and stop working. Every key starts with <span className="mono">CHRM-</span> and works for one account.</div>
          {keyLocked && (
            <div className="setting-msg err" style={{ marginBottom: 10 }}>
              <Icon name="alert" size={14} /> all your keys are locked. you reached the {keyMax}-key limit — locked keys cannot be used, deleted or unlocked.
            </div>
          )}
          <form onSubmit={makeKey}>
            <div className="rowflex" style={{ marginBottom: 10 }}>
              <button type="button" className={`chk ${keyMode === "random" ? "on" : ""}`} onClick={() => setKeyMode("random")} disabled={keyLocked}><Icon name="refresh" size={13} /> random key</button>
              <button type="button" className={`chk ${keyMode === "custom" ? "on" : ""}`} onClick={() => setKeyMode("custom")} disabled={keyLocked}><Icon name="edit" size={13} /> custom key</button>
            </div>
            {keyMode === "custom" && (
              <div className="field">
                <label>custom key (CHRM- is added if you leave it out)</label>
                <input className="inp mono" value={customKey} onChange={(e) => setCustomKey(e.target.value.toUpperCase())} placeholder="CHRM-HEY-ACTIVATE-THIS" maxLength={64} disabled={keyLocked} />
              </div>
            )}
            <div className="grid2">
              <div className="field">
                <label>note (optional)</label>
                <input className="inp" value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} placeholder="who is it for?" maxLength={60} />
              </div>
              <div className="field" style={{ justifyContent: "flex-end" }}>
                <button className="btn pri" disabled={keyBusy || keyLocked || keyMade >= keyMax || (keyMode === "custom" && !customKey.trim())}>
                  <Icon name="key" size={15} /> {keyBusy ? "making…" : keyLocked ? "keys locked" : "make key"}
                </button>
              </div>
            </div>
          </form>
          {newKey && (
            <div className="item" style={{ marginBottom: 10 }}>
              <span className="appr-ico"><Icon name="key" size={16} /></span>
              <div className="grow"><b className="key-code">{newKey}</b><small>new key. copy it and send it to your friend.</small></div>
              <button type="button" className="btn sm" onClick={() => copyToClipboard(newKey)}><Icon name="copy" size={13} /> copy</button>
            </div>
          )}
          {keyMsg && <div className={`setting-msg ${keyMsg.ok ? "" : "err"}`} style={{ marginBottom: 8 }}><Icon name={keyMsg.ok ? "check" : "alert"} size={14} /> {keyMsg.text}</div>}
          {keys.length === 0 ? (
            <div className="empty">you have not made any invite keys yet.</div>
          ) : (
            <div className="list">
              {keys.map((k) => (
                <div className="item" key={k.key}>
                  <span className="appr-ico"><Icon name="key" size={16} /></span>
                  <div className="grow">
                    <b className="key-code">{k.key}</b>
                    <small>
                      {k.uses > 0 ? (k.usedByEmail ? `used by ${k.usedByEmail}` : "used") : k.locked ? "locked" : "unused"}{k.label ? ` · ${k.label}` : ""}
                    </small>
                  </div>
                  {!k.locked && (
                    <button type="button" className="btn sm" onClick={() => copyToClipboard(k.key)} title="Copy key" aria-label={`copy ${k.key}`}><Icon name="copy" size={13} /></button>
                  )}
                  {!(k.uses > 0) && !k.locked && (
                    <button type="button" className="btn sm danger icon-only" onClick={() => deleteKey(k.key)} title="Delete key" aria-label={`delete ${k.key}`}><Icon name="trash" size={13} /></button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h3><Icon name="command" size={17} /> keyboard and chatbox</h3>
          <div className="keys-grid">
            <div><span><kbd>enter</kbd></span><small>send the prompt</small></div>
            <div><span><kbd>shift</kbd> + <kbd>enter</kbd></span><small>new line</small></div>
            <div><span><kbd>ctrl</kbd> + <kbd>k</kbd></span><small>focus the chatbox</small></div>
            <div><span><kbd>/</kbd></span><small>slash commands (when not typing)</small></div>
            <div><span><kbd>@</kbd></span><small>mention a bot and switch to it</small></div>
            <div><span><kbd>tab</kbd></span><small>take the first palette pick</small></div>
            <div><span><kbd>esc</kbd></span><small>close a menu, or stop generating</small></div>
            <div><span>drop files</span><small>attach up to 4 text or code files</small></div>
          </div>
        </div>

        <StatusStrip status={status} />
      </div>
    </div>
  );
}

/* ── plugins panel ────────────────────────────────────── */

export function PluginsPanel({ status, refreshStatus }: { status: any; refreshStatus: () => Promise<any> }) {
  const [plugins, setPlugins] = useState<PluginState>({ ...DEFAULT_PLUGINS, ...(status?.plugins || {}) });
  const [busy, setBusy] = useState<PluginKey | "">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    api("/api/settings")
      .then((d) => {
        if (alive && d.plugins) setPlugins({ ...DEFAULT_PLUGINS, ...d.plugins });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function toggle(key: PluginKey, value: boolean) {
    const conf = PLUGIN_LIST.find((p) => p.key === key);
    const prev = plugins;
    setPlugins({ ...plugins, [key]: value });
    setBusy(key);
    setMsg(null);
    try {
      const d = await api("/api/settings", { method: "PATCH", body: JSON.stringify({ plugins: { [key]: value } }) });
      if (d.plugins) setPlugins({ ...DEFAULT_PLUGINS, ...d.plugins });
      setMsg({ ok: true, text: `${conf?.name || key} is now ${value ? "on" : "off"}. It applies to the next message.` });
      await refreshStatus();
    } catch (e: any) {
      setPlugins(prev);
      setMsg({ ok: false, text: e.message || "could not save plugins" });
    } finally {
      setBusy("");
    }
  }

  const onCount = PLUGIN_LIST.filter((p) => plugins[p.key]).length;

  return (
    <div className="page plugins-page">
      <div className="page-inner">
        <h2>Plugins</h2>
        <p className="lead">Addons for your bots. Toggle one on or off; changes apply to the next message. Everything here works inside chat and in team mode.</p>

        <div className="card settings-card plugins-card">
          <h3><Icon name="sparkles" size={17} /> addons <span className="tag">{onCount}/{PLUGIN_LIST.length} on</span></h3>
          <div className="desc">Plugins add tools and UI to the bots on your account. They are off or on for every bot at once, and each one is enforced on the server.</div>
          {!status?.features?.browser && (
            <div className="setting-msg err" style={{ marginBottom: 10 }}>
              <Icon name="alert" size={14} /> Browser control needs a key on Vercel: add BROWSER_USE_API_KEY (or BROWSERBASE_API_KEY or HYPERBROWSER_API_KEY), then redeploy.
            </div>
          )}
          {PLUGIN_LIST.map((p) => {
            const on = Boolean(plugins[p.key]);
            return (
              <div className="setting-row" key={p.key}>
                <span className="setting-ico"><Icon name={p.icon as IconName} size={18} /></span>
                <div className="setting-main">
                  <b>{p.name} <span className="tag">{p.tag}</span></b>
                  <p>{p.detail}</p>
                </div>
                <div className="setting-side">
                  <span className={`state-tag ${on ? "on" : ""}`}>{on ? "on" : "off"}</span>
                  <Switch checked={on} onChange={(v) => toggle(p.key, v)} disabled={busy === p.key} label={`${p.name} plugin`} />
                </div>
              </div>
            );
          })}
          {msg && <div className={`setting-msg ${msg.ok ? "" : "err"}`}><Icon name={msg.ok ? "check" : "alert"} size={14} /> {msg.text}</div>}
        </div>

        <div className="card">
          <h3><Icon name="command" size={17} /> how the chat plugins show up</h3>
          <div className="desc" style={{ marginBottom: 0 }}>
            <b>Questions:</b> when a bot calls <span className="mono">ask_user</span>, the chat box at the bottom turns into answer buttons and a box for your own answer. Pick one or type your own and the bot keeps going. Press <b>skip</b> to ignore the question and use the normal chat box.
            <br /><br />
            <b>Temp sub-bots:</b> a bot can call <span className="mono">spawn_sub_bots</span> to start up to 4 short-lived helpers for separate parts of a job. They appear under its message while they work, then get deleted when they answer.
            <br /><br />
            <b>Follow-up chips:</b> after a reply, tap one of the suggested next prompts under the message to send it right away.
            <br /><br />
            <b>Browser control:</b> bots call <span className="mono">browser_task</span> to drive their own cloud browser: open any site, click, type, scroll, fill forms and report back. It does not use your personal logins. You can also type <span className="mono">/browser</span> in chat. This needs a browser provider key on Vercel.
            <br /><br />
            <b>Auto memory:</b> bots save lasting facts with the remember tool; see them in Memory. <b>Safe mode:</b> blocks side effects, shell tools and browser control for advice-only chats.
          </div>
        </div>

        <StatusStrip status={status} />
      </div>
    </div>
  );
}

/* ── apps ─────────────────────────────────────────────── */

export function AppsPanel({ status }: { status: any }) {
  const [info, setInfo] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [dc, setDc] = useState<any>(null);
  const [dcBusy, setDcBusy] = useState("");
  const [dcErr, setDcErr] = useState("");
  const [dcMsg, setDcMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [linkCode, setLinkCode] = useState<{ code: string; command: string; minutes: number } | null>(null);

  const load = React.useCallback(async () => {
    try {
      const d = await api("/api/apps/spotify");
      setInfo(d);
      setErr("");
    } catch (e: any) {
      setErr(e.message || "could not load apps");
    }
  }, []);

  const loadDiscord = React.useCallback(async () => {
    try {
      const d = await api("/api/discord");
      setDc(d);
      setDcErr("");
    } catch (e: any) {
      setDcErr(e.message || "could not load discord");
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    loadDiscord();
    const t = setInterval(loadDiscord, 30000);
    return () => clearInterval(t);
  }, [loadDiscord]);

  async function dcAct(action: string) {
    if (dcBusy) return;
    setDcBusy(action);
    setDcErr("");
    setDcMsg(null);
    try {
      if (action === "unlink") {
        await api("/api/discord", { method: "POST", body: JSON.stringify({ action: "unlink" }) });
        setLinkCode(null);
        setDcMsg({ ok: true, text: "Discord disconnected." });
        await loadDiscord();
        return;
      }
      const d = await api("/api/discord", { method: "POST", body: JSON.stringify({ action }) });
      if (action === "code") {
        setLinkCode({ code: d.code, command: d.command, minutes: Number(d.minutes) || 15 });
        setDcMsg({ ok: true, text: "code made. run the command in Discord within 15 minutes." });
      } else if (action === "hi") {
        setDcMsg(d.ok ? { ok: true, text: "sent. check your Discord DMs." } : { ok: false, text: d.message || "could not send the DM" });
      }
      await loadDiscord();
    } catch (e: any) {
      setDcErr(e.message || "discord action failed");
    } finally {
      setDcBusy("");
    }
  }

  async function act(action: string) {
    if (busy) return;
    setBusy(action);
    setErr("");
    setMsg("");
    try {
      if (action === "disconnect") {
        await api("/api/apps/spotify", { method: "DELETE" });
        setMsg("Spotify disconnected.");
        await load();
        return;
      }
      const d = await api("/api/apps/spotify", {
        method: "POST",
        body: JSON.stringify({ action, query: action === "play_query" ? q : undefined }),
      });
      if (d.error) setErr(d.error);
      else if (d.message) setMsg(d.message);
      if (action === "play_query" && !d.error) setQ("");
      await load();
    } catch (e: any) {
      setErr(e.message || "spotify action failed");
    } finally {
      setBusy("");
    }
  }

  const configured = Boolean(info?.configured);
  const connected = Boolean(info?.connected);
  const pb = info?.playback;
  const dcConfigured = Boolean(dc?.configured);
  const dcLinked = dc?.linked || null;
  const codeBox = linkCode ? (
    <div className="item" style={{ marginTop: 12 }}>
      <span className="appr-ico"><Icon name="key" size={16} /></span>
      <div className="grow">
        <b className="key-code">{linkCode.command}</b>
        <small>in Discord, run this slash command in any server or in a DM with the Chromed bot. it works for {linkCode.minutes} minutes.</small>
      </div>
      <button type="button" className="btn sm" onClick={() => copyToClipboard(linkCode.command)}><Icon name="copy" size={13} /> copy</button>
    </div>
  ) : null;

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Apps</h2>
        <p className="lead">Connect apps so chromed can control them for you. Discord is here now: link your Discord account, then say &quot;hey, check out https://discord.gg/...&quot; or &quot;dm me and say hi&quot; in chat. Spotify is here too: ask a bot to play, pause or skip a song, or use the buttons below.</p>

        <div className="card">
          <h3><Icon name="chat" size={17} /> Discord {dcLinked && <span className="state-tag on">linked</span>}</h3>
          {!dc && !dcErr && <div className="desc">loading…</div>}
          {dc && !dcConfigured && (
            <div className="desc" style={{ marginBottom: 0 }}>
              The Discord bot bridge is not set up on this server yet. On Vercel add <span className="mono">DISCORD_BOT_URL</span> (the bot&apos;s public base URL, where <span className="mono">/stats</span> answers) and <span className="mono">DISCORD_BRIDGE_SECRET</span> (any long random string). On the bot host add the same <span className="mono">DISCORD_BRIDGE_SECRET</span> and <span className="mono">CHROMED_WEB_URL</span> (this site&apos;s URL), then restart the bot.
            </div>
          )}
          {dc && dcConfigured && (
            <>
              <div className="desc">Link your Discord account so Chromed can look at servers with you and act for you. Bots can check out a server the bot is already in. Admin commands only run when your linked account has the Administrator role in that server.</div>
              <div className="desc" style={{ marginBottom: 10 }}>
                bot: {dc.bot?.online ? <>online as <b>{dc.bot.username || dc.bot.name || "bot"}</b>{dc.bot.servers != null ? ` · in ${dc.bot.servers} server(s)` : ""}</> : <span className="err">{dc.bot?.error || "offline"}</span>}
              </div>
              {!dcLinked && (
                <>
                  <div className="rowflex">
                    <button type="button" className="btn pri" onClick={() => dcAct("code")} disabled={Boolean(dcBusy)}>
                      <Icon name="chat" size={15} /> {dcBusy === "code" ? "making code…" : linkCode ? "make a new code" : "connect Discord"}
                    </button>
                    <span className="dc-hint">then open the Discord tab to run commands and the agent.</span>
                  </div>
                  {codeBox}
                </>
              )}
              {dcLinked && (
                <>
                  <div className="item" style={{ marginBottom: 10 }}>
                    {dcLinked.avatar ? <img src={dcLinked.avatar} alt="" className="av" /> : <span className="appr-ico"><Icon name="chat" size={16} /></span>}
                    <div className="grow">
                      <b>@{dcLinked.username}</b>
                      <small>
                        linked to your Chromed account{dcLinked.globalName ? ` · ${dcLinked.globalName}` : ""}. ask in chat: &quot;hey, check out https://discord.gg/...&quot; or &quot;dm me and say hi&quot;.
                      </small>
                    </div>
                  </div>
                  <div className="rowflex">
                    <button type="button" className="btn sm" onClick={() => dcAct("hi")} disabled={Boolean(dcBusy)}><Icon name="chat" size={14} /> {dcBusy === "hi" ? "sending…" : "say hi in DM"}</button>
                    <button type="button" className="btn sm" onClick={() => dcAct("code")} disabled={Boolean(dcBusy)}><Icon name="refresh" size={14} /> relink</button>
                    <button type="button" className="btn sm" onClick={() => dcAct("unlink")} disabled={Boolean(dcBusy)}><Icon name="x" size={14} /> disconnect</button>
                  </div>
                  {codeBox}
                </>
              )}
            </>
          )}
          {dcErr && <p className="err" style={{ marginTop: 10 }}><Icon name="alert" size={13} /> {dcErr}</p>}
          {dcMsg && <p className={dcMsg.ok ? "" : "err"} style={{ marginTop: 10, fontSize: 12.5 }}><Icon name={dcMsg.ok ? "check" : "alert"} size={13} /> {dcMsg.text}</p>}
        </div>

        <div className="card">
          <h3><Icon name="music" size={17} /> Spotify {connected && <span className="state-tag on">connected</span>}</h3>
          {!info && !err && <div className="desc">loading…</div>}
          {info && !configured && (
            <div className="desc" style={{ marginBottom: 0 }}>
              Spotify is not set up on this server yet. In the Spotify Developer Dashboard make an app, add this redirect URL: <span className="mono">{info.redirectUri || "https://your-site.vercel.app/api/apps/spotify/callback"}</span>, then add <span className="mono">SPOTIFY_CLIENT_ID</span> and <span className="mono">SPOTIFY_CLIENT_SECRET</span> on Vercel, and set <span className="mono">APP_URL</span> to your site URL.
            </div>
          )}
          {info && configured && !connected && (
            <>
              <div className="desc">Connect your Spotify account to play music in the Music tab and control it with /music in chat. In-browser playback needs Spotify Premium; control of other Spotify devices works on Free too.</div>
              <a className="btn pri" href="/api/apps/spotify/start"><Icon name="music" size={15} /> connect Spotify</a>
            </>
          )}
          {info && configured && connected && (
            <>
              <div className="player">
                {pb?.image ? (
                  <img src={pb.image} alt="" className="player-art" />
                ) : (
                  <div className="player-art ph"><Icon name="play" size={22} /></div>
                )}
                <div className="grow">
                  <b>{pb ? pb.track : "nothing playing right now"}</b>
                  <small>
                    {pb
                      ? [pb.artists, pb.album].filter(Boolean).join(" · ")
                      : `connected as ${info.userName || "Spotify user"}. start a song on any Spotify device, then press play.`}
                  </small>
                  {pb?.device ? <small>device: {pb.device}{pb.isPlaying ? "" : " · paused"}</small> : null}
                </div>
              </div>
              <div className="rowflex" style={{ marginTop: 12 }}>
                <button type="button" className="btn sm icon-only" onClick={() => act("previous")} disabled={Boolean(busy)} title="Previous track" aria-label="Previous track"><Icon name="back" size={15} /></button>
                <button type="button" className="btn pri sm icon-only" onClick={() => act(pb?.isPlaying ? "pause" : "play")} disabled={Boolean(busy)} title={pb?.isPlaying ? "Pause" : "Play"} aria-label={pb?.isPlaying ? "Pause" : "Play"}><Icon name={pb?.isPlaying ? "pause" : "play"} size={15} /></button>
                <button type="button" className="btn sm icon-only" onClick={() => act("next")} disabled={Boolean(busy)} title="Next track" aria-label="Next track"><Icon name="skip" size={15} /></button>
                <button type="button" className="btn sm" onClick={() => act("status")} disabled={Boolean(busy)}><Icon name="refresh" size={14} /> refresh</button>
                <button type="button" className="btn sm" onClick={() => act("disconnect")} disabled={Boolean(busy)}><Icon name="x" size={14} /> disconnect</button>
              </div>
              <form className="rowflex" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); act("play_query"); }}>
                <input className="inp" style={{ flex: 1, minWidth: 200 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="search and play a song or artist…" aria-label="Search Spotify" />
                <button className="btn" disabled={Boolean(busy) || !q.trim()} type="submit"><Icon name="search" size={14} /> play</button>
              </form>
            </>
          )}
          {info?.error && <p className="err" style={{ marginTop: 10 }}><Icon name="alert" size={13} /> {info.error}</p>}
          {err && <p className="err" style={{ marginTop: 10 }}><Icon name="alert" size={13} /> {err}</p>}
          {msg && <p style={{ marginTop: 10, fontSize: 12.5 }}><Icon name="check" size={13} /> {msg}</p>}
        </div>

        <div className="card">
          <h3><Icon name="layers" size={17} /> more apps</h3>
          <div className="desc" style={{ marginBottom: 0 }}>Discord and Spotify are here now. More app connections can plug in here the same way.</div>
        </div>

        <StatusStrip status={status} />
      </div>
    </div>
  );
}
