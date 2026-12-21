"use client";

// Admin console: password gate (ADMIN_PASSWORD env), users, access keys and feedback.

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChromedMark, Icon } from "../icons";
import { api, copyToClipboard } from "../app/shared";

type AdminTab = "overview" | "users" | "keys" | "feedback";
type KeyMode = "random" | "custom";

function fmt(ms?: number) {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function Tag({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <span className={`state-tag ${on ? "on" : ""}`}>{children}</span>;
}

export default function AdminPage() {
  const [gate, setGate] = useState<{ enabled: boolean; authed: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>(null);
  const [loadErr, setLoadErr] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [toast, setToast] = useState("");
  const [userQuery, setUserQuery] = useState("");

  const [mode, setMode] = useState<KeyMode>("random");
  const [custom, setCustom] = useState("");
  const [label, setLabel] = useState("");
  const [maxUses, setMaxUses] = useState(1);
  const [madeKey, setMadeKey] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);

  const flash = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast((cur) => (cur === m ? "" : cur)), 2400);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api("/api/admin");
      setData(d);
      setLoadErr("");
    } catch (e: any) {
      setLoadErr(e.message || "could not load admin data");
    }
  }, []);

  useEffect(() => {
    api("/api/admin/login")
      .then((d) => {
        setGate(d);
        if (d.authed) load();
      })
      .catch(() => setGate({ enabled: false, authed: false }));
  }, [load]);

  async function enter(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setLoginErr("");
    try {
      await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password }) });
      setPassword("");
      setGate({ enabled: true, authed: true });
      await load();
    } catch (err: any) {
      setLoginErr(err.message || "wrong admin password");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    await api("/api/admin/login", { method: "DELETE" }).catch(() => {});
    setData(null);
    setGate({ enabled: true, authed: false });
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    if (keyBusy) return;
    setKeyBusy(true);
    setActionErr("");
    setMadeKey("");
    try {
      const d = await api("/api/admin/keys", {
        method: "POST",
        body: JSON.stringify({ mode, custom: mode === "custom" ? custom : "", label, maxUses }),
      });
      setMadeKey(d.key?.key || "");
      setCustom("");
      setLabel("");
      setMaxUses(1);
      flash("key made");
      await load();
    } catch (err: any) {
      setActionErr(err.message || "could not make the key");
    } finally {
      setKeyBusy(false);
    }
  }

  async function copy(text: string) {
    const ok = await copyToClipboard(text);
    if (ok) flash("copied");
  }

  async function keyAction(key: string, op: "toggle" | "delete", active?: boolean) {
    setActionErr("");
    try {
      if (op === "delete") {
        if (!confirm(`delete key ${key}?`)) return;
        await api("/api/admin/keys", { method: "DELETE", body: JSON.stringify({ key }) });
        flash("key deleted");
      } else {
        await api("/api/admin/keys", { method: "PATCH", body: JSON.stringify({ key, active: !active }) });
        flash(active ? "key turned off" : "key turned on");
      }
      await load();
    } catch (err: any) {
      setActionErr(err.message || "key action failed");
    }
  }

  async function userAction(id: string, op: "ban" | "unban" | "delete", email: string) {
    setActionErr("");
    try {
      if (op === "delete") {
        if (!confirm(`delete ${email} and all of its bots and data?`)) return;
        await api("/api/admin/users", { method: "DELETE", body: JSON.stringify({ id }) });
        flash("user deleted");
      } else {
        await api("/api/admin/users", { method: "PATCH", body: JSON.stringify({ id, action: op }) });
        flash(op === "ban" ? "user banned" : "user unbanned");
      }
      await load();
    } catch (err: any) {
      setActionErr(err.message || "user action failed");
    }
  }

  async function removeFeedback(id: string) {
    setActionErr("");
    try {
      await api("/api/admin/feedback", { method: "DELETE", body: JSON.stringify({ id }) });
      flash("feedback removed");
      await load();
    } catch (err: any) {
      setActionErr(err.message || "could not remove feedback");
    }
  }

  if (!gate) {
    return (
      <div className="lock">
        <div className="box">
          <ChromedMark size={56} />
          <h1>admin</h1>
          <p>loading…</p>
        </div>
      </div>
    );
  }

  if (!gate.authed) {
    return (
      <div className="lock">
        <form className="box" onSubmit={enter}>
          <ChromedMark size={64} />
          <h1>admin</h1>
          {gate.enabled ? (
            <>
              <p>enter the admin password.</p>
              <div className="field">
                <input
                  className="inp"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="admin password"
                  autoComplete="current-password"
                  autoFocus
                  required
                />
              </div>
              {loginErr && <p className="err" style={{ marginBottom: 10 }}>{loginErr}</p>}
              <button className="btn pri" style={{ width: "100%", justifyContent: "center" }} type="submit" disabled={busy}>
                {busy ? "checking…" : "enter"}
              </button>
            </>
          ) : (
            <p>
              Set <span className="mono">ADMIN_PASSWORD</span> on Vercel, redeploy, then come back here.
            </p>
          )}
          <Link href="/" className="lock-back">back to home</Link>
        </form>
      </div>
    );
  }

  const stats = data?.stats || {};
  const users: any[] = data?.users || [];
  const keys: any[] = data?.keys || [];
  const feedback: any[] = data?.feedback || [];
  const q = userQuery.trim().toLowerCase();
  const shownUsers = q ? users.filter((u) => `${u.email} ${u.name} ${u.keyUsed}`.toLowerCase().includes(q)) : users;

  return (
    <div className="admin">
      <header className="admin-top">
        <Link href="/" className="brand">
          <ChromedMark size={28} />
          <span>chromed</span>
          <span className="tag-beta">admin</span>
        </Link>
        <div className="admin-tabs">
          {(["overview", "users", "keys", "feedback"] as AdminTab[]).map((t) => (
            <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "users"
                ? `users (${users.length})`
                : t === "keys"
                ? `keys (${keys.length})`
                : t === "feedback"
                ? `feedback (${feedback.length})`
                : "overview"}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <button type="button" className="pill" onClick={load}>
          <Icon name="refresh" size={14} /> refresh
        </button>
        <Link href="/app" className="pill">open app</Link>
        <button type="button" className="pill" onClick={leave}>
          <Icon name="lock" size={14} /> log out
        </button>
      </header>

      <div className="admin-body">
        <div className="admin-inner">
          {loadErr && (
            <div className="card">
              <span className="err"><Icon name="alert" size={14} /> {loadErr}</span>
            </div>
          )}
          {actionErr && (
            <div className="card">
              <span className="err"><Icon name="alert" size={14} /> {actionErr}</span>
            </div>
          )}

          {tab === "overview" && (
            <>
              <div className="admin-stats">
                <div className="stat"><b>{stats.users ?? 0}</b><span>users</span></div>
                <div className="stat"><b>{stats.usersActive ?? 0}</b><span>active users</span></div>
                <div className="stat"><b>{stats.keysUnused ?? 0}</b><span>unused keys</span></div>
                <div className="stat"><b>{stats.keysUsed ?? 0}</b><span>keys used</span></div>
                <div className="stat"><b>{stats.bots ?? 0}</b><span>bots</span></div>
                <div className="stat"><b>{stats.chats ?? 0}</b><span>chats</span></div>
                <div className="stat"><b>{stats.feedbackUp ?? 0}</b><span>thumbs up</span></div>
                <div className="stat"><b>{stats.feedbackDown ?? 0}</b><span>thumbs down</span></div>
              </div>

              <div className="card">
                <h3><Icon name="cpu" size={17} /> server setup</h3>
                <div className="desc">What is wired up on this deployment. Environment variables live on Vercel.</div>
                <div className="feat">
                  <div><span className={`feat-dot ${stats.database ? "on" : ""}`} /><span className={stats.database ? "" : "dim"}>Postgres save</span></div>
                  <div><span className={`feat-dot ${stats.admin ? "on" : ""}`} /><span className={stats.admin ? "" : "dim"}>Admin password</span></div>
                  <div><span className={`feat-dot ${stats.spotify ? "on" : ""}`} /><span className={stats.spotify ? "" : "dim"}>Spotify app control</span></div>
                  <div><span className={`feat-dot ${stats.email ? "on" : ""}`} /><span className={stats.email ? "" : "dim"}>Email (Resend)</span></div>
                </div>
                {!stats.database && (
                  <p className="err" style={{ marginTop: 10 }}>
                    <Icon name="alert" size={13} /> DATABASE_URL is not set. Accounts and keys live in /tmp and vanish on cold start.
                  </p>
                )}
              </div>

              <div className="card">
                <h3><Icon name="key" size={17} /> latest keys</h3>
                {keys.length === 0 ? (
                  <div className="empty">no keys yet. open the keys tab to make some.</div>
                ) : (
                  <div className="list">
                    {keys.slice(0, 6).map((k) => (
                      <div className="admin-row" key={k.key}>
                        <div className="grow">
                          <b className="key-code">{k.key}</b>
                          <small>
                            {k.uses}/{k.maxUses} uses{k.usedByEmail ? ` · used by ${k.usedByEmail}` : ""}{k.label ? ` · ${k.label}` : ""}
                          </small>
                        </div>
                        <Tag on={!k.locked && k.active && k.uses < k.maxUses}>{k.uses >= k.maxUses ? "used" : k.locked ? "locked" : k.active ? "unused" : "off"}</Tag>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card">
                <h3><Icon name="users" size={17} /> newest users</h3>
                {users.length === 0 ? (
                  <div className="empty">no accounts yet.</div>
                ) : (
                  <div className="list">
                    {users.slice(0, 6).map((u) => (
                      <div className="admin-row" key={u.id}>
                        <div className="grow">
                          <b>{u.email}</b>
                          <small>{u.name || "no name"} · joined {fmt(u.createdAt)} · {u.bots} bot{u.bots === 1 ? "" : "s"}</small>
                        </div>
                        <Tag on={!u.disabled}>{u.disabled ? "banned" : "active"}</Tag>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "users" && (
            <div className="card">
              <h3><Icon name="users" size={17} /> users</h3>
              <div className="desc">
                Everyone with an account. Ban stops new logins and signs them out. Delete removes the account, bots, memory and settings.
              </div>
              <div className="field">
                <input className="inp" value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="search by email, name or key…" />
              </div>
              {shownUsers.length === 0 ? (
                <div className="empty">no users match.</div>
              ) : (
                <div className="list">
                  {shownUsers.map((u) => (
                    <div className="admin-row" key={u.id}>
                      <div className="grow">
                        <b>
                          {u.email} {u.disabled && <span className="tag">banned</span>}
                        </b>
                        <small>{u.name || "no name"} · joined {fmt(u.createdAt)} · last active {fmt(u.lastActive)}</small>
                        <small>
                          {u.bots} bot{u.bots === 1 ? "" : "s"} · {u.chats} chat{u.chats === 1 ? "" : "s"}
                          {u.keyUsed ? ` · key ${u.keyUsed}` : ""}
                        </small>
                      </div>
                      <div className="rowflex">
                        <button type="button" className="btn sm" onClick={() => userAction(u.id, u.disabled ? "unban" : "ban", u.email)}>
                          {u.disabled ? "unban" : "ban"}
                        </button>
                        <button
                          type="button"
                          className="btn sm danger icon-only"
                          onClick={() => userAction(u.id, "delete", u.email)}
                          title="Delete user"
                          aria-label={`delete ${u.email}`}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "keys" && (
            <>
              <form className="card" onSubmit={createKey}>
                <h3><Icon name="key" size={17} /> make an access key</h3>
                <div className="desc">
                  Random keys look like <span className="mono">CHRM-XXXX-XXXX-XXXX</span>. Custom keys can be anything like{" "}
                  <span className="mono">CHRM-HEY-ACTIVATE-THIS</span>, but they must start with <span className="mono">CHRM-</span> to work at the front. CHRM- is added for you when missing.
                </div>
                <div className="rowflex" style={{ marginBottom: 10 }}>
                  <button type="button" className={`chk ${mode === "random" ? "on" : ""}`} onClick={() => setMode("random")}>
                    <Icon name="refresh" size={13} /> random
                  </button>
                  <button type="button" className={`chk ${mode === "custom" ? "on" : ""}`} onClick={() => setMode("custom")}>
                    <Icon name="edit" size={13} /> custom
                  </button>
                </div>
                <div className="grid2">
                  {mode === "custom" && (
                    <div className="field">
                      <label>custom key</label>
                      <input
                        className="inp mono"
                        value={custom}
                        onChange={(e) => setCustom(e.target.value.toUpperCase())}
                        placeholder="CHRM-HEY-ACTIVATE-THIS"
                        maxLength={64}
                      />
                    </div>
                  )}
                  <div className="field">
                    <label>note (optional)</label>
                    <input className="inp" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="who is it for?" maxLength={60} />
                  </div>
                  <div className="field">
                    <label>uses</label>
                    <input
                      className="inp"
                      type="number"
                      min={1}
                      max={1000}
                      value={maxUses}
                      onChange={(e) => setMaxUses(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
                    />
                  </div>
                </div>
                <div className="rowflex end">
                  <button className="btn pri" type="submit" disabled={keyBusy || (mode === "custom" && !custom.trim())}>
                    <Icon name="key" size={15} /> {keyBusy ? "making…" : "make key"}
                  </button>
                </div>
                {madeKey && (
                  <div className="item" style={{ marginTop: 12 }}>
                    <span className="appr-ico"><Icon name="key" size={16} /></span>
                    <div className="grow">
                      <b className="key-code">{madeKey}</b>
                      <small>new key. copy it and send it to the user.</small>
                    </div>
                    <button type="button" className="btn sm" onClick={() => copy(madeKey)}>
                      <Icon name="copy" size={13} /> copy
                    </button>
                  </div>
                )}
              </form>

              <div className="card">
                <h3><Icon name="shield" size={17} /> all keys <span className="tag">{keys.length}</span></h3>
                {keys.length === 0 ? (
                  <div className="empty">no keys yet.</div>
                ) : (
                  <div className="list">
                    {keys.map((k) => {
                      const used = k.uses >= k.maxUses;
                      const locked = Boolean(k.locked);
                      return (
                        <div className="admin-row" key={k.key}>
                          <div className="grow">
                            <b className="key-code">{k.key}</b>
                            <small>
                              {k.uses}/{k.maxUses} uses{k.usedByEmail ? ` · used by ${k.usedByEmail} (${fmt(k.usedAt)})` : ""}{k.label ? ` · ${k.label}` : ""}
                            </small>
                            <small>made by {k.createdBy === "admin" ? "admin" : k.createdByEmail || "a user"} · {fmt(k.createdAt)}{locked ? " · locked (5-key limit)" : ""}</small>
                          </div>
                          <Tag on={!locked && k.active && !used}>{used ? "used" : locked ? "locked" : k.active ? "unused" : "off"}</Tag>
                          <div className="rowflex">
                            {!used && !locked && (
                              <button type="button" className="btn sm" onClick={() => keyAction(k.key, "toggle", k.active)}>
                                {k.active ? "turn off" : "turn on"}
                              </button>
                            )}
                            <button type="button" className="btn sm" onClick={() => copy(k.key)} title="Copy key" aria-label={`copy ${k.key}`}>
                              <Icon name="copy" size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn sm danger icon-only"
                              onClick={() => keyAction(k.key, "delete")}
                              title="Delete key"
                              aria-label={`delete ${k.key}`}
                            >
                              <Icon name="trash" size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "feedback" && (
            <div className="card">
              <h3><Icon name="thumbsUp" size={17} /> feedback <span className="tag">{feedback.length}</span></h3>
              <div className="desc">
                Thumbs up answers are saved as liked examples for that account and reused when the same prompt comes back. Thumbs down includes the user&apos;s note about what was wrong.
              </div>
              {feedback.length === 0 ? (
                <div className="empty">no feedback yet. thumbs up and thumbs down sit under every bot reply in the app.</div>
              ) : (
                <div className="list">
                  {feedback.map((f) => (
                    <div className="admin-row" key={f.id}>
                      <div className="grow">
                        <b>
                          {f.rating === "up" ? <span className="tag-up">thumbs up</span> : <span className="tag-down">thumbs down</span>}{" "}
                          <span className="dim" style={{ fontWeight: 500 }}>
                            {f.userEmail || "user"}{f.botName ? ` · ${f.botName}` : ""} · {fmt(f.createdAt)}
                          </span>
                        </b>
                        <small>prompt: {f.prompt.slice(0, 160)}</small>
                        {f.comment && <small>note: {f.comment}</small>}
                        <pre>{f.reply.slice(0, 300)}</pre>
                      </div>
                      <button
                        type="button"
                        className="btn sm danger icon-only"
                        onClick={() => removeFeedback(f.id)}
                        title="Delete feedback"
                        aria-label="Delete feedback"
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
