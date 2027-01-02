"use client";

// Discord tab: run any Chromed bot slash command, or ask the agent to change things,
// in the selected server and channel. Commands run on the bot as the linked account.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import commandsJson from "@/lib/discord-commands.json";
import { Icon } from "../icons";
import { api, copyToClipboard } from "./shared";

interface DcOption {
  type: number;
  name: string;
  description?: string;
  required?: boolean;
  options?: DcOption[];
  choices?: { name: string; value: string | number }[];
  min_value?: number;
  max_value?: number;
  max_length?: number;
  min_length?: number;
}

interface DcCommand {
  name: string;
  description: string;
  default_member_permissions?: string;
  options?: DcOption[];
}

interface DcServer {
  id: string;
  name: string;
  members?: number | null;
  admin?: boolean;
}

interface DcChannel {
  id: string;
  name: string;
  type: string;
  category?: string | null;
}

interface RunResult {
  ok: boolean;
  message?: string;
  replies?: string[];
  url?: string;
  error?: string;
}

interface AgentResult {
  ok: boolean;
  text?: string;
  message?: string;
  actions?: string[];
  undo?: number;
  server?: { name?: string };
}

const CATALOG = commandsJson as unknown as DcCommand[];
const TYPE_SUB = 1;
const TYPE_GROUP = 2;
const ATTACHMENT = 11;

const AGENT_SAMPLES = [
  "create 41 chattable channels",
  "make a welcome channel and post a short rules message",
  "add a helper role called squad that can see every channel",
  "give the server a clean layout: info, chat, voice and staff",
];

function cleanText(s: string): string {
  return String(s || "")
    .replace(/<a?:[A-Za-z0-9_]+:\d+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function subOptions(cmd: DcCommand): { groups: DcOption[]; subs: DcOption[]; plain: DcOption[]; hasSubs: boolean } {
  const top = Array.isArray(cmd.options) ? cmd.options : [];
  const groups = top.filter((o) => o.type === TYPE_GROUP);
  const subs = top.filter((o) => o.type === TYPE_SUB);
  const plain = top.filter((o) => o.type >= 3);
  return { groups, subs, plain, hasSubs: groups.length > 0 || subs.length > 0 };
}

function defsFor(cmd: DcCommand, group: string, sub: string): DcOption[] {
  const top = Array.isArray(cmd.options) ? cmd.options : [];
  if (group) {
    const g = top.find((o) => o.type === TYPE_GROUP && o.name === group);
    const s = (g?.options || []).find((o) => o.type === TYPE_SUB && o.name === sub);
    return s?.options || [];
  }
  if (sub) {
    const s = top.find((o) => o.type === TYPE_SUB && o.name === sub);
    return s?.options || [];
  }
  return top.filter((o) => o.type >= 3);
}

function defaultPath(cmd: DcCommand): { group: string; sub: string } {
  const { groups, subs } = subOptions(cmd);
  if (groups.length) {
    const g = groups[0];
    const first = (g.options || []).find((o) => o.type === TYPE_SUB);
    return { group: g.name, sub: first?.name || "" };
  }
  if (subs.length) return { group: "", sub: subs[0].name };
  return { group: "", sub: "" };
}

function typeLabel(type: number): string {
  switch (type) {
    case 3:
      return "text";
    case 4:
      return "whole number";
    case 5:
      return "true / false";
    case 6:
      return "user";
    case 7:
      return "channel";
    case 8:
      return "role";
    case 9:
      return "user or role";
    case 10:
      return "number";
    case ATTACHMENT:
      return "file";
    default:
      return "option";
  }
}

/** Build the prefix-style argument string the bot parses: `group sub name: "value" ...` */
function buildArgs(defs: DcOption[], group: string, sub: string, vals: Record<string, string>): { args: string; missing: string[] } {
  const parts: string[] = [];
  if (group) parts.push(group);
  if (sub) parts.push(sub);
  const missing: string[] = [];
  for (const d of defs) {
    if (d.type === TYPE_SUB || d.type === TYPE_GROUP) continue;
    if (d.type === ATTACHMENT) {
      if (d.required) missing.push(d.name);
      continue;
    }
    const raw = vals[d.name];
    if (raw === undefined || raw === null || raw === "") {
      if (d.required) missing.push(d.name);
      continue;
    }
    let v = String(raw);
    if (d.type === 3) v = `"${v.replace(/"/g, "'")}"`;
    parts.push(`${d.name}: ${v}`);
  }
  return { args: parts.join(" "), missing };
}

export function DiscordPanel() {
  const [dc, setDc] = useState<any>(null);
  const [dcErr, setDcErr] = useState("");
  const [dcBusy, setDcBusy] = useState("");
  const [dcMsg, setDcMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [linkCode, setLinkCode] = useState<{ code: string; command: string; minutes: number } | null>(null);

  const [servers, setServers] = useState<DcServer[]>([]);
  const [serversErr, setServersErr] = useState("");
  const [serverId, setServerId] = useState("");
  const [channels, setChannels] = useState<DcChannel[]>([]);
  const [channelId, setChannelId] = useState("");
  const [channelsErr, setChannelsErr] = useState("");
  const [channelsBusy, setChannelsBusy] = useState(false);

  const [mode, setMode] = useState<"commands" | "agent">("commands");
  const [query, setQuery] = useState("");
  const [selectedName, setSelectedName] = useState("agent");
  const [group, setGroup] = useState("");
  const [sub, setSub] = useState("");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [runWhere, setRunWhere] = useState("");

  const [prompt, setPrompt] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentResult, setAgentResult] = useState<AgentResult | null>(null);
  const [agentWhere, setAgentWhere] = useState("");

  const channelBusyRef = useRef(false);

  const loadDiscord = useCallback(async () => {
    try {
      const d = await api("/api/discord");
      setDc(d);
      setDcErr("");
    } catch (e: any) {
      setDcErr(e.message || "could not load Discord");
    }
  }, []);

  const loadServers = useCallback(async () => {
    setServersErr("");
    try {
      const d = await api("/api/discord", { method: "POST", body: JSON.stringify({ action: "servers" }) });
      if (d.ok === false) {
        setServersErr(d.message || d.error || "could not load servers");
        setServers([]);
        return;
      }
      const list: DcServer[] = Array.isArray(d.servers) ? d.servers : [];
      setServers(list);
      setServerId((cur) => (cur && list.some((s) => s.id === cur) ? cur : list[0]?.id || ""));
    } catch (e: any) {
      setServersErr(e.message || "could not load servers");
    }
  }, []);

  const loadChannels = useCallback(async (sid: string) => {
    if (!sid) {
      setChannels([]);
      setChannelId("");
      return;
    }
    setChannelsBusy(true);
    setChannelsErr("");
    channelBusyRef.current = true;
    try {
      const d = await api("/api/discord", { method: "POST", body: JSON.stringify({ action: "channels", server: sid }) });
      if (d.ok === false) {
        setChannelsErr(d.message || d.error || "could not load channels");
        setChannels([]);
        setChannelId("");
        return;
      }
      const list: DcChannel[] = (Array.isArray(d.channels) ? d.channels : []).filter(
        (c: DcChannel) => c.type === "text" || c.type === "announcement"
      );
      setChannels(list);
      setChannelId((cur) => (cur && list.some((c) => c.id === cur) ? cur : list[0]?.id || ""));
    } catch (e: any) {
      setChannelsErr(e.message || "could not load channels");
      setChannels([]);
    } finally {
      setChannelsBusy(false);
      channelBusyRef.current = false;
    }
  }, []);

  useEffect(() => {
    void loadDiscord();
    const t = setInterval(() => {
      if (document.visibilityState !== "hidden") void loadDiscord();
    }, 30000);
    return () => clearInterval(t);
  }, [loadDiscord]);

  const linkedId = dc?.linked?.id || "";
  useEffect(() => {
    if (dc?.configured && linkedId) void loadServers();
    // Reload servers only when the linked account changes or the bot comes online.
  }, [dc?.configured, linkedId, dc?.bot?.online, loadServers]);

  useEffect(() => {
    if (!serverId) {
      setChannels([]);
      setChannelId("");
      return;
    }
    void loadChannels(serverId);
    setRunResult(null);
    setAgentResult(null);
  }, [serverId, loadChannels]);

  const cmd = useMemo(() => CATALOG.find((c) => c.name === selectedName) || CATALOG[0], [selectedName]);

  const meta = useMemo(() => (cmd ? subOptions(cmd) : { groups: [], subs: [], plain: [], hasSubs: false }), [cmd]);
  const pathDefs = useMemo(() => (cmd ? defsFor(cmd, group, sub) : []), [cmd, group, sub]);
  const built = useMemo(() => buildArgs(pathDefs, group, sub, vals), [pathDefs, group, sub, vals]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CATALOG;
    return CATALOG.filter((c) => c.name.includes(q) || c.description.toLowerCase().includes(q));
  }, [query]);

  function selectCommand(name: string) {
    const c = CATALOG.find((x) => x.name === name);
    if (!c) return;
    setSelectedName(name);
    const p = defaultPath(c);
    setGroup(p.group);
    setSub(p.sub);
    setVals({});
    setRunResult(null);
  }

  function pickGroup(g: string) {
    const gObj = meta.groups.find((x) => x.name === g);
    const firstSub = (gObj?.options || []).find((o) => o.type === TYPE_SUB);
    setGroup(g);
    setSub(firstSub?.name || "");
    setVals({});
    setRunResult(null);
  }

  function setVal(name: string, value: string) {
    setVals((v) => ({ ...v, [name]: value }));
  }

  const selectedServer = servers.find((s) => s.id === serverId);
  const selectedChannel = channels.find((c) => c.id === channelId);
  const subChoices = group
    ? meta.groups.find((g) => g.name === group)?.options?.filter((o) => o.type === TYPE_SUB) || []
    : meta.subs;

  const canRun = Boolean(serverId && channelId && cmd && !running && built.missing.length === 0);

  async function runCommand() {
    if (!cmd || !canRun) return;
    setRunning(true);
    setRunResult(null);
    setRunWhere(`/${cmd.name} in #${selectedChannel?.name || "channel"}`);
    try {
      const d = await api("/api/discord", {
        method: "POST",
        body: JSON.stringify({
          action: "run_command",
          server: serverId,
          channel: channelId,
          command: cmd.name,
          args: built.args,
        }),
      });
      setRunResult({ ...d, ok: d.ok !== false });
    } catch (e: any) {
      setRunResult({ ok: false, message: e.message || "command failed" });
    } finally {
      setRunning(false);
    }
  }

  async function runAgent() {
    const p = prompt.trim();
    if (!p || !serverId || agentBusy) return;
    setAgentBusy(true);
    setAgentResult(null);
    setAgentWhere(selectedChannel ? `#${selectedChannel.name}` : (selectedServer?.name || "server"));
    try {
      const d = await api("/api/discord", {
        method: "POST",
        body: JSON.stringify({ action: "agent", server: serverId, channel: channelId || undefined, prompt: p }),
      });
      setAgentResult({ ...d, ok: d.ok !== false });
    } catch (e: any) {
      setAgentResult({ ok: false, message: e.message || "the agent could not finish" });
    } finally {
      setAgentBusy(false);
    }
  }

  async function dcAct(action: string) {
    if (dcBusy) return;
    setDcBusy(action);
    setDcErr("");
    setDcMsg(null);
    try {
      if (action === "unlink") {
        await api("/api/discord", { method: "POST", body: JSON.stringify({ action: "unlink" }) });
        setLinkCode(null);
        setServers([]);
        setServerId("");
        setChannels([]);
        setChannelId("");
        setDcMsg({ ok: true, text: "Discord disconnected." });
        await loadDiscord();
        return;
      }
      const d = await api("/api/discord", { method: "POST", body: JSON.stringify({ action }) });
      if (action === "code") {
        setLinkCode({ code: d.code, command: d.command, minutes: Number(d.minutes) || 15 });
        setDcMsg({ ok: true, text: "Code made. Run this command in Discord within 15 minutes." });
      }
      await loadDiscord();
    } catch (e: any) {
      setDcErr(e.message || "discord action failed");
    } finally {
      setDcBusy("");
    }
  }

  async function copyLink() {
    if (!linkCode) return;
    const ok = await copyToClipboard(linkCode.command);
    setDcMsg({ ok, text: ok ? "Copied the /link command." : "Could not copy. Select the code and copy it by hand." });
  }

  const configured = Boolean(dc?.configured);
  const linked = dc?.linked || null;

  return (
    <div className="page">
      <div className="page-inner dc-panel">
        <h2>Discord</h2>
        <p className="page-lead">
          Pick a server and a channel, then run any Chromed bot command as your linked Discord account. Or tell the agent what to change in plain words. Commands respect your Discord permissions and the bot&apos;s per-server toggles.
        </p>

        {!dc && !dcErr && <div className="dc-card"><p className="dc-desc">loading Discord…</p></div>}

        {dcErr && (
          <div className="dc-result err" style={{ marginTop: 14 }}>
            <Icon name="alert" size={13} /> {dcErr}
          </div>
        )}

        {dc && !configured && (
          <div className="dc-card">
            <h3>
              <Icon name="hash" size={18} /> Discord bot bridge is not set up yet
            </h3>
            <p className="dc-desc">
              On Vercel add <code>DISCORD_BOT_URL</code> (the bot&apos;s public base URL, where <code>/stats</code> answers) and <code>DISCORD_BRIDGE_SECRET</code>.
              On the bot host add the same <code>DISCORD_BRIDGE_SECRET</code> and <code>CHROMED_WEB_URL</code> set to <code>https://chrom.ing.wales</code>, then restart the bot.
            </p>
          </div>
        )}

        {dc && configured && !linked && (
          <div className="dc-card">
            <h3>
              <Icon name="hash" size={18} /> Link your Discord account
            </h3>
            <p className="dc-desc">
              Make a link code, then run the <code>/link</code> command with it in any server or in a DM with the Chromed bot. That account becomes the one that runs commands here.
            </p>
            <div className="dc-bar">
              <button type="button" className="btn pri" onClick={() => dcAct("code")} disabled={Boolean(dcBusy)}>
                <Icon name="hash" size={15} /> {dcBusy === "code" ? "making code…" : linkCode ? "make a new code" : "connect Discord"}
              </button>
            </div>
            {linkCode && (
              <>
                <code className="dc-code">{linkCode.command}</code>
                <div className="dc-bar">
                  <button type="button" className="btn sm" onClick={() => void copyLink()}>
                    <Icon name="copy" size={13} /> copy command
                  </button>
                  <span className="dc-hint">works for {linkCode.minutes} minutes</span>
                </div>
              </>
            )}
          </div>
        )}

        {dc && configured && linked && (
          <>
            <div className="dc-card">
              <div className="dc-identity">
                {linked.avatar ? <img src={linked.avatar} alt="" /> : <span className="music-dock-ico"><Icon name="hash" size={15} /></span>}
                <div className="grow">
                  <b>@{linked.username}</b>
                  <small>
                    linked{linked.globalName ? ` · ${linked.globalName}` : ""} · bot:{" "}
                    {dc.bot?.online ? (
                      <>
                        online as {dc.bot.username || dc.bot.name || "bot"}
                        {dc.bot.servers != null ? ` · ${dc.bot.servers} server(s)` : ""}
                      </>
                    ) : (
                      <span className="err">{dc.bot?.error || "offline"}</span>
                    )}
                  </small>
                </div>
                <button type="button" className="btn sm" onClick={() => dcAct("code")} disabled={Boolean(dcBusy)}>
                  <Icon name="refresh" size={13} /> relink
                </button>
                <button type="button" className="btn sm" onClick={() => dcAct("unlink")} disabled={Boolean(dcBusy)}>
                  <Icon name="x" size={13} /> disconnect
                </button>
              </div>
              {linkCode && (
                <>
                  <code className="dc-code">{linkCode.command}</code>
                  <div className="dc-bar">
                    <button type="button" className="btn sm" onClick={() => void copyLink()}>
                      <Icon name="copy" size={13} /> copy command
                    </button>
                    <span className="dc-hint">works for {linkCode.minutes} minutes</span>
                  </div>
                </>
              )}
              {dcMsg && (
                <p className={dcMsg.ok ? "" : "err"} style={{ marginTop: 10, fontSize: 12.5 }}>
                  <Icon name={dcMsg.ok ? "check" : "alert"} size={13} /> {dcMsg.text}
                </p>
              )}

              <div className="dc-selects">
                <div className="dc-field">
                  <label>server</label>
                  <select className="dc-select" value={serverId} onChange={(e) => setServerId(e.target.value)} aria-label="Server">
                    {servers.length === 0 && <option value="">no servers found</option>}
                    {servers.map((sv) => (
                      <option key={sv.id} value={sv.id}>
                        {sv.name}{sv.admin ? " · admin" : ""}{sv.members != null ? ` · ${sv.members} members` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="dc-field">
                  <label>channel</label>
                  <select
                    className="dc-select"
                    value={channelId}
                    onChange={(e) => {
                      setChannelId(e.target.value);
                      setRunResult(null);
                      setAgentResult(null);
                    }}
                    disabled={channelsBusy || channels.length === 0}
                    aria-label="Channel"
                  >
                    {channelsBusy && <option value="">loading channels…</option>}
                    {!channelsBusy && channels.length === 0 && <option value="">no text channels</option>}
                    {channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        #{ch.name}{ch.category ? ` · ${ch.category}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="dc-bar">
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    void loadServers();
                    if (serverId) void loadChannels(serverId);
                  }}
                >
                  <Icon name="refresh" size={13} /> refresh servers and channels
                </button>
                {selectedServer && (
                  <span className="dc-hint">
                    {selectedServer.name}{selectedServer.admin ? " · you are admin here" : " · you are a member here"}
                  </span>
                )}
                {!selectedServer?.admin && selectedServer && (
                  <span className="dc-hint">agent changes need Administrator or a role verified with /agent verify.</span>
                )}
              </div>
              {serversErr && <p className="err" style={{ marginTop: 8, fontSize: 12.5 }}><Icon name="alert" size={13} /> {serversErr}</p>}
              {channelsErr && <p className="err" style={{ marginTop: 8, fontSize: 12.5 }}><Icon name="alert" size={13} /> {channelsErr}</p>}
              {servers.length === 0 && !serversErr && (
                <p className="dc-hint" style={{ marginTop: 8 }}>
                  No servers shared with the bot yet. Add the bot to a server, then refresh.
                </p>
              )}
            </div>

            <div className="dc-tabs" role="tablist" aria-label="Discord mode">
              <button type="button" role="tab" aria-selected={mode === "commands"} className={mode === "commands" ? "on" : ""} onClick={() => setMode("commands")}>
                <Icon name="command" size={14} /> bot commands <span style={{ opacity: 0.65 }}>{CATALOG.length}</span>
              </button>
              <button type="button" role="tab" aria-selected={mode === "agent"} className={mode === "agent" ? "on" : ""} onClick={() => setMode("agent")}>
                <Icon name="sparkles" size={14} /> agent
              </button>
            </div>

            {mode === "commands" && cmd && (
              <div className="dc-card">
                <div className="dc-bar" style={{ marginTop: 0 }}>
                  <input
                    className="dc-input"
                    style={{ flex: 1, minWidth: 180 }}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`search ${CATALOG.length} bot commands…`}
                    aria-label="Search bot commands"
                  />
                </div>
                <div className="dc-cmd-wrap">
                  <div className="dc-cmd-list" role="listbox" aria-label="Bot commands">
                    {filtered.length === 0 && <p className="dc-hint" style={{ padding: 8 }}>No command matches that search.</p>}
                    {filtered.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        role="option"
                        aria-selected={c.name === cmd.name}
                        className={`dc-cmd-item ${c.name === cmd.name ? "on" : ""}`}
                        onClick={() => selectCommand(c.name)}
                        title={c.description}
                      >
                        <code>/{c.name}</code>
                        <span>{c.description}</span>
                      </button>
                    ))}
                  </div>

                  <div className="dc-cmd-detail">
                    <h4>
                      /{cmd.name}
                      {cmd.default_member_permissions === "0" ? <span className="tag">admins only</span> : null}
                      {cmd.default_member_permissions && cmd.default_member_permissions !== "0" ? <span className="tag">needs permissions</span> : null}
                    </h4>
                    <p>{cmd.description}</p>

                    {meta.hasSubs && (
                      <div className="dc-opts" style={{ marginTop: 12 }}>
                        {meta.groups.length > 0 && (
                          <div className="dc-opt">
                            <label>group</label>
                            <select className="dc-select" value={group} onChange={(e) => pickGroup(e.target.value)} aria-label="Command group">
                              {meta.groups.map((g) => (
                                <option key={g.name} value={g.name}>{g.name}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div className="dc-opt">
                          <label>subcommand</label>
                          <select
                            className="dc-select"
                            value={sub}
                            onChange={(e) => {
                              setSub(e.target.value);
                              setVals({});
                              setRunResult(null);
                            }}
                            aria-label="Subcommand"
                          >
                            {subChoices.map((s) => (
                              <option key={s.name} value={s.name}>{s.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                    {meta.hasSubs && subChoices.find((s) => s.name === sub)?.description && (
                      <p style={{ marginTop: 8 }}>{subChoices.find((s) => s.name === sub)?.description}</p>
                    )}

                    {pathDefs.length > 0 && (
                      <div className="dc-opts">
                        {pathDefs.map((d) => {
                          const val = vals[d.name] ?? "";
                          const wide = d.type === 3 && ["message", "content", "text", "prompt", "description", "topic", "reason", "query", "args"].includes(d.name);
                          return (
                            <div className={`dc-opt ${wide ? "wide" : ""}`} key={d.name}>
                              <label>
                                {d.name}
                                {d.required ? <b>*</b> : null} <em>{typeLabel(d.type)}</em>
                                {d.type === 3 && d.max_length ? <em>max {d.max_length}</em> : null}
                              </label>
                              {d.type === 7 && channels.length > 0 ? (
                                <select className="dc-select" value={val} onChange={(e) => setVal(d.name, e.target.value)} aria-label={d.name}>
                                  <option value="">{d.required ? "pick a channel" : "— none —"}</option>
                                  {channels.map((ch) => (
                                    <option key={ch.id} value={ch.id}>#{ch.name}</option>
                                  ))}
                                </select>
                              ) : d.choices && d.choices.length > 0 ? (
                                <select className="dc-select" value={val} onChange={(e) => setVal(d.name, e.target.value)} aria-label={d.name}>
                                  <option value="">{d.required ? "pick one" : "— none —"}</option>
                                  {d.choices.map((ch) => (
                                    <option key={String(ch.value)} value={String(ch.value)}>{ch.name}</option>
                                  ))}
                                </select>
                              ) : d.type === 5 ? (
                                <select className="dc-select" value={val} onChange={(e) => setVal(d.name, e.target.value)} aria-label={d.name}>
                                  <option value="">{d.required ? "pick true or false" : "— unset —"}</option>
                                  <option value="true">true</option>
                                  <option value="false">false</option>
                                </select>
                              ) : d.type === ATTACHMENT ? (
                                <span className="dc-hint">File uploads only work in Discord for this option.</span>
                              ) : d.type === 4 || d.type === 10 ? (
                                <input
                                  className="dc-input"
                                  type="number"
                                  step={d.type === 4 ? 1 : "any"}
                                  min={d.min_value}
                                  max={d.max_value}
                                  value={val}
                                  onChange={(e) => setVal(d.name, e.target.value)}
                                  placeholder={d.required ? "required" : "optional"}
                                  aria-label={d.name}
                                />
                              ) : wide ? (
                                <textarea
                                  className="dc-textarea"
                                  style={{ minHeight: 64 }}
                                  value={val}
                                  maxLength={d.max_length}
                                  onChange={(e) => setVal(d.name, e.target.value)}
                                  placeholder={d.required ? "required" : "optional"}
                                  aria-label={d.name}
                                />
                              ) : (
                                <input
                                  className="dc-input"
                                  value={val}
                                  maxLength={d.max_length}
                                  onChange={(e) => setVal(d.name, e.target.value)}
                                  placeholder={
                                    d.type === 6 ? "username, mention or id" :
                                    d.type === 7 ? "channel name, #channel or id" :
                                    d.type === 8 ? "role name, mention or id" :
                                    d.type === 9 ? "user or role" :
                                    d.required ? "required" : "optional"
                                  }
                                  aria-label={d.name}
                                />
                              )}
                              {d.description && <small>{d.description}</small>}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="dc-run-row">
                      <button type="button" className="btn pri" onClick={() => void runCommand()} disabled={!canRun}>
                        <Icon name={running ? "clock" : "play"} size={15} /> {running ? "running…" : "run in Discord"}
                      </button>
                      <span className="dc-hint">
                        {!serverId
                          ? "pick a server first"
                          : !channelId
                          ? "pick a channel first"
                          : built.missing.length > 0
                          ? `fill in: ${built.missing.join(", ")}`
                          : `runs /${cmd.name} as @${linked.username} in #${selectedChannel?.name || "channel"}`}
                      </span>
                    </div>

                    {runResult && (
                      <div className={`dc-result ${runResult.ok ? "ok" : "err"}`}>
                        <div className="dc-result-hd">
                          <Icon name={runResult.ok ? "check" : "alert"} size={12} />
                          {runResult.ok ? "ran" : "did not run"} · {runWhere}
                          {runResult.url && <a href={runResult.url} target="_blank" rel="noreferrer">open in Discord</a>}
                        </div>
                        {cleanText(runResult.message || runResult.error || (runResult.replies || []).join("\n\n") || (runResult.ok ? "done." : "something went wrong."))}
                      </div>
                    )}
                    <p className="dc-note">
                      The bot posts its reply in the selected channel, so everyone there sees the result. Ephemeral slash replies show publicly when a command is run this way.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {mode === "agent" && (
              <div className="dc-card">
                <h3>
                  <Icon name="sparkles" size={18} /> tell the agent what to change
                </h3>
                <p className="dc-desc">
                  Say it like you would in chat. The agent runs in <b>{selectedServer?.name || "the selected server"}</b>
                  {selectedChannel ? <> and uses <b>#{selectedChannel.name}</b> as its default channel</> : null}. It can create, edit and sort channels and roles, set permissions, post messages, make invites and more. Changes show in Discord, and you can undo the last run with <code>/agent undo</code>.
                </p>
                <div style={{ marginTop: 12 }}>
                  <textarea
                    className="dc-textarea"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g. create 41 chattable channels"
                    maxLength={2000}
                    aria-label="Agent prompt"
                  />
                </div>
                <div className="dc-chips">
                  {AGENT_SAMPLES.map((p) => (
                    <button key={p} type="button" className="dc-chip" onClick={() => setPrompt(p)} disabled={agentBusy}>
                      {p}
                    </button>
                  ))}
                </div>
                <div className="dc-run-row">
                  <button type="button" className="btn pri" onClick={() => void runAgent()} disabled={!serverId || !prompt.trim() || agentBusy}>
                    <Icon name={agentBusy ? "clock" : "sparkles"} size={15} /> {agentBusy ? "agent is working…" : "run agent"}
                  </button>
                  <span className="dc-hint">
                    {!serverId
                      ? "pick a server first"
                      : agentBusy
                      ? `chromed is working on ${selectedServer?.name || "the server"}… this can take up to a minute`
                      : "runs as your linked account · needs admin, owner, or an agent-verified role"}
                  </span>
                </div>

                {agentResult && (
                  <div className={`dc-result ${agentResult.ok ? "ok" : "err"}`}>
                    <div className="dc-result-hd">
                      <Icon name={agentResult.ok ? "check" : "alert"} size={12} />
                      {agentResult.ok ? "agent finished" : "agent did not run"} · {agentWhere}
                    </div>
                    {cleanText(agentResult.text || agentResult.message || "nothing changed.")}
                    {Array.isArray(agentResult.actions) && agentResult.actions.length > 0 && (
                      <div className="dc-actions">
                        {agentResult.actions.map((a, i) => (
                          <span key={`${a}-${i}`}>{a}</span>
                        ))}
                      </div>
                    )}
                    {agentResult.ok && (agentResult.undo || 0) > 0 && (
                      <p className="dc-note" style={{ marginTop: 10 }}>
                        {agentResult.undo} change{agentResult.undo === 1 ? "" : "s"} can be undone. Run <code>/agent undo</code> in Discord, or send &quot;undo what I said&quot; to the agent here.
                      </p>
                    )}
                  </div>
                )}
                {agentBusy && (
                  <p className="dc-note">
                    Running in {selectedServer?.name || "the server"}… keep this tab open. Long jobs can take up to a minute; if the page says it timed out, check the server before running it again.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
