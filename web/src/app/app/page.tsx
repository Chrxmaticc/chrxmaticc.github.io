"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MODE_LIST, MODEL_LIST } from "@/lib/personality";
import { EFFORT_LIST, DEFAULT_EFFORT, type EffortKey } from "@/lib/effort";
import { BotSigil, ChromedMark, Icon, type IconName } from "../icons";
import {
  DEFAULT_APPEARANCE,
  SLASH,
  STRATEGY_OPTIONS,
  TOOL_LABELS,
  api,
  copyToClipboard,
  type Attachment,
  type Bot,
  type ChatMsg,
  type Step,
  type Strategy,
  type SubResult,
  type Tab,
} from "./shared";
import { MessageView, Pick, TeamPanel } from "./message-view";
import {
  ActivityPanel,
  ApprovalsPanel,
  BotsPanel,
  EmailPanel,
  GithubPanel,
  MemoryPanel,
  StatusStrip,
} from "./admin-panels";
import { AppsPanel, SettingsPanel2 } from "./settings-extra";
import { SavedChats, lastAskFrom, useSavedChats } from "./saved-chats";

export default function AppPage() {
  const [status, setStatus] = useState<any>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [tab, setTab] = useState<Tab>("chat");
  const [sideOpen, setSideOpen] = useState(false);

  const [bots, setBots] = useState<Bot[]>([]);
  const [toolNames, setToolNames] = useState<string[]>(Object.keys(TOOL_LABELS));
  const [activeBot, setActiveBot] = useState<string>("");
  const [pendingCount, setPendingCount] = useState(0);

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [strategy, setStrategy] = useState<Strategy>("single");
  const [modeOverride, setModeOverride] = useState("");
  const [modelOverride, setModelOverride] = useState("");
  const [effort, setEffort] = useState<EffortKey>(DEFAULT_EFFORT);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [toast, setToast] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [dismissPalette, setDismissPalette] = useState(false);
  const [lastAsk, setLastAsk] = useState<{ display: string; wire: string; files?: string[] } | null>(null);

  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    try {
      const v = localStorage.getItem("chromed.effort");
      if (EFFORT_LIST.some((e) => e.key === v)) setEffort(v as EffortKey);
    } catch {}
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await api("/api/status");
      setStatus(s);
      return s;
    } catch {
      setStatus({ locked: true });
      return null;
    }
  }, []);

  const refreshBots = useCallback(async () => {
    try {
      const d = await api("/api/bots");
      setBots(d.bots || []);
      setToolNames(d.toolNames || []);
      setActiveBot(d.activeBot || "");
    } catch {}
  }, []);

  const refreshPending = useCallback(async () => {
    try {
      const d = await api("/api/approvals");
      setPendingCount((d.approvals || []).length);
    } catch {}
  }, []);

  useEffect(() => {
    refreshStatus().then((s) => {
      if (s && !s.locked) {
        refreshBots();
        refreshPending();
      }
    });
  }, [refreshStatus, refreshBots, refreshPending]);

  useEffect(() => {
    if (!status || status.locked) return;
    const t = setInterval(() => {
      refreshPending();
    }, 25000);
    return () => clearInterval(t);
  }, [status, refreshPending]);

  const bot = useMemo(() => bots.find((b) => b.id === activeBot) || bots[0] || null, [bots, activeBot]);
  const enabledBots = useMemo(() => bots.filter((b) => b.enabled !== false), [bots]);

  const openSavedMessages = useCallback((list: ChatMsg[]) => {
    abortRef.current?.abort();
    setMessages(list);
    setLastAsk(lastAskFrom(list));
    setBusy(false);
  }, []);
  const saved = useSavedChats({
    enabled: Boolean(status && !status.locked),
    messages,
    busy,
    botId: bot?.id,
    botName: bot?.name,
    onOpen: openSavedMessages,
  });

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  }, []);

  // Read ?tab= and the Spotify login result once, then clean the URL.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    const tabs: Tab[] = ["chat", "team", "bots", "approvals", "activity", "github", "email", "apps", "memory", "settings"];
    if (t && tabs.includes(t as Tab)) setTab(t as Tab);
    const s = sp.get("spotify");
    if (s === "connected") notify("Spotify connected");
    else if (s === "denied") notify("Spotify connection was cancelled");
    else if (s === "not_setup") notify("Spotify is not set up on the server yet");
    else if (s === "error") notify("Spotify connection failed — try again");
    if (t || s) window.history.replaceState({}, "", "/app");
  }, [notify]);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(200, Math.max(28, el.scrollHeight)) + "px";
  }, [input, tab, status]);

  useEffect(() => {
    if (!busy) {
      setElapsed(0);
      return;
    }
    const t0 = Date.now();
    const iv = setInterval(() => setElapsed((Date.now() - t0) / 1000), 100);
    return () => clearInterval(iv);
  }, [busy]);

  useEffect(() => {
    if (atBottom) chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, atBottom]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setTab("chat");
        setSideOpen(false);
        setTimeout(() => taRef.current?.focus(), 30);
        return;
      }
      if (e.key === "Escape") {
        if (showHelp) {
          setShowHelp(false);
          return;
        }
        if (busy) stop();
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (e.key === "/" && !typing && tab === "chat" && !busy) {
        e.preventDefault();
        taRef.current?.focus();
        setInput("/");
        setDismissPalette(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, showHelp, stop, tab]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr("");
    try {
      await api("/api/login", {
        method: "POST",
        body: JSON.stringify({ action: authMode, email, password, name, ...(authMode === "signup" ? { key: accessKey } : {}) }),
      });
      setPassword("");
      setAccessKey("");
      const s = await refreshStatus();
      if (s && !s.locked) {
        refreshBots();
        refreshPending();
      }
    } catch (err: any) {
      setLoginErr(err.message || "account request failed");
    }
  }

  async function logout() {
    await api("/api/login", { method: "DELETE" }).catch(() => {});
    clearChatState();
    saved.reset();
    setBots([]);
    setActiveBot("");
    await refreshStatus();
  }

  function clearChatState() {
    abortRef.current?.abort();
    setMessages([]);
    setInput("");
    setAttachments([]);
    setLastAsk(null);
    setDismissPalette(false);
    setAtBottom(true);
    setBusy(false);
    setShowHelp(false);
  }

  function newChat() {
    clearChatState();
    saved.reset();
    setTab("chat");
    setSideOpen(false);
    if (bot) {
      api("/api/bots", { method: "PATCH", body: JSON.stringify({ id: bot.id, action: "clearHistory" }) }).catch(() => {});
    }
    setTimeout(() => taRef.current?.focus(), 30);
  }

  function clearMessages() {
    abortRef.current?.abort();
    setMessages([]);
    setLastAsk(null);
    setBusy(false);
    saved.reset();
    notify("chat cleared");
    setTimeout(() => taRef.current?.focus(), 30);
  }

  async function pickBot(id: string) {
    setActiveBot(id);
    abortRef.current?.abort();
    setBusy(false);
    setTab("chat");
    setSideOpen(false);
    api("/api/bots", { method: "PATCH", body: JSON.stringify({ activeBot: id }) }).catch(() => {});
    const hit = saved.latestForBot(id);
    if (hit) await saved.open(hit.id);
    else {
      setMessages([]);
      setLastAsk(null);
      saved.reset();
    }
    setTimeout(() => taRef.current?.focus(), 30);
  }

  function switchBotSilently(id: string) {
    setActiveBot(id);
    api("/api/bots", { method: "PATCH", body: JSON.stringify({ activeBot: id }) }).catch(() => {});
  }

  // ── chatbox helpers ────────────────────────────────────

  const slashMatches = useMemo(() => {
    if (dismissPalette) return [];
    const m = input.match(/^\/([a-zA-Z]*)$/);
    if (!m) return [];
    const q = m[1].toLowerCase();
    return SLASH.filter((s) => s.cmd.slice(1).startsWith(q));
  }, [input, dismissPalette]);


  const mentionMatches = useMemo(() => {
    if (dismissPalette) return [];
    const m = input.match(/(?:^|\s)@([\w-]*)$/);
    if (!m) return [];
    const q = m[1].toLowerCase();
    return bots.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 6);
  }, [input, dismissPalette, bots]);

  const paletteOpen = slashMatches.length > 0 || (mentionMatches.length > 0 && !input.startsWith("/"));

  function pickMention(name: string) {
    setInput((cur) => cur.replace(/@([\w-]*)$/, `@${name} `));
    const hit = bots.find((b) => b.name === name);
    if (hit && hit.id !== activeBot) switchBotSilently(hit.id);
    setDismissPalette(false);
    taRef.current?.focus();
  }

  async function ask(opts: { display: string; wire: string; files?: string[]; addUser?: boolean; replaceLast?: boolean; strategy?: Strategy }) {
    const strat = opts.strategy || strategy;
    if (busy) return;
    if (!bots.length) {
      setTab("bots");
      notify("make a bot first");
      return;
    }
    if (strat !== "single" && enabledBots.length === 0) {
      setTab("bots");
      notify("turn on at least one bot first");
      return;
    }
    setBusy(true);
    setLastAsk({ display: opts.display, wire: opts.wire, files: opts.files });
    const userMsg: ChatMsg = { kind: "user", text: opts.display, files: opts.files };
    const pendingMsg: ChatMsg = {
      kind: strat === "single" ? "bot" : "team",
      text: "",
      pending: true,
      ...(strat === "single" && bot ? { botName: bot.name, botId: bot.id } : {}),
    };
    setMessages((m) => {
      if (opts.replaceLast) return [...m.slice(0, -1), pendingMsg];
      if (opts.addUser === false) return [...m, pendingMsg];
      return [...m, userMsg, pendingMsg];
    });
    setAtBottom(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (strat === "single") {
        if (!bot) throw new Error("no bot selected");
        const res = await fetch("/api/chat", {
          method: "POST",
          signal: controller.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            botId: bot.id,
            prompt: opts.wire,
            stream: true,
            history: (opts.addUser === false ? messages.filter((m) => !m.pending && (m.kind === "user" || m.kind === "bot") && m.text).slice(0, -2) : messages.filter((m) => !m.pending && (m.kind === "user" || m.kind === "bot") && m.text)).slice(-16).map((m) => ({ kind: m.kind, text: m.text.slice(0, 6000) })),
            ...(modeOverride ? { mode: modeOverride } : {}),
            ...(modelOverride ? { model: modelOverride } : {}),
            effort,
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || `http ${res.status}`);
        }
        if (!res.body) throw new Error("no stream from server");
        // Read server-sent events: live thinking, live text, live tool calls.
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let acc = "";
        let think = "";
        let steps: Step[] = [];
        let finalMsg: ChatMsg | null = null;
        const patch = (fn: (m: ChatMsg) => ChatMsg) =>
          setMessages((m) => {
            if (!m.length) return m;
            const last = m[m.length - 1];
            return [...m.slice(0, -1), fn(last)];
          });
        const handleEv = (ev: any) => {
          if (ev.type === "thinking") {
            const d = String(ev.delta || "");
            if (!d) return;
            think += d;
            patch((m) => ({ ...m, thinking: think }));
          } else if (ev.type === "text") {
            const d = String(ev.delta || "");
            if (!d) return;
            acc += d;
            patch((m) => ({ ...m, text: acc }));
          } else if (ev.type === "reset") {
            // A provider failed mid-stream: drop its partial text before the next model starts.
            acc = "";
            think = "";
            steps = [];
            patch((m) => ({ ...m, text: "", thinking: "", steps: [] }));
          } else if (ev.type === "tool") {
            steps = [...steps, { tool: String(ev.tool || "tool"), args: String(ev.args || ""), result: "" }];
            patch((m) => ({ ...m, steps: [...steps] }));
          } else if (ev.type === "result") {
            const idx = typeof ev.index === "number" ? ev.index : steps.length - 1;
            if (steps[idx]) steps = steps.map((s, i) => (i === idx ? { ...s, result: String(ev.result ?? "") } : s));
            patch((m) => ({ ...m, steps: [...steps] }));
          } else if (ev.type === "done") {
            finalMsg = {
              kind: "bot",
              text: String(ev.reply || acc || ""),
              botName: ev.bot?.name || bot.name,
              botId: ev.bot?.id || bot.id,
              prompt: opts.wire,
              model: ev.model,
              steps: Array.isArray(ev.steps) ? ev.steps : steps,
              images: ev.images,
              thinking: String(ev.thinking || think || "") || undefined,
            };
          } else if (ev.type === "error") {
            throw new Error(String(ev.message || "chat failed"));
          }
        };
        const eat = (chunk: string) => {
          buf += chunk;
          let nl: number;
          while ((nl = buf.indexOf("\n\n")) >= 0) {
            const block = buf.slice(0, nl);
            buf = buf.slice(nl + 2);
            const line = block.split("\n").find((l) => l.startsWith("data:"));
            if (!line) continue;
            try {
              handleEv(JSON.parse(line.slice(5).trim()));
            } catch (e: any) {
              if (e instanceof SyntaxError) continue;
              throw e;
            }
          }
        };
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          eat(dec.decode(value, { stream: true }));
        }
        eat(dec.decode());
        // A final data: line can arrive without the trailing blank line.
        const tail = buf.split("\n").find((l) => l.startsWith("data:"));
        if (tail) {
          try {
            handleEv(JSON.parse(tail.slice(5).trim()));
          } catch {}
        }
        if (!finalMsg) {
          if (acc.trim() || steps.length) {
            finalMsg = {
              kind: "bot",
              text: acc.trim()
                ? `${acc.trim()}\n\n*(stream ended early — hit retry to finish)*`
                : "the stream ended early — hit retry to try again.",
              botName: bot.name,
              botId: bot.id,
              prompt: opts.wire,
              steps,
              thinking: think || undefined,
              error: !acc.trim(),
            };
          } else {
            throw new Error("the stream ended early — try again");
          }
        }
        const doneMsg = finalMsg;
        setMessages((m) => [...m.slice(0, -1), doneMsg]);
      } else {
        const r = await api("/api/team/run", { method: "POST", signal: controller.signal, body: JSON.stringify({ prompt: opts.wire, strategy: strat === "team" ? "team" : "parallel" }) });
        if (strat === "team") {
          const plan: any[] = r.plan || [];
          const results: SubResult[] = (r.results || []).map((x: any) => ({ ...x, task: plan.find((p) => p.botId === x.botId)?.task }));
          setMessages((m) => [...m.slice(0, -1), { kind: "team", text: r.final, results, prompt: opts.wire }]);
        } else {
          setMessages((m) => [...m.slice(0, -1), { kind: "team", text: "", results: r.results || [], prompt: opts.wire }]);
        }
      }
      refreshBots();
      refreshPending();
      refreshStatus();
    } catch (err: any) {
      const aborted = err?.name === "AbortError" || /abort/i.test(String(err?.message || ""));
      if (aborted) {
        setMessages((m) => [...m.slice(0, -1), { kind: strat === "single" ? "bot" : "team", text: "stopped.", botName: bot?.name }]);
      } else {
        setMessages((m) => [...m.slice(0, -1), { kind: "bot", text: `it broke — ${err?.message || "request failed"}`, botName: bot?.name, error: true }]);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function regenerate() {
    if (!lastAsk || busy) return;
    ask({ ...lastAsk, addUser: false, replaceLast: true });
  }

  /** Runs a slash command. Returns true when the input was consumed. */
  function runSlash(raw: string, force = false): boolean {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("/")) return false;
    const m = trimmed.match(/^\/([a-zA-Z]+)(?:\s+([\s\S]*))?$/);
    if (!m) return false;
    const cmd = "/" + m[1].toLowerCase();
    const args = (m[2] || "").trim();
    const def = SLASH.find((s) => s.cmd === cmd);
    if (!def) return false;
    if (cmd === "/new") {
      newChat();
      return true;
    }
    if (cmd === "/clear") {
      clearMessages();
      return true;
    }
    if (cmd === "/help") {
      setInput("");
      setShowHelp(true);
      return true;
    }
    if (!args) {
      if (force) return false;
      setInput(cmd + " ");
      setDismissPalette(false);
      taRef.current?.focus();
      return true;
    }
    if (cmd === "/mode") {
      const hit = MODE_LIST.find((x) => x.key === args.toLowerCase());
      if (!hit) {
        notify(`unknown mode. try: ${MODE_LIST.map((x) => x.key).join(", ")}`);
        return true;
      }
      setModeOverride(hit.key);
      setInput("");
      notify(`mode override: ${hit.label}`);
      return true;
    }
    if (cmd === "/model") {
      const mm = args.toLowerCase();
      if (mm === "default") {
        setModelOverride("");
        setInput("");
        notify("model override cleared");
        return true;
      }
      const hit = MODEL_LIST.find((x) => x.key === mm);
      if (!hit) {
        notify(`unknown model. try: auto, ${MODEL_LIST.map((x) => x.key).join(", ")}`);
        return true;
      }
      setModelOverride(hit.key);
      setInput("");
      notify(`model override: ${hit.label}`);
      return true;
    }
    let prompt = args;
    let nextStrategy: Strategy = strategy;
    if (cmd === "/image") prompt = `generate an image of: ${args}`;
    else if (cmd === "/search") prompt = `search the web for: ${args}`;
    else if (cmd === "/repo") prompt = `look at my connected github repo and do this: ${args}`;
    else if (cmd === "/terminal") prompt = `run this in the terminal with the run_terminal tool and show me the output:\n${args}`;
    else if (cmd === "/music") prompt = `use the spotify tool to do this: ${args}`;
    else if (cmd === "/team") nextStrategy = "team";
    else if (cmd === "/parallel") nextStrategy = "parallel";
    setInput("");
    setAttachments([]);
    setDismissPalette(false);
    ask({ display: trimmed, wire: prompt, addUser: true, strategy: nextStrategy });
    return true;
  }

  function pickEffort(k: EffortKey) {
    setEffort(k);
    try { localStorage.setItem("chromed.effort", k); } catch {}
  }

  function send(textOverride?: string) {
    if (busy) return;
    if (textOverride === undefined) {
      const raw = input.trim();
      if (!raw) return;
      if (raw.startsWith("/") && runSlash(raw)) return;
      const attachBlock = attachments.length
        ? "\n\n--- attached files ---\n" + attachments.map((a) => `### ${a.name}\n${a.text}`).join("\n\n")
        : "";
      const wire = raw + attachBlock;
      if (wire.length > 30000) {
        notify("too long. keep prompt + files under 30,000 characters.");
        return;
      }
      const files = attachments.map((a) => a.name);
      setInput("");
      setAttachments([]);
      setDismissPalette(false);
      ask({ display: raw, wire, files: files.length ? files : undefined, addUser: true });
      return;
    }
    const raw = textOverride.trim();
    if (!raw) return;
    if (raw.startsWith("/") && runSlash(raw)) return;
    ask({ display: raw, wire: raw, addUser: true });
  }

  function onComposerKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      if (paletteOpen) {
        e.preventDefault();
        e.stopPropagation();
        setDismissPalette(true);
      }
      return;
    }
    if (e.key === "Tab" && paletteOpen) {
      e.preventDefault();
      if (slashMatches.length) {
        const first = slashMatches[0].cmd;
        if (first === "/new" || first === "/clear" || first === "/help") runSlash(first, true);
        else {
          setInput(first + " ");
          setDismissPalette(false);
        }
      } else if (mentionMatches.length) {
        pickMention(mentionMatches[0].name);
      }
      return;
    }
    if ((e.key === "Enter" && !e.shiftKey) || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      if (paletteOpen) {
        if (slashMatches.length) {
          const first = slashMatches[0].cmd;
          if (first === "/new" || first === "/clear" || first === "/help") runSlash(first, true);
          else {
            setInput(first + " ");
            setDismissPalette(false);
          }
        } else if (mentionMatches.length) pickMention(mentionMatches[0].name);
        return;
      }
      send();
    }
  }

  async function addFiles(list: FileList | File[]) {
    const arr = Array.from(list);
    if (!arr.length) return;
    const room = 4 - attachments.length;
    if (room <= 0) {
      notify("4 files max. remove one first.");
      return;
    }
    const next: Attachment[] = [];
    for (const f of arr) {
      if (next.length >= room) break;
      if (f.size > 200_000) {
        notify(`${f.name} is too big (200 KB max)`);
        continue;
      }
      try {
        const text = (await f.text()).slice(0, 12000);
        next.push({ name: f.name, text });
      } catch {
        notify(`could not read ${f.name}`);
      }
    }
    if (next.length) {
      setAttachments((a) => [...a, ...next]);
      notify(`${next.length} file${next.length > 1 ? "s" : ""} attached`);
    }
  }

  function onDragEnter(e: React.DragEvent) {
    e.preventDefault();
    dragDepth.current += 1;
    if (e.dataTransfer?.types?.includes("Files")) setDragOver(true);
  }
  function onDragLeave(e: React.DragEvent) {
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  }

  function onChatScroll() {
    const el = chatRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 140);
  }
  function jumpToLatest() {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    setAtBottom(true);
  }

  // ── render gates ──────────────────────────────────────
  if (!status) {
    return (
      <div className="lock">
        <div className="box">
          <ChromedMark size={64} />
          <h1>chromed</h1>
          <p>loading…</p>
        </div>
      </div>
    );
  }

  if (status.locked) {
    const signup = authMode === "signup";
    return (
      <div className="lock">
        <form className="box" onSubmit={login}>
          <ChromedMark size={64} />
          <h1>chromed <span className="tag-beta">BETA</span></h1>
          <p>{signup ? "make an account with your beta key." : "log in to your account."}</p>
          {signup && (
            <div className="field">
              <input className="inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="name (optional)" autoComplete="name" />
            </div>
          )}
          {signup && (
            <>
              <div className="field">
                <input
                  className="inp mono"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value.toUpperCase())}
                  placeholder="beta access key (CHRM-XXXX-XXXX-XXXX)"
                  autoComplete="off"
                  required
                />
              </div>
              <p style={{ fontSize: 12, color: "var(--dim)", marginBottom: 10 }}>Chromed beta is invite only. Your key starts with CHRM-.</p>
            </>
          )}
          <div className="field">
            <input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" autoComplete="email" autoFocus required />
          </div>
          <div className="field">
            <input
              className="inp"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={signup ? "password (8+ characters)" : "password"}
              autoComplete={signup ? "new-password" : "current-password"}
              required
            />
          </div>
          {loginErr && <p className="err" style={{ marginBottom: 10 }}>{loginErr}</p>}
          <button className="btn pri" style={{ width: "100%", justifyContent: "center" }} type="submit">
            {signup ? "create account" : "log in"}
          </button>
          <button
            type="button"
            className="lock-back"
            style={{ background: "none", border: 0, display: "block", width: "100%", textAlign: "center", marginTop: 12 }}
            onClick={() => { setAuthMode(signup ? "login" : "signup"); setLoginErr(""); }}
          >
            {signup ? "already have an account? log in" : "new here? make an account"}
          </button>
          <Link href="/" className="lock-back">back to home</Link>
        </form>
      </div>
    );
  }

  const nav: { key: Tab; label: string; icon: IconName }[] = [
    { key: "team", label: "Team mode", icon: "users" },
    { key: "bots", label: "Bots", icon: "bot" },
    { key: "approvals", label: "Approvals", icon: "shield" },
    { key: "activity", label: "Activity", icon: "activity" },
    { key: "github", label: "GitHub sync", icon: "gitBranch" },
    { key: "email", label: "Email", icon: "mail" },
    { key: "apps", label: "Apps", icon: "play" },
    { key: "memory", label: "Memory", icon: "brain" },
    { key: "settings", label: "Settings", icon: "sliders" },
  ];
  const activeNav = nav.find((n) => n.key === tab);
  const autoEmail = Boolean(status?.autoApprove?.email);
  const autoRepo = Boolean(status?.autoApprove?.repo);
  const count = messages.length;
  const look = status?.appearance || DEFAULT_APPEARANCE;

  return (
    <div className="app" data-theme={look.theme || "white"} data-layout={look.layout || "open"}>
      <aside className={`side ${sideOpen ? "open" : ""}`}>
        <Link href="/" className="brand" title="chromed home">
          <ChromedMark size={34} />
          <div>
            <b>chromed</b>
            <small>ai · beta · unlimited</small>
          </div>
        </Link>
        <div className="nav">
          <button className="nav-new" onClick={newChat}>
            <Icon name="plus" size={16} /> new chat
            <kbd className="nav-kbd">/new</kbd>
          </button>
          {nav.map((n) => (
            <button key={n.key} className={tab === n.key ? "on" : ""} onClick={() => { setTab(n.key); setSideOpen(false); }}>
              <span className="ic"><Icon name={n.icon} size={17} /></span>
              <span>{n.label}</span>
              {n.key === "approvals" && pendingCount > 0 && <span className="badge">{pendingCount}</span>}
            </button>
          ))}
        </div>
        <div className="side-sec">
          <span>Your bots ({bots.length})</span>
          <button onClick={() => { setTab("bots"); setSideOpen(false); }}>+ add</button>
        </div>
        <div className="botlist">
          {bots.length === 0 && <div className="dim side-empty">no bots yet. hit + add.</div>}
          {bots.map((b) => (
            <button key={b.id} className={`botitem ${bot?.id === b.id && tab === "chat" ? "on" : ""}`} onClick={() => pickBot(b.id)}>
              <BotSigil name={b.name} size={28} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span className="nm">{b.name}</span>
                <span className="sub">{b.model} · {b.mode}</span>
              </span>
              <span className={`dot ${b.enabled === false ? "off" : ""}`} title={b.enabled === false ? "off" : "on"} />
            </button>
          ))}
        </div>
        <SavedChats
          chats={saved.chats}
          activeId={saved.chatId}
          onOpen={(id) => {
            const c = saved.chats.find((x) => x.id === id);
            if (c?.botId && c.botId !== activeBot && bots.some((b) => b.id === c.botId)) {
              setActiveBot(c.botId);
              api("/api/bots", { method: "PATCH", body: JSON.stringify({ activeBot: c.botId }) }).catch(() => {});
            }
            saved.open(id);
            setTab("chat");
            setSideOpen(false);
          }}
          onDelete={saved.removeChat}
        />
        <div className="side-foot">
          <span
            title={status.user?.email || ""}
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 120, color: "var(--muted)" }}
          >
            {status.user?.name || status.user?.email || "account"}
          </span>
          <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer">github</a>
          <button onClick={logout} title="Log out" aria-label="Log out"><Icon name="lock" size={14} /></button>
        </div>
      </aside>
      {sideOpen && <div className="scrim" onClick={() => setSideOpen(false)} />}

      <div className="main">
        <header className="top">
          <button className="menu-toggle" onClick={() => setSideOpen(true)} aria-label="Open menu"><Icon name="menu" size={18} /></button>
          <div className="tname">
            {tab === "chat" ? (
              <>
                <BotSigil name={bot?.name} size={26} />
                <span>{bot ? bot.name : "chromed"}</span>
                <span className="tag-beta">BETA</span>
              </>
            ) : (
              <>
                <span className="tname-ic"><Icon name={activeNav?.icon || "sliders"} size={18} /></span>
                <span>{activeNav?.label}</span>
              </>
            )}
          </div>
          <div className="sp" />
          {tab !== "settings" && (
            <button className="pill" onClick={() => setTab("settings")} title="Settings"><Icon name="sliders" size={14} /> settings</button>
          )}
          {tab === "chat" && (
            <button className="pill icon-only" onClick={logout} title="Log out" aria-label="Log out"><Icon name="lock" size={15} /></button>
          )}
        </header>

        {tab === "chat" && (
          <>
            <div className="chat-wrap">
              <div className="chat" ref={chatRef} onScroll={onChatScroll}>
                <div className="chat-inner">
                  {messages.length === 0 && (
                    <div className="chat-hero">
                      <div className="chat-hero-mark"><ChromedMark size={62} /></div>
                      <h1>yo. it&apos;s <em>chromed</em>.</h1>
                      <p>ask anything. it has web search, your github, email, images, and a whole team of bots that work at the same time. free, no tiers, no limits. beta — stuff might break.</p>
                      <div className="chips">
                        {([
                          { icon: "terminal", text: "explain how dave protocol works in voice chat" },
                          { icon: "zap", text: "write a tweet about my bot, make it unhinged" },
                          { icon: "gitBranch", text: "check my latest github commits and roast them" },
                          { icon: "mail", text: "draft a welcome email for my discord server" },
                        ] as { icon: IconName; text: string }[]).map((c) => (
                          <button key={c.text} onClick={() => send(c.text)} disabled={busy}>
                            <Icon name={c.icon} size={14} /> {c.text}
                          </button>
                        ))}
                      </div>
                      <div className="hero-tips">
                        <span><kbd>/</kbd> commands</span>
                        <span><kbd>@</kbd> bots</span>
                        <span>drop files to attach</span>
                        <span><kbd>ctrl</kbd> <kbd>k</kbd> focus</span>
                      </div>
                    </div>
                  )}
                  {messages.map((m, i) => (
                    <MessageView
                      key={i}
                      m={m}
                      elapsed={elapsed}
                      canRegenerate={!busy && Boolean(lastAsk) && i === messages.length - 1 && !m.pending}
                      onRegenerate={regenerate}
                    />
                  ))}
                  <div ref={chatEnd} />
                </div>
              </div>
              {!atBottom && count > 0 && (
                <button className="jump-btn" onClick={jumpToLatest} aria-label="Jump to latest">
                  <Icon name="chevronDown" size={16} />
                </button>
              )}
            </div>

            <div className="composer-wrap">
              <div
                className={`composer-inner ${dragOver ? "drag" : ""}`}
                onDragEnter={onDragEnter}
                onDragOver={(e) => e.preventDefault()}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
              >
                {paletteOpen && (
                  <div className="palette" role="listbox">
                    <div className="palette-hd">
                      <span>{slashMatches.length ? "commands" : "bots"}</span>
                      <span><kbd>tab</kbd> pick · <kbd>esc</kbd> close</span>
                    </div>
                    {slashMatches.length > 0 &&
                      slashMatches.map((s, i) => (
                        <button
                          type="button"
                          key={s.cmd}
                          role="option"
                          aria-selected={i === 0}
                          className={`palette-item ${i === 0 ? "on" : ""}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (s.cmd === "/new" || s.cmd === "/clear" || s.cmd === "/help") runSlash(s.cmd, true);
                            else {
                              setInput(s.cmd + " ");
                              setDismissPalette(false);
                              taRef.current?.focus();
                            }
                          }}
                        >
                          <span className="pi-icon"><Icon name={s.icon} size={16} /></span>
                          <span className="pi-main">
                            <b>{s.usage}</b>
                            <small>{s.hint}</small>
                          </span>
                        </button>
                      ))}
                    {slashMatches.length === 0 &&
                      mentionMatches.map((b, i) => (
                        <button
                          type="button"
                          key={b.id}
                          role="option"
                          aria-selected={i === 0}
                          className={`palette-item ${i === 0 ? "on" : ""}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => pickMention(b.name)}
                        >
                          <span className="pi-icon"><BotSigil name={b.name} size={26} /></span>
                          <span className="pi-main">
                            <b>{b.name}</b>
                            <small>{b.model} · {b.mode}{b.enabled === false ? " · off" : ""}</small>
                          </span>
                        </button>
                      ))}
                  </div>
                )}

                <div className={`composer ${busy ? "is-busy" : ""} ${dragOver ? "is-drag" : ""}`}>
                  {dragOver && (
                    <div className="drop-overlay">
                      <Icon name="paperclip" size={18} /> drop files to attach as context
                    </div>
                  )}
                  {attachments.length > 0 && (
                    <div className="attach-row">
                      {attachments.map((a, i) => (
                        <span className="file-chip" key={a.name + i}>
                          <Icon name="file" size={12} />
                          <span className="fc-name">{a.name}</span>
                          <span className="fc-size">{a.text.length.toLocaleString()} ch</span>
                          <button type="button" onClick={() => setAttachments((cur) => cur.filter((_, x) => x !== i))} aria-label={`remove ${a.name}`}>
                            <Icon name="x" size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={taRef}
                    rows={1}
                    value={input}
                    maxLength={30000}
                    onChange={(e) => {
                      setInput(e.target.value);
                      setDismissPalette(false);
                    }}
                    onKeyDown={onComposerKey}
                    placeholder={bot ? `message ${bot.name}…` : "make a bot first…"}
                    aria-label="Message chromed"
                    spellCheck={false}
                  />
                  {strategy === "single" && (
                    <div className="power-row" role="group" aria-label="Effort level">
                      <span className="power-label"><Icon name="zap" size={11} /> effort</span>
                      <div className="power-bar">
                        {EFFORT_LIST.map((e) => (
                          <button
                            key={e.key}
                            type="button"
                            className={`power-opt ${e.key === "ultracode" ? "ultra" : ""} ${effort === e.key ? "on" : ""}`}
                            title={e.blurb}
                            aria-pressed={effort === e.key}
                            onClick={() => pickEffort(e.key)}
                          >
                            {e.label}
                          </button>
                        ))}
                      </div>
                      <span className="power-note">{EFFORT_LIST.find((e) => e.key === effort)?.blurb}</span>
                    </div>
                  )}
                  <div className="composer-foot">
                    <div className="dock">
                      <Pick
                        icon="users"
                        label={strategy === "single" ? bot?.name || "one bot" : strategy === "parallel" ? "all at once" : "team mode"}
                        title="How the prompt is handled"
                        value={strategy}
                        options={STRATEGY_OPTIONS.map((o) => (o.value === "single" ? { ...o, label: bot ? `One bot: ${bot.name}` : "One bot" } : o))}
                        onChange={(v) => setStrategy(v as Strategy)}
                      />
                      {strategy === "single" && (
                        <>
                          <Pick
                            icon="zap"
                            label={modeOverride ? `mode: ${modeOverride}` : `mode: ${bot?.mode || "default"}`}
                            title="Mode override"
                            value={modeOverride}
                            options={[{ value: "", label: `bot default (${bot?.mode || "insane"})`, blurb: "use the mode saved on this bot" }, ...MODE_LIST.map((mo) => ({ value: mo.key, label: mo.label, blurb: mo.blurb }))]}
                            onChange={setModeOverride}
                          />
                          <Pick
                            icon="cpu"
                            label={modelOverride ? `model: ${modelOverride}` : `model: ${bot?.model || "auto"}`}
                            title="Model override"
                            value={modelOverride}
                            options={[{ value: "", label: `bot default (${bot?.model || "auto"})`, blurb: "use the model saved on this bot" }, ...MODEL_LIST.map((mo) => ({ value: mo.key, label: mo.label, blurb: mo.blurb }))]}
                            onChange={setModelOverride}
                          />
                        </>
                      )}
                      {strategy !== "single" && (
                        <span className="dock-note">{enabledBots.length} bot{enabledBots.length === 1 ? "" : "s"} enabled</span>
                      )}
                    </div>
                    <div className="dock right">
                      <input
                        ref={fileRef}
                        type="file"
                        multiple
                        hidden
                        accept=".txt,.md,.markdown,.json,.js,.jsx,.ts,.tsx,.css,.html,.py,.yml,.yaml,.toml,.csv,.log,.sh,.xml,.svg,.env,.c,.h,.cpp,.java,.go,.rs,.rb,.php,.sql"
                        onChange={(e) => {
                          if (e.target.files) addFiles(e.target.files);
                          e.target.value = "";
                        }}
                      />
                      <button type="button" className="icon-btn" title="Attach text or code files (up to 4)" aria-label="Attach files" onClick={() => fileRef.current?.click()}>
                        <Icon name="paperclip" size={16} />
                        {attachments.length > 0 && <span className="ib-count">{attachments.length}</span>}
                      </button>
                      <span className="char-count">{input.length > 0 ? `${input.length.toLocaleString()}/30k` : ""}</span>
                      {busy ? (
                        <button type="button" className="send stop" onClick={stop} title="Stop generating (Esc)" aria-label="Stop generating">
                          <Icon name="square" size={13} strokeWidth={2.4} />
                        </button>
                      ) : (
                        <button type="button" className="send" disabled={!input.trim() && attachments.length === 0} onClick={() => send()} title="Send (Enter)" aria-label="Send">
                          <Icon name="arrowUp" size={18} strokeWidth={2.2} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="composer-meta">
                  <span className="keys">
                    <kbd>enter</kbd> send <i>·</i> <kbd>shift</kbd>+<kbd>enter</kbd> newline <i>·</i> <kbd>/</kbd> commands <i>·</i> <kbd>@</kbd> bots
                  </span>
                  <button type="button" className="policy-btn" onClick={() => setTab("settings")} title="Open settings">
                    <span className={`pol-dot ${autoEmail ? "auto" : ""}`} /> email {autoEmail ? "auto" : "asks"}
                    <i>·</i>
                    <span className={`pol-dot ${autoRepo ? "auto" : ""}`} /> repo {autoRepo ? "auto" : "asks"}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "team" && (
          <div className="page">
            <div className="page-inner">
              <h2>Team mode</h2>
              <p className="lead">Every enabled bot gets the same prompt and works at the same time. &quot;Split + merge&quot; makes a planner hand parts to the right bots, then chromed merges the answers into one.</p>
              <TeamPanel bots={bots} />
            </div>
          </div>
        )}
        {tab === "bots" && <BotsPanel bots={bots} toolNames={toolNames} activeBot={activeBot} onRefresh={refreshBots} onPick={pickBot} onSettings={() => setTab("settings")} />}
        {tab === "approvals" && <ApprovalsPanel onChanged={refreshPending} onSettings={() => setTab("settings")} />}
        {tab === "activity" && <ActivityPanel />}
        {tab === "github" && <GithubPanel refreshStatus={refreshStatus} status={status} onRefresh={refreshBots} />}
        {tab === "email" && <EmailPanel status={status} refreshStatus={refreshStatus} />}
        {tab === "apps" && <AppsPanel status={status} />}
        {tab === "memory" && <MemoryPanel />}
        {tab === "settings" && <SettingsPanel2 status={status} refreshStatus={refreshStatus} />}
      </div>

      {showHelp && (
        <div className="modal-scrim" onClick={() => setShowHelp(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Commands and shortcuts">
            <div className="modal-hd">
              <h3><Icon name="command" size={17} /> commands and shortcuts</h3>
              <button type="button" className="icon-btn" onClick={() => setShowHelp(false)} aria-label="Close"><Icon name="x" size={16} /></button>
            </div>
            <div className="modal-cols">
              <div>
                <div className="modal-sec">slash commands</div>
                <div className="modal-list">
                  {SLASH.map((s) => (
                    <button
                      type="button"
                      key={s.cmd}
                      className="modal-row"
                      onClick={() => {
                        setShowHelp(false);
                        if (s.cmd === "/new") {
                          newChat();
                          return;
                        }
                        if (s.cmd === "/clear") {
                          clearMessages();
                          return;
                        }
                        if (s.cmd === "/help") return;
                        setInput(s.cmd + " ");
                        setDismissPalette(false);
                        setTab("chat");
                        setTimeout(() => taRef.current?.focus(), 30);
                      }}
                    >
                      <span className="mr-cmd">{s.usage}</span>
                      <span className="mr-hint">{s.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="modal-sec">keyboard</div>
                <div className="modal-list">
                  <div className="modal-row static"><span className="mr-cmd"><kbd>enter</kbd></span><span className="mr-hint">send the prompt</span></div>
                  <div className="modal-row static"><span className="mr-cmd"><kbd>shift</kbd>+<kbd>enter</kbd></span><span className="mr-hint">new line</span></div>
                  <div className="modal-row static"><span className="mr-cmd"><kbd>ctrl</kbd>+<kbd>k</kbd></span><span className="mr-hint">focus the chatbox</span></div>
                  <div className="modal-row static"><span className="mr-cmd"><kbd>/</kbd></span><span className="mr-hint">start a command from the chat</span></div>
                  <div className="modal-row static"><span className="mr-cmd"><kbd>@</kbd></span><span className="mr-hint">mention and switch bots</span></div>
                  <div className="modal-row static"><span className="mr-cmd"><kbd>tab</kbd></span><span className="mr-hint">take the first palette pick</span></div>
                  <div className="modal-row static"><span className="mr-cmd"><kbd>esc</kbd></span><span className="mr-hint">close a menu, or stop generating</span></div>
                </div>
                <div className="modal-sec" style={{ marginTop: 18 }}>chatbox</div>
                <p className="modal-p">Drop text or code files on the box to attach them as context (4 files, 200 KB each). Use the dock to switch bot, mode, and model without typing. The effort bar picks how hard it works: Low, Medium, High, or Ultracode (slower, but goes deeper).</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
