"use client";

// Side panels: bots, approvals, activity, GitHub, email, memory, settings and the status strip.

import React, { useCallback, useEffect, useState } from "react";
import { MODE_LIST, MODEL_LIST } from "@/lib/personality";
import { BotSigil, Icon, type IconName } from "../icons";
import { api, DEFAULT_TOOLS, EMPTY_BOT, FEATURES, TOOL_LABELS, type Bot } from "./shared";

export function BotsPanel({
  bots,
  toolNames,
  activeBot,
  onRefresh,
  onPick,
  onSettings,
}: {
  bots: Bot[];
  toolNames: string[];
  activeBot: string;
  onRefresh: () => void;
  onPick: (id: string) => void;
  onSettings: () => void;
}) {
  const [editing, setEditing] = useState<any>(null);
  const [err, setErr] = useState("");
  const [repos, setRepos] = useState<any[]>([]);
  const [hasGh, setHasGh] = useState(false);

  useEffect(() => {
    api("/api/github").then((d) => { setRepos(d.repos || []); setHasGh(Boolean(d.connected)); }).catch(() => {});
  }, []);

  function startNew() {
    setErr("");
    setEditing({ ...EMPTY_BOT, tools: [...DEFAULT_TOOLS] });
  }

  async function save() {
    if (!editing.name?.trim()) { setErr("give the bot a name"); return; }
    setErr("");
    try {
      const payload = { ...editing };
      delete payload.emoji;
      if (editing.id) await api("/api/bots", { method: "PATCH", body: JSON.stringify(payload) });
      else await api("/api/bots", { method: "POST", body: JSON.stringify(payload) });
      setEditing(null);
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function del(id: string, name: string) {
    if (!confirm(`delete ${name}?`)) return;
    await api("/api/bots", { method: "DELETE", body: JSON.stringify({ id }) }).catch(() => {});
    onRefresh();
  }

  async function toggleEnabled(b: Bot) {
    await api("/api/bots", { method: "PATCH", body: JSON.stringify({ id: b.id, enabled: b.enabled === false }) }).catch(() => {});
    onRefresh();
  }

  const set = (k: string, v: any) => setEditing((e: any) => ({ ...e, [k]: v }));
  const toggleTool = (t: string) =>
    setEditing((e: any) => ({ ...e, tools: e.tools.includes(t) ? e.tools.filter((x: string) => x !== t) : [...e.tools, t] }));

  return (
    <div className="page">
      <div className="page-inner">
        <div className="rowflex" style={{ marginBottom: 10 }}>
          <div>
            <h2>Bots</h2>
            <p className="lead" style={{ marginBottom: 0 }}>Host as many Chromeds as you want. Each one has its own name, mode, model, tools, and job.</p>
          </div>
          <button className="btn pri" style={{ marginLeft: "auto" }} onClick={startNew}><Icon name="plus" size={15} /> new bot</button>
        </div>

        <div className="list">
          {bots.map((b) => (
            <div className="item" key={b.id}>
              <BotSigil name={b.name} size={36} />
              <div className="grow">
                <b>{b.name}</b> {activeBot === b.id && <span className="tag on">active</span>} {b.enabled === false && <span className="tag">off</span>}
                <small>
                  {b.model} · {b.mode} · {(b.tools?.length ?? DEFAULT_TOOLS.length)} tools
                  {b.repo ? ` · ${b.repo}` : ""}
                  {b.schedule ? ` · ${b.schedule}` : ""}
                  {b.lastRun ? ` · ran ${new Date(b.lastRun).toLocaleString()}` : ""}
                </small>
                {b.lastError && <small className="err">last error: {b.lastError}</small>}
              </div>
              <button className="btn sm" onClick={() => onPick(b.id)}><Icon name="chat" size={13} /> chat</button>
              <button className="btn sm" onClick={() => toggleEnabled(b)}>{b.enabled === false ? "turn on" : "turn off"}</button>
              <button className="btn sm" onClick={() => { setErr(""); setEditing({ ...b, tools: b.tools?.length ? b.tools : [...DEFAULT_TOOLS] }); }}><Icon name="edit" size={13} /> edit</button>
              <button className="btn sm danger icon-only" onClick={() => del(b.id, b.name)} title="delete bot" aria-label={`delete ${b.name}`}><Icon name="trash" size={14} /></button>
            </div>
          ))}
        </div>
        {bots.length === 0 && (
          <div className="card empty" style={{ marginTop: 12 }}>
            no bots yet. hit <b>new bot</b>. chromed works best with a strong free model — auto uses kilo first.
          </div>
        )}
        <div className="tip-line">
          <Icon name="shield" size={14} /> email and repo changes follow your auto-approve settings.
          <button type="button" className="link-btn" onClick={onSettings}>open settings</button>
        </div>

        {editing && (
          <div className="card edit-card">
            <h3>{editing.id ? <><Icon name="edit" size={16} /> edit {editing.name}</> : <><Icon name="plus" size={16} /> new bot</>}</h3>
            <div className="grid2">
              <div className="field">
                <label>name *</label>
                <input className="inp" value={editing.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Chromed" />
              </div>
              <div className="field">
                <label>model</label>
                <select className="inp" value={editing.model} onChange={(e) => set("model", e.target.value)}>
                  <option value="auto">Auto — picks per prompt</option>
                  {MODEL_LIST.map((mo) => <option key={mo.key} value={mo.key}>{mo.label} — {mo.blurb}</option>)}
                </select>
              </div>
            </div>
            <div className="field">
              <label>mode (how it talks)</label>
              <div className="rowflex">
                {MODE_LIST.map((mo) => (
                  <label key={mo.key} className={`chk ${editing.mode === mo.key ? "on" : ""}`}>
                    <input type="radio" checked={editing.mode === mo.key} onChange={() => set("mode", mo.key)} /> {mo.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label>custom instructions (optional) — add skills, rules, a persona on top of Chromed</label>
              <textarea className="inp" rows={3} value={editing.customPrompt} onChange={(e) => set("customPrompt", e.target.value)} placeholder="e.g. you're the repo reviewer. read files before you answer. keep it short." />
            </div>
            <div className="field">
              <label>tools this bot can use</label>
              <div className="rowflex">
                {toolNames.map((t) => (
                  <label key={t} className={`chk ${editing.tools.includes(t) ? "on" : ""}`}>
                    <input type="checkbox" checked={editing.tools.includes(t)} onChange={() => toggleTool(t)} /> {TOOL_LABELS[t] || t}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid2">
              <div className="field">
                <label>GitHub repo (owner/name)</label>
                {hasGh && repos.length > 0 ? (
                  <select className="inp" value={editing.repo} onChange={(e) => set("repo", e.target.value)}>
                    <option value="">— none —</option>
                    {repos.map((r) => <option key={r.full_name} value={r.full_name}>{r.full_name}</option>)}
                  </select>
                ) : (
                  <input className="inp" value={editing.repo} onChange={(e) => set("repo", e.target.value)} placeholder="Chrxmaticc/Chrxmee-AI-Discord-Bot" />
                )}
              </div>
              <div className="field">
                <label>branch (empty = default)</label>
                <input className="inp" value={editing.branch} onChange={(e) => set("branch", e.target.value)} placeholder="main" />
              </div>
            </div>
            <div className="grid2">
              <div className="field">
                <label>scheduled job</label>
                <select className="inp" value={editing.schedule} onChange={(e) => set("schedule", e.target.value)}>
                  <option value="">no schedule</option>
                  <option value="hourly">every hour</option>
                  <option value="daily">every day</option>
                  <option value="weekly">every week</option>
                </select>
              </div>
              <div className="field">
                <label>standing job (what it does on schedule)</label>
                <input className="inp" value={editing.instruction} onChange={(e) => set("instruction", e.target.value)} placeholder="e.g. check new commits and summarize issues" />
              </div>
            </div>
            {err && <div className="err" style={{ marginBottom: 8 }}><Icon name="alert" size={14} /> {err}</div>}
            <div className="rowflex end">
              <button className="btn" onClick={() => setEditing(null)}>cancel</button>
              <button className="btn pri" onClick={save}><Icon name="check" size={15} /> save bot</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── approvals ────────────────────────────────────────── */

const APPROVAL_META: Record<string, { icon: IconName; label: string; verb: string }> = {
  email: { icon: "mail", label: "email", verb: "approve + send" },
  repo_write: { icon: "gitBranch", label: "repo commit", verb: "approve + commit" },
  repo_issue: { icon: "plus", label: "new issue", verb: "approve + open" },
};

export function ApprovalsPanel({ onChanged, onSettings }: { onChanged: () => void; onSettings: () => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [done, setDone] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api("/api/approvals").then((d) => setItems(d.approvals || [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  async function act(id: string, action: "approve" | "deny") {
    try {
      const r = await api("/api/approvals", { method: "POST", body: JSON.stringify({ id, action }) });
      if (action === "deny") {
        setDone({ ok: true, text: "denied" });
      } else {
        const st = r.approval?.status;
        const ok = st === "sent" || st === "done";
        setDone({ ok, text: ok ? `${APPROVAL_META[r.approval?.kind]?.label || "action"} ${st === "sent" ? "sent" : "done"}` : `failed: ${r.approval?.error || "unknown"}` });
      }
      load();
      onChanged();
    } catch (e: any) {
      setDone({ ok: false, text: e.message });
    }
  }

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Approvals</h2>
        <p className="lead">Bots can email and change repos, but nothing runs until you say OK here — unless auto-approve is on in Settings.</p>
        {done && (
          <div className="card">
            <span className={done.ok ? "" : "err"}><Icon name={done.ok ? "check" : "alert"} size={15} /> {done.text}</span>
          </div>
        )}
        <div className="list">
          {items.map((a) => {
            const meta = APPROVAL_META[a.kind] || { icon: "shield" as IconName, label: a.kind || "action", verb: "approve" };
            const p = a.payload || {};
            return (
              <div className="item approval-item" key={a.id}>
                <span className="appr-ico"><Icon name={meta.icon} size={17} /></span>
                <div className="grow">
                  <div className="appr-title">
                    <span className="tag">{meta.label}</span>
                    {a.kind === "email" && <b>{a.bot || "a bot"} wants to email {p.to}</b>}
                    {a.kind === "repo_write" && <b>{a.bot || "a bot"} wants to commit {p.path} to {p.repo}</b>}
                    {a.kind === "repo_issue" && <b>{a.bot || "a bot"} wants to open issue &quot;{p.title}&quot; in {p.repo}</b>}
                    {!["email", "repo_write", "repo_issue"].includes(a.kind) && <b>{a.bot || "a bot"} wants to run {a.kind}</b>}
                  </div>
                  {a.kind === "email" && (
                    <>
                      <small>subject: {p.subject}</small>
                      <pre>{p.text}</pre>
                    </>
                  )}
                  {a.kind === "repo_write" && (
                    <>
                      <small>branch: {p.branch || "default"} · message: {p.message}</small>
                      <pre>{String(p.content || "").slice(0, 3000)}</pre>
                    </>
                  )}
                  {a.kind === "repo_issue" && <pre>{p.body}</pre>}
                </div>
                <div className="appr-actions">
                  <button className="btn pri sm" onClick={() => act(a.id, "approve")}><Icon name="check" size={14} /> {meta.verb}</button>
                  <button className="btn danger sm" onClick={() => act(a.id, "deny")}><Icon name="x" size={14} /> deny</button>
                </div>
              </div>
            );
          })}
        </div>
        {items.length === 0 && (
          <div className="card empty">
            nothing waiting. when a bot uses send_email, repo_write_file, or repo_create_issue, it shows up here.
            <div style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={onSettings}><Icon name="sliders" size={14} /> auto-approve settings</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── activity ─────────────────────────────────────────── */

export function ActivityPanel() {
  const [data, setData] = useState<any>({ activity: [], tasks: [], runs: [] });
  const load = useCallback(() => api("/api/activity").then(setData).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Activity</h2>
        <p className="lead">Everything your bots did, newest first.</p>
        <div className="card">
          <h3><Icon name="activity" size={17} /> live feed</h3>
          <div className="list">
            {(data.activity || []).map((x: any) => (
              <div className="item" key={x.id}>
                <span className="tag">{x.kind}</span>
                <div className="grow"><b>{x.bot}</b> — {x.text}</div>
                <span className="dim mono" style={{ fontSize: 11 }}>{x.createdAt ? new Date(x.createdAt).toLocaleTimeString() : ""}</span>
              </div>
            ))}
            {(data.activity || []).length === 0 && <div className="empty">no activity yet.</div>}
          </div>
        </div>
        {(data.tasks || []).length > 0 && (
          <div className="card">
            <h3><Icon name="layers" size={17} /> bot hand-offs</h3>
            <div className="desc">One bot asked another to do something. With a Postgres db, an outside cron such as cron-job.org can run these every 15 min, with no key. Set CRON_SECRET on Vercel if you want the cron URL to ask for a key. Without a db they run on the next cron in the same instance only.</div>
            <div className="list">
              {data.tasks.map((t: any) => (
                <div className="item approval-item" key={t.id}>
                  <span className={`tag ${t.status === "done" ? "ok" : t.status === "failed" ? "err" : "warn"}`}>{t.status}</span>
                  <div className="grow">
                    <b>{t.botName}</b> ← {t.from}: {t.title}
                    {t.result && <pre>{t.result.slice(0, 600)}</pre>}
                    {t.error && <pre className="err">{t.error}</pre>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── github ───────────────────────────────────────────── */

const FINE_GRAINED_RE = /^github_pat_[A-Za-z0-9_]+$/;

export function GithubPanel({ refreshStatus, status, onRefresh }: { refreshStatus: () => Promise<any>; status: any; onRefresh: () => void }) {
  const [data, setData] = useState<any>(null);
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [repoSel, setRepoSel] = useState("");
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => api("/api/github").then((d) => { setData(d); if (d.error) setMsg({ ok: false, text: d.error }); }).catch((e) => setMsg({ ok: false, text: e.message })), []);
  useEffect(() => {
    load();
    const u = new URLSearchParams(window.location.search);
    if (u.get("github") === "pat_required") setMsg({ ok: false, text: "GitHub sign-in is off. Add a fine-grained personal access token below." });
    else if (u.get("github") === "connected") setMsg({ ok: true, text: "github connected" });
  }, [load]);

  async function savePat() {
    setMsg(null);
    const tok = token.trim();
    if (!FINE_GRAINED_RE.test(tok)) {
      setMsg({ ok: false, text: "that is not a fine-grained token. it must start with github_pat_." });
      return;
    }
    setSaving(true);
    try {
      const r = await api("/api/github", { method: "POST", body: JSON.stringify({ token: tok }) });
      setToken("");
      setMsg({ ok: true, text: `connected as ${r.login} with a fine-grained PAT` });
      load();
      refreshStatus();
      onRefresh();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  }

  async function disconnect() {
    await api("/api/github", { method: "DELETE" }).catch(() => {});
    load();
    refreshStatus();
    setMsg({ ok: true, text: "disconnected" });
  }

  async function setRepo(full: string) {
    setRepoSel(full);
    if (!full) return;
    const b = status?.activeBot;
    if (b) await api("/api/bots", { method: "PATCH", body: JSON.stringify({ id: b, repo: full }) }).catch(() => {});
    onRefresh();
    setMsg({ ok: true, text: `${full} is now the active bot's repo` });
  }

  const repos = (data?.repos || []).filter((r: any) => !q || r.full_name.toLowerCase().includes(q.toLowerCase()));
  const connected = Boolean(data?.connected || data?.env);
  const envConnected = Boolean(data?.env);
  const patTyped = token.trim();
  const patLooksWrong = patTyped.length > 0 && !FINE_GRAINED_RE.test(patTyped);
  const patHint = /^(ghp_|gho_|ghu_|ghs_|ghr_)/.test(patTyped)
    ? "that is a classic token. classic tokens are not accepted. create a fine-grained PAT instead."
    : "fine-grained tokens start with github_pat_.";

  return (
    <div className="page">
      <div className="page-inner">
        <h2>GitHub sync</h2>
        <p className="lead">Connect GitHub with a fine-grained personal access token so bots can read your repos, list commits and issues, and commit changes when you ask.</p>

        {msg && (
          <div className="card">
            <span className={msg.ok ? "" : "err"}><Icon name={msg.ok ? "check" : "alert"} size={15} /> {msg.text}</span>
          </div>
        )}

        {connected && (
          <div className="card">
            <h3><Icon name="check" size={17} /> connected as {data?.login} <span className="tag">fine-grained pat</span>{envConnected && <span className="tag">server env</span>}</h3>
            {data?.error && <p className="err" style={{ marginBottom: 10 }}>{data.error}</p>}
            <div className="rowflex">
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label>pick the repo bots work on by default</label>
                <input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder="filter repos…" />
              </div>
              {!envConnected && <button className="btn danger sm" onClick={disconnect} style={{ alignSelf: "end" }}><Icon name="x" size={14} /> disconnect</button>}
            </div>
            {envConnected && <p className="dim" style={{ marginTop: 8, fontSize: 12.5 }}>This token comes from GITHUB_TOKEN on the server. Remove it on Vercel to disconnect.</p>}
            <div className="list" style={{ marginTop: 12, maxHeight: 420, overflowY: "auto" }}>
              {repos.map((r: any) => (
                <div className="item" key={r.full_name}>
                  <div className="grow">
                    <b>{r.full_name}</b> {r.private && <span className="tag">private</span>}
                    <small>{r.description || "no description"} · {r.language || "—"} · {r.default_branch}</small>
                  </div>
                  <button className={`btn sm ${repoSel === r.full_name ? "pri" : ""}`} onClick={() => setRepo(r.full_name)}>
                    {repoSel === r.full_name ? <><Icon name="check" size={13} /> selected</> : "use"}
                  </button>
                </div>
              ))}
              {repos.length === 0 && <div className="empty">no repos found. check that the token has access to at least one repo.</div>}
            </div>
          </div>
        )}

        {!connected && (
          <div className="card">
            <h3><Icon name="key" size={17} /> connect with a fine-grained PAT</h3>
            <div className="desc">Fine-grained personal access tokens are locked to the repos and permissions you pick. Classic tokens are rejected.</div>
            <ol className="steps-guide">
              <li>
                <span className="sg-num">01</span>
                <div>
                  <b>Create the token on GitHub</b>
                  <p>Open fine-grained token settings and choose the repos these bots may touch.</p>
                  <a className="btn sm" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                    create fine-grained token <Icon name="external" size={13} />
                  </a>
                </div>
              </li>
              <li>
                <span className="sg-num">02</span>
                <div>
                  <b>Set repository permissions</b>
                  <p><span className="mono">Contents</span> read and write, <span className="mono">Issues</span> read and write, <span className="mono">Metadata</span> read-only (always on).</p>
                </div>
              </li>
              <li>
                <span className="sg-num">03</span>
                <div>
                  <b>Paste it here</b>
                  <p>The token starts with <span className="mono">github_pat_</span>. Classic <span className="mono">ghp_</span> tokens do not work.</p>
                </div>
              </li>
            </ol>
            <div className="pat-row">
              <div className="pat-input-wrap">
                <Icon name="key" size={15} />
                <input
                  className="inp"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !patLooksWrong && patTyped) savePat(); }}
                  placeholder="github_pat_…"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Fine-grained personal access token"
                />
              </div>
              <button className="btn pri" onClick={savePat} disabled={!patTyped || patLooksWrong || saving}>
                {saving ? "checking…" : "connect"} {!saving && <Icon name="arrowRight" size={15} />}
              </button>
            </div>
            {patLooksWrong && <div className="err pat-err"><Icon name="alert" size={14} /> {patHint}</div>}
            {!status?.features?.githubPat && (
              <p className="dim" style={{ marginTop: 10, fontSize: 12.5 }}>You can also set a server-wide <span className="mono">GITHUB_TOKEN</span> on Vercel. It must be a fine-grained token too.</p>
            )}
          </div>
        )}

        <div className="card">
          <h3><Icon name="terminal" size={17} /> what bots can do with a connected repo</h3>
          <div className="feat">
            <div><span className="feat-i"><Icon name="file" size={15} /></span> list files</div>
            <div><span className="feat-i"><Icon name="search" size={15} /></span> read files</div>
            <div><span className="feat-i"><Icon name="edit" size={15} /></span> write files + commit</div>
            <div><span className="feat-i"><Icon name="clock" size={15} /></span> see recent commits</div>
            <div><span className="feat-i"><Icon name="alert" size={15} /></span> read open issues</div>
            <div><span className="feat-i"><Icon name="plus" size={15} /></span> open new issues</div>
          </div>
          <div className="desc" style={{ marginTop: 12, marginBottom: 0 }}>
            A bot only gets the repo tools you tick on it in the Bots panel. Commits and new issues follow your auto-approve setting: off means they wait in Approvals first.
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── email ────────────────────────────────────────────── */

export function EmailPanel({ status, refreshStatus }: { status: any; refreshStatus: () => Promise<any> }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [inbox, setInbox] = useState<any[]>([]);
  const load = useCallback(() => api("/api/email/inbox").then((d) => setInbox(d.emails || [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api("/api/email/send", { method: "POST", body: JSON.stringify({ to, subject, text }) });
      setMsg({ ok: true, text: "email sent" });
      setSubject("");
      setText("");
    } catch (er: any) {
      setMsg({ ok: false, text: er.message });
    }
  }

  const autoEmail = Boolean(status?.autoApprove?.email);

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Email</h2>
        <p className="lead">
          Bots email through Resend. Right now email auto-approve is <b>{autoEmail ? "on" : "off"}</b> — {autoEmail ? "bots send at once." : "bots wait for your OK in Approvals."} You can change that in Settings. Direct email below always sends.
        </p>
        {!status?.features?.emailSend && (
          <div className="card">
            <h3><Icon name="alert" size={17} /> email is not set up yet</h3>
            <div className="desc" style={{ marginBottom: 0 }}>
              Add <span className="mono">RESEND_API_KEY</span> and <span className="mono">EMAIL_FROM</span> on Vercel. Verify your domain in Resend to send to anyone. Without a domain, Resend only sends to your own signup email.
            </div>
          </div>
        )}
        <form className="card" onSubmit={send}>
          <h3><Icon name="mail" size={17} /> send directly</h3>
          <div className="grid2">
            <div className="field"><label>to</label><input className="inp" value={to} onChange={(e) => setTo(e.target.value)} placeholder="someone@example.com" /></div>
            <div className="field"><label>subject</label><input className="inp" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="subject" /></div>
          </div>
          <div className="field"><label>message</label><textarea className="inp" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="write it…" /></div>
          {msg && <p className={msg.ok ? "" : "err"} style={{ marginBottom: 8 }}><Icon name={msg.ok ? "check" : "alert"} size={14} /> {msg.text}</p>}
          <div className="rowflex end"><button className="btn pri" disabled={!to || !subject || !text}><Icon name="arrowUp" size={15} /> send email</button></div>
        </form>

        <div className="card">
          <h3><Icon name="layers" size={17} /> incoming mail</h3>
          <div className="desc">To let bots read mail sent to a bot address: set <span className="mono">EMAIL_INBOUND_ADDRESS</span> on Vercel and point a Resend Inbound webhook (event <span className="mono">email.received</span>) to <span className="mono">/api/email/inbound</span>. Then ask a bot &quot;check my email&quot;.</div>
          {inbox.length === 0 && <div className="empty">no incoming mail yet.</div>}
          <div className="list">
            {inbox.map((m, i) => (
              <div className="item approval-item" key={i}>
                <span className="appr-ico"><Icon name="mail" size={16} /></span>
                <div className="grow"><b>{m.subject}</b><small>from {m.from}</small><pre>{m.preview}</pre></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── memory ───────────────────────────────────────────── */

export function MemoryPanel() {
  const [facts, setFacts] = useState<string[]>([]);
  const [fact, setFact] = useState("");
  const load = useCallback(() => api("/api/memory").then((d) => setFacts(d.facts || [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!fact.trim()) return;
    const d = await api("/api/memory", { method: "POST", body: JSON.stringify({ fact }) }).catch(() => null);
    if (d) setFacts(d.facts);
    setFact("");
  }
  async function del(f: string) {
    const d = await api("/api/memory", { method: "POST", body: JSON.stringify({ remove: f }) }).catch(() => null);
    if (d) setFacts(d.facts);
  }

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Memory</h2>
        <p className="lead">Things chromed remembers about you. Bots add facts with the <span className="mono">remember</span> tool, and every bot reads this list.</p>
        <form className="card rowflex" onSubmit={add}>
          <input className="inp" style={{ flex: 1, minWidth: 220 }} value={fact} onChange={(e) => setFact(e.target.value)} placeholder="e.g. my name is Chrxmaticc. i host the bot on Vercel." />
          <button className="btn pri"><Icon name="plus" size={15} /> remember</button>
        </form>
        <div className="list">
          {facts.map((f) => (
            <div className="item" key={f}>
              <span className="appr-ico"><Icon name="brain" size={16} /></span>
              <div className="grow">{f}</div>
              <button className="btn sm danger icon-only" onClick={() => del(f)} title="forget" aria-label={`forget ${f}`}><Icon name="x" size={14} /></button>
            </div>
          ))}
        </div>
        {facts.length === 0 && <div className="card empty">nothing saved yet.</div>}
      </div>
    </div>
  );
}

/* ── settings ─────────────────────────────────────────── */

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? "on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-knob" />
    </button>
  );
}

export function SettingsPanel({ status, refreshStatus }: { status: any; refreshStatus: () => Promise<any> }) {
  const [auto, setAuto] = useState<{ email: boolean; repo: boolean }>({
    email: Boolean(status?.autoApprove?.email),
    repo: Boolean(status?.autoApprove?.repo),
  });
  const [saving, setSaving] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    api("/api/settings")
      .then((d) => {
        if (alive && d.autoApprove) setAuto({ email: Boolean(d.autoApprove.email), repo: Boolean(d.autoApprove.repo) });
      })
      .catch(() => {});
    return () => { alive = false; };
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

  const autoCount = (auto.email ? 1 : 0) + (auto.repo ? 1 : 0);

  return (
    <div className="page">
      <div className="page-inner">
        <h2>Settings</h2>
        <p className="lead">Decide what your bots can do alone, and what needs your OK first.</p>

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

/* ── server status strip ──────────────────────────────── */

export function StatusStrip({ status }: { status: any }) {
  const f = status?.features || {};
  return (
    <div className="card">
      <h3><Icon name="cpu" size={17} /> server setup</h3>
      <div className="desc">What is wired up on this deployment. Environment variables live on Vercel.</div>
      <div className="feat">
        {FEATURES.map((x) => {
          const on = Boolean((f as any)[x.key]);
          return (
            <div key={x.key}>
              <span className={`feat-dot ${on ? "on" : ""}`} />
              <span className={on ? "" : "dim"}>{x.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
