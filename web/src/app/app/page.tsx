"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MODE_LIST, MODEL_LIST } from "@/lib/personality";
import { EFFORT_LIST, DEFAULT_EFFORT, type EffortKey } from "@/lib/effort";
import type { AskQuestion } from "@/lib/plugin-meta";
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
  type RepoEdit,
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
import { AppsPanel, PluginsPanel, SettingsPanel2 } from "./settings-extra";
import { lastAskFrom, useSavedChats } from "./saved-chats";
import { HelpModal } from "./help-modal";
import { LockScreen } from "./lock-screen";
import { Palette } from "./palette";
import { Sidebar } from "./sidebar";
import { DiscordPanel } from "./discord-panel";
import { MusicDock, MusicPanel, SpotifyProvider } from "./spotify-player";
import { applyLook, hasStoredTheme } from "../theme";
import { normalizeTheme } from "@/lib/themes";

/** A chat turn that runs on the server. Kept in localStorage so the page can rejoin it after a reload. */
interface ActiveJob {
  id: string;
  chatId?: string;
  botId?: string;
  botName?: string;
  display: string;
  wire: string;
  files?: string[];
  startedAt?: number;
}

const ACTIVE_JOB_KEY = "chromed.activeJob";

function readActiveJob(): ActiveJob | null {
  try {
    const raw = localStorage.getItem(ACTIVE_JOB_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j || typeof j.id !== "string" || !j.id) return null;
    return {
      id: j.id,
      chatId: String(j.chatId || ""),
      botId: String(j.botId || ""),
      botName: String(j.botName || ""),
      display: String(j.display || ""),
      wire: String(j.wire || j.display || ""),
      files: Array.isArray(j.files) && j.files.length ? j.files : undefined,
      startedAt: Number(j.startedAt || 0),
    };
  } catch {
    return null;
  }
}

function writeActiveJob(j: ActiveJob | null) {
  try {
    if (j) localStorage.setItem(ACTIVE_JOB_KEY, JSON.stringify(j));
    else localStorage.removeItem(ACTIVE_JOB_KEY);
  } catch {}
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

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
  const [answerText, setAnswerText] = useState("");
  const [dismissedQuestion, setDismissedQuestion] = useState("");

  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const jobRef = useRef<ActiveJob | null>(null);
  const stopRef = useRef(false);
  const resumeRef = useRef(false);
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
  // When the last finished bot message carries a question from the questions plugin, the composer becomes its answer menu.
  const pendingQuestion = useMemo(() => {
    if (busy) return null;
    const last = messages[messages.length - 1];
    if (!last || last.kind !== "bot" || last.pending || last.error || !last.question) return null;
    const q = last.question;
    const key = q.id || q.question;
    if (dismissedQuestion === key) return null;
    return q;
  }, [busy, messages, dismissedQuestion]);
  const pendingQuestionKey = pendingQuestion?.id || pendingQuestion?.question || "";
  useEffect(() => {
    setAnswerText("");
  }, [pendingQuestionKey]);

  /** Stop watching the background job from this page (the job itself keeps running on the server). */
  const dropActiveJob = useCallback(() => {
    jobRef.current = null;
    stopRef.current = false;
    writeActiveJob(null);
  }, []);

  const openSavedMessages = useCallback((list: ChatMsg[]) => {
    // Keep the active job marker: the page reload resumes it from localStorage.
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
    const tabs: Tab[] = ["chat", "team", "bots", "discord", "approvals", "activity", "github", "email", "apps", "music", "plugins", "memory", "settings"];
    if (t && tabs.includes(t as Tab)) setTab(t as Tab);
    const s = sp.get("spotify");
    if (s === "connected") notify("Spotify connected");
    else if (s === "denied") notify("Spotify connection was cancelled");
    else if (s === "not_setup") notify("Spotify is not set up on the server yet");
    else if (s === "error") notify("Spotify connection failed — try again");
    if (t || s) window.history.replaceState({}, "", "/app");
  }, [notify]);

  // First visit on this browser: use the account's saved theme. The local picker wins after that.
  useEffect(() => {
    if (!status || status.locked) return;
    const th = status.appearance?.theme;
    if (!th) return;
    if (!hasStoredTheme()) applyLook({ theme: normalizeTheme(th) }, { sync: false });
  }, [status]);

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
    stopRef.current = true;
    const active = jobRef.current;
    if (active) {
      api("/api/chat/status", { method: "POST", body: JSON.stringify({ id: active.id, action: "stop" }) }).catch(() => {});
    }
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
    dropActiveJob();
    setMessages([]);
    setInput("");
    setAttachments([]);
    setLastAsk(null);
    setDismissPalette(false);
    setDismissedQuestion("");
    setAnswerText("");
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
    dropActiveJob();
    setMessages([]);
    setLastAsk(null);
    setDismissedQuestion("");
    setAnswerText("");
    setBusy(false);
    saved.reset();
    notify("chat cleared");
    setTimeout(() => taRef.current?.focus(), 30);
  }

  async function pickBot(id: string) {
    setActiveBot(id);
    abortRef.current?.abort();
    dropActiveJob();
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

  const runningMsg = (active: ActiveJob): ChatMsg => ({
    kind: "bot",
    text: "",
    pending: true,
    botName: active.botName || bot?.name,
    botId: active.botId || bot?.id,
  });

  /** Replace the pending bubble with the finished reply (or add it when the page was reloaded). */
  function finishPending(active: ActiveJob, msg: ChatMsg) {
    if (jobRef.current?.id === active.id) {
      jobRef.current = null;
      writeActiveJob(null);
    }
    setMessages((m) => {
      const last = m[m.length - 1];
      return last && last.pending ? [...m.slice(0, -1), msg] : [...m, msg];
    });
  }

  /** Poll a server job until it finishes, then show and save the reply. */
  async function followJob(active: ActiveJob, opts: { addUser?: boolean; initial?: any } = {}) {
    const controller = new AbortController();
    abortRef.current = controller;
    stopRef.current = false;
    jobRef.current = active;
    writeActiveJob(active);
    setBusy(true);
    setLastAsk({ display: active.display, wire: active.wire, files: active.files });
    if (opts.addUser) {
      setMessages((m) => [...m, { kind: "user", text: active.display, ...(active.files?.length ? { files: active.files } : {}) }, runningMsg(active)]);
      setAtBottom(true);
    }
    const botName = active.botName || bot?.name || "chromed";
    const botId = active.botId || bot?.id;
    const showLive = (j: any) => {
      setMessages((m) => {
        const last = m[m.length - 1];
        if (!last || !last.pending) return m;
        const next: ChatMsg = {
          ...last,
          pending: true,
          botName,
          botId,
          text: String(j.text || ""),
          thinking: String(j.thinking || "") || undefined,
          steps: Array.isArray(j.steps) && j.steps.length ? j.steps : last.steps,
          edits: Array.isArray(j.edits) && j.edits.length ? j.edits : last.edits,
          subBots: Array.isArray(j.subBots) && j.subBots.length ? j.subBots : last.subBots,
        };
        return [...m.slice(0, -1), next];
      });
    };
    const endFollow = () => {
      setBusy(false);
      if (abortRef.current === controller) abortRef.current = null;
    };
    let fails = 0;
    if (opts.initial) showLive(opts.initial);
    for (;;) {
      await sleep(fails ? Math.min(6000, 1200 * (fails + 1)) : 1200);
      if (controller.signal.aborted) {
        // The user pressed stop while waiting for the reply.
        finishPending(active, { kind: "bot", text: "stopped.", botName, botId });
        endFollow();
        return;
      }
      let j: any = null;
      try {
        const d = await api(`/api/chat/status?id=${encodeURIComponent(active.id)}`, { signal: controller.signal });
        j = d.job;
        fails = 0;
      } catch {
        if (controller.signal.aborted) continue;
        if (++fails >= 12) {
          finishPending(active, { kind: "bot", text: "it broke — cannot reach the server to get the reply. tap retry to run it again.", botName, botId, prompt: active.wire, error: true });
          endFollow();
          return;
        }
        continue;
      }
      if (!j) continue;
      if (j.status === "running") {
        showLive(j);
        continue;
      }
      const textOut = String(j.reply || j.text || "").trim();
      const stopped = j.status === "stopped";
      const failed = j.status === "error" || Boolean(j.error);
      const doneMsg: ChatMsg = {
        kind: "bot",
        text: textOut || (stopped ? "stopped." : failed ? `it broke — ${j.error || "request failed"}` : "the run ended with no reply — tap retry."),
        botName,
        botId,
        prompt: active.wire,
        model: j.model || undefined,
        steps: Array.isArray(j.steps) ? j.steps : [],
        edits: Array.isArray(j.edits) ? j.edits : [],
        images: Array.isArray(j.images) && j.images.length ? j.images : undefined,
        question: j.question || null,
        subBots: Array.isArray(j.subBots) && j.subBots.length ? j.subBots : undefined,
        suggestions: Array.isArray(j.suggestions) && j.suggestions.length ? j.suggestions : undefined,
        thinking: String(j.thinking || "") || undefined,
        error: failed || undefined,
      };
      finishPending(active, doneMsg);
      if (j.chatId) saved.adopt(String(j.chatId));
      endFollow();
      refreshBots();
      refreshPending();
      refreshStatus();
      return;
    }
  }

  /** After a reload: find the turn that was running and show its reply. */
  async function resumeActive(active: ActiveJob) {
    let job: any = null;
    try {
      const d = await api(`/api/chat/status?id=${encodeURIComponent(active.id)}`);
      job = d.job;
    } catch {
      // The server lost the job (restart or store reset). Nothing to show.
      writeActiveJob(null);
      return;
    }
    if (!job) {
      writeActiveJob(null);
      return;
    }
    const meta: ActiveJob = {
      ...active,
      chatId: String(job.chatId || active.chatId || ""),
      botId: String(job.botId || active.botId || ""),
      botName: String(job.botName || active.botName || ""),
      display: String(job.display || active.display || ""),
      wire: String(job.wire || active.wire || active.display || ""),
      files: Array.isArray(job.files) && job.files.length ? job.files : active.files,
    };
    if (job.status === "running") {
      // Open the chat this turn belongs to, then show it as still working.
      if (meta.chatId) {
        if (saved.chatId !== meta.chatId) await saved.open(meta.chatId);
      } else if (saved.chatId) {
        saved.reset();
        setMessages([]);
        setLastAsk(null);
      }
      await followJob(meta, { addUser: true, initial: job });
      return;
    }
    // Finished while the page was closed: the server already saved the turn to its chat.
    writeActiveJob(null);
    jobRef.current = null;
    const opened = meta.chatId ? await saved.open(meta.chatId) : false;
    if (!opened) {
      if (!meta.chatId && saved.chatId) {
        saved.reset();
        setMessages([]);
        setLastAsk(null);
      }
      const stopped = job.status === "stopped";
      const failed = job.status === "error" || Boolean(job.error);
      const textOut = String(job.reply || job.text || "").trim();
      const botName = meta.botName || bot?.name || "chromed";
      const doneMsg: ChatMsg = {
        kind: "bot",
        text: textOut || (stopped ? "stopped." : failed ? `it broke — ${job.error || "request failed"}` : "the run ended with no reply — tap retry."),
        botName,
        botId: meta.botId || bot?.id,
        prompt: meta.wire,
        model: job.model || undefined,
        steps: Array.isArray(job.steps) ? job.steps : [],
        edits: Array.isArray(job.edits) ? job.edits : [],
        images: Array.isArray(job.images) && job.images.length ? job.images : undefined,
        question: job.question || null,
        subBots: Array.isArray(job.subBots) && job.subBots.length ? job.subBots : undefined,
        suggestions: Array.isArray(job.suggestions) && job.suggestions.length ? job.suggestions : undefined,
        thinking: String(job.thinking || "") || undefined,
        error: failed || undefined,
      };
      setMessages((cur) => {
        const last = cur[cur.length - 1];
        if (last && last.kind === "bot" && last.text === doneMsg.text) return cur;
        return [...cur, { kind: "user", text: meta.display, ...(meta.files?.length ? { files: meta.files } : {}) }, doneMsg];
      });
      if (meta.chatId) saved.adopt(meta.chatId);
      saved.refresh();
    }
    refreshBots();
    refreshPending();
  }

  // First load after login: rejoin a chat turn that was running when the page closed.
  useEffect(() => {
    if (!saved.ready || resumeRef.current) return;
    resumeRef.current = true;
    const active = readActiveJob();
    if (active) void resumeActive(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.ready]);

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
    stopRef.current = false;
    jobRef.current = null;
    writeActiveJob(null);
    let dropped: ActiveJob | null = null;
    let doneChatId = "";
    let started = false;
    try {
      if (strat === "single") {
        if (!bot) throw new Error("no bot selected");
        // Mark the turn as active before sending, so a reload right away still finds its reply.
        const clientJobId = "job" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        const pendingJob: ActiveJob = {
          id: clientJobId,
          chatId: saved.chatId || "",
          botId: bot.id,
          botName: bot.name,
          display: opts.display,
          wire: opts.wire,
          files: opts.files,
          startedAt: Date.now(),
        };
        jobRef.current = pendingJob;
        writeActiveJob(pendingJob);
        const res = await fetch("/api/chat", {
          method: "POST",
          signal: controller.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            botId: bot.id,
            prompt: opts.wire,
            display: opts.display,
            jobId: clientJobId,
            ...(opts.files?.length ? { files: opts.files } : {}),
            ...(saved.chatId ? { chatId: saved.chatId } : {}),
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
        started = true;
        // Read server-sent events: live thinking, live text, live tool calls.
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let acc = "";
        let think = "";
        let steps: Step[] = [];
        let edits: RepoEdit[] = [];
        let finalMsg: ChatMsg | null = null;
        const patch = (fn: (m: ChatMsg) => ChatMsg) =>
          setMessages((m) => {
            if (!m.length) return m;
            const last = m[m.length - 1];
            return [...m.slice(0, -1), fn(last)];
          });
        const handleEv = (ev: any) => {
          if (ev.type === "job") {
            // The turn is a server job now: it keeps running if this page closes.
            const id = String(ev.id || "");
            if (id) {
              const active: ActiveJob = {
                id,
                chatId: String(ev.chatId || saved.chatId || ""),
                botId: bot.id,
                botName: bot.name,
                display: opts.display,
                wire: opts.wire,
                files: opts.files,
                startedAt: Date.now(),
              };
              jobRef.current = active;
              writeActiveJob(active);
            }
          } else if (ev.type === "thinking") {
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
            edits = [];
            patch((m) => ({ ...m, text: "", thinking: "", steps: [], edits: [] }));
          } else if (ev.type === "tool") {
            steps = [...steps, { tool: String(ev.tool || "tool"), args: String(ev.args || ""), result: "" }];
            patch((m) => ({ ...m, steps: [...steps] }));
          } else if (ev.type === "result") {
            const idx = typeof ev.index === "number" ? ev.index : steps.length - 1;
            if (steps[idx]) steps = steps.map((s, i) => (i === idx ? { ...s, result: String(ev.result ?? "") } : s));
            patch((m) => ({ ...m, steps: [...steps] }));
          } else if (ev.type === "repo_edit") {
            if (ev.edit) {
              edits = [...edits, ev.edit];
              patch((m) => ({ ...m, edits: [...edits] }));
            }
          } else if (ev.type === "subbots") {
            const list = Array.isArray(ev.subBots) ? ev.subBots : [];
            patch((m) => ({ ...m, subBots: list }));
          } else if (ev.type === "done") {
            doneChatId = String(ev.chatId || "");
            finalMsg = {
              kind: "bot",
              text: String(ev.reply || acc || (ev.stopped ? "stopped." : "")),
              botName: ev.bot?.name || bot.name,
              botId: ev.bot?.id || bot.id,
              prompt: opts.wire,
              model: ev.model,
              steps: Array.isArray(ev.steps) ? ev.steps : steps,
              edits: Array.isArray(ev.edits) ? ev.edits : edits,
              images: ev.images,
              question: ev.question || null,
              subBots: Array.isArray(ev.subBots) && ev.subBots.length ? ev.subBots : undefined,
              suggestions: Array.isArray(ev.suggestions) && ev.suggestions.length ? ev.suggestions : undefined,
              thinking: String(ev.thinking || think || "") || undefined,
              error: Boolean(ev.error) && !ev.stopped ? true : undefined,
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
        if (!finalMsg && jobRef.current) {
          // The stream dropped while the job is still running on the server: follow the job instead of failing.
          dropped = jobRef.current;
        } else {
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
          if (jobRef.current) {
            jobRef.current = null;
            writeActiveJob(null);
          }
          if (doneChatId) saved.adopt(doneChatId);
        }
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
      const active = jobRef.current;
      if (aborted) {
        if (stopRef.current) {
          // The user pressed stop: the server job was stopped too.
          jobRef.current = null;
          writeActiveJob(null);
          setMessages((m) => [...m.slice(0, -1), { kind: strat === "single" ? "bot" : "team", text: "stopped.", botName: bot?.name }]);
        }
        // Otherwise the page switched chats or cleared: the turn keeps running on the server.
      } else if (active && started && strat === "single") {
        // The connection dropped (tab hidden, phone locked, network blip). The job keeps running on the server.
        dropped = active;
      } else {
        if (active) {
          jobRef.current = null;
          writeActiveJob(null);
        }
        setMessages((m) => [...m.slice(0, -1), { kind: "bot", text: `it broke — ${err?.message || "request failed"}`, botName: bot?.name, error: true }]);
      }
    } finally {
      abortRef.current = null;
      if (!dropped) setBusy(false);
    }
    if (dropped) void followJob(dropped);
  }

  function regenerate() {
    if (!lastAsk || busy) return;
    ask({ ...lastAsk, addUser: false, replaceLast: true });
  }

  /** Runs a slash command. Returns true when the input was consumed. */
  /** Spotify chat commands go straight to the Spotify API, no AI turn needed. */
  async function runMusicSlash(args: string) {
    const raw = args.trim();
    const m = raw.match(/^(\S+)(?:\s+([\s\S]*))?$/);
    const verb = (m?.[1] || "").toLowerCase();
    const rest = (m?.[2] || "").trim();
    const known = ["play", "resume", "p", "pause", "next", "skip", "prev", "previous", "back", "search", "find", "queue", "add", "volume", "vol", "shuffle", "repeat", "here", "transfer", "web", "device", "devices", "now", "status", "help", "?"];
    let deviceId: string | undefined;
    try {
      deviceId = localStorage.getItem("chromed.spotify.device") || undefined;
    } catch {}

    setInput("");
    setDismissPalette(false);
    setTab("chat");
    const pushUser = () => setMessages((mm) => [...mm, { kind: "user", text: `/music ${raw}`.trim() }]);
    const pushBot = (text: string, isErr = false) =>
      setMessages((mm) => [...mm, { kind: "bot", text, botName: bot?.name || "chromed", ...(isErr ? { error: true } : {}) }]);

    const helpText = "Spotify commands: /music play <song> · pause · resume · next · prev · search <song> · queue <song> · volume <0-100> · shuffle on|off · repeat off|context|track · devices · here · now";
    if (!raw || verb === "help" || verb === "?") {
      pushUser();
      pushBot(helpText);
      return;
    }

    let action = "";
    let query: string | undefined;
    let value: number | string | boolean | undefined;
    let transferHere = false;
    if (verb === "play" || verb === "resume" || verb === "p") {
      if (rest) {
        action = "play_query";
        query = rest;
      } else action = "play";
    } else if (verb === "pause") action = "pause";
    else if (verb === "next" || verb === "skip") action = "next";
    else if (verb === "prev" || verb === "previous" || verb === "back") action = "previous";
    else if (verb === "search" || verb === "find") {
      action = "search";
      query = rest;
    } else if (verb === "queue" || verb === "add") {
      action = "queue";
      query = rest;
    } else if (verb === "volume" || verb === "vol") {
      action = "volume";
      value = Number(rest.replace("%", ""));
    } else if (verb === "shuffle") {
      action = "shuffle";
      value = !["off", "false", "0", "no"].includes(rest.toLowerCase());
    } else if (verb === "repeat") {
      action = "repeat";
      const r = rest.toLowerCase();
      value = ["track", "context", "off"].includes(r) ? r : "off";
    } else if (verb === "here" || verb === "transfer" || verb === "web" || verb === "device") {
      transferHere = true;
      action = "transfer";
    } else if (verb === "devices") action = "devices";
    else if (verb === "now" || verb === "status") action = "status";
    else if (!known.includes(verb)) {
      action = "play_query";
      query = raw;
    }

    pushUser();
    if (!action) {
      pushBot(helpText);
      return;
    }
    if (transferHere && !deviceId) {
      pushBot("The browser player is not ready yet. Open the Music tab once and wait for 'in-browser player ready', then try /music here again.");
      return;
    }
    if ((action === "play_query" || action === "queue" || action === "search") && !query) {
      pushBot(`Say which song or artist, for example: /music ${action === "search" ? "search" : action === "queue" ? "queue" : "play"} daft punk`);
      return;
    }
    try {
      const useDevice = transferHere ? deviceId : deviceId && !["status", "devices", "search"].includes(action) ? deviceId : undefined;
      const d = await api("/api/apps/spotify", {
        method: "POST",
        body: JSON.stringify({
          action,
          query,
          value,
          ...(useDevice ? { deviceId: useDevice } : {}),
          ...(transferHere ? { play: true } : {}),
        }),
      });
      let reply = "";
      if (d?.error) reply = `Spotify: ${d.error}`;
      else if (Array.isArray(d?.results)) reply = d.results.length ? `Songs: ${d.results.map((r: any) => `${r.track} — ${r.artists}`).join(" · ")}` : "No songs found.";
      else if (Array.isArray(d?.devices)) reply = d.devices.length ? `Devices: ${d.devices.map((x: any) => `${x.name}${x.active ? " (active)" : ""}`).join(", ")}` : "No open Spotify devices.";
      else if (action === "status") reply = d?.playback ? `${d.playback.isPlaying ? "Playing" : "Paused"}: ${d.playback.track} — ${d.playback.artists}${d.playback.device ? ` on ${d.playback.device}` : ""}` : "Nothing is playing right now.";
      else reply = d?.message || "Done.";
      pushBot(reply, Boolean(d?.error));
      window.dispatchEvent(new Event("chromed-spotify-refresh"));
    } catch (e: any) {
      pushBot(`Spotify: ${e.message || "request failed"}`, true);
    }
  }

  function runSlash(raw: string, force = false): boolean {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("/")) return false;
    const m = trimmed.match(/^\/([a-zA-Z]+)(?:\s+([\s\S]*))?$/);
    if (!m) return false;
    const cmd = "/" + m[1].toLowerCase();
    const args = (m[2] || "").trim();
    let def = SLASH.find((s) => s.cmd === cmd);
    if (!def && cmd === "/spotify") def = SLASH.find((s) => s.cmd === "/music");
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
    if (cmd === "/music" || cmd === "/spotify") {
      void runMusicSlash(args);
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
    else if (cmd === "/browser") prompt = `use the browser_task tool to do this in a real browser: ${args}`;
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

  /** Send the user's answer to a bot question from the composer answer menu. */
  function sendAnswer(text: string) {
    const answer = String(text || "").trim();
    if (!answer || busy) return;
    setAnswerText("");
    setDismissedQuestion("");
    ask({ display: answer, wire: answer, addUser: true, strategy: "single" });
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
      <LockScreen
        loading
        authMode={authMode}
        name={name}
        setName={setName}
        accessKey={accessKey}
        setAccessKey={setAccessKey}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        loginErr={loginErr}
        onSubmit={login}
        onSwitch={() => {}}
      />
    );
  }

  if (status.locked) {
    return (
      <LockScreen
        authMode={authMode}
        name={name}
        setName={setName}
        accessKey={accessKey}
        setAccessKey={setAccessKey}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        loginErr={loginErr}
        onSubmit={login}
        onSwitch={() => {
          setAuthMode(authMode === "signup" ? "login" : "signup");
          setLoginErr("");
        }}
      />
    );
  }

  const nav: { key: Tab; label: string; icon: IconName }[] = [
    { key: "team", label: "Team mode", icon: "users" },
    { key: "bots", label: "Bots", icon: "bot" },
    { key: "discord", label: "Discord", icon: "hash" },
    { key: "approvals", label: "Approvals", icon: "shield" },
    { key: "activity", label: "Activity", icon: "activity" },
    { key: "github", label: "GitHub sync", icon: "gitBranch" },
    { key: "email", label: "Email", icon: "mail" },
    { key: "music", label: "Music", icon: "music" },
    { key: "apps", label: "Apps", icon: "layers" },
    { key: "plugins", label: "Plugins", icon: "sparkles" },
    { key: "memory", label: "Memory", icon: "brain" },
    { key: "settings", label: "Settings", icon: "sliders" },
  ];
  const activeNav = nav.find((n) => n.key === tab);
  const autoEmail = Boolean(status?.autoApprove?.email);
  const autoRepo = Boolean(status?.autoApprove?.repo);
  const count = messages.length;
  const look = status?.appearance || DEFAULT_APPEARANCE;

  return (
    <SpotifyProvider>
    <div className="app" data-layout={look.layout || "open"}>
      <Sidebar
        bot={bot}
        bots={bots}
        activeBot={activeBot}
        tab={tab}
        setTab={setTab}
        sideOpen={sideOpen}
        setSideOpen={setSideOpen}
        pendingCount={pendingCount}
        onNewChat={newChat}
        onPickBot={pickBot}
        onSetActiveBot={(id) => {
          setActiveBot(id);
          api("/api/bots", { method: "PATCH", body: JSON.stringify({ activeBot: id }) }).catch(() => {});
        }}
        saved={saved}
        status={status}
        onLogout={logout}
      />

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
          <MusicDock onOpen={() => setTab("music")} />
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
                      <p>ask anything. it can drive a real browser, search the web, use your github, email, images, and a whole team of bots that work at the same time. free, no tiers, no limits. beta — stuff might break.</p>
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
                      onAsk={!busy ? (text) => send(text) : undefined}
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
                {pendingQuestion ? (
                  <QuestionDock
                    question={pendingQuestion}
                    botName={bot?.name || "chromed"}
                    value={answerText}
                    onChange={setAnswerText}
                    onPick={sendAnswer}
                    onSubmit={() => sendAnswer(answerText)}
                    onSkip={() => {
                      setDismissedQuestion(pendingQuestion.id || pendingQuestion.question);
                      setTimeout(() => taRef.current?.focus(), 30);
                    }}
                  />
                ) : (
                  <>
                {paletteOpen && (
                  <Palette
                    slash={slashMatches}
                    bots={mentionMatches}
                    onCommand={(cmd) => {
                      if (cmd === "/new" || cmd === "/clear" || cmd === "/help") runSlash(cmd, true);
                      else {
                        setInput(cmd + " ");
                        setDismissPalette(false);
                        taRef.current?.focus();
                      }
                    }}
                    onPickBot={pickMention}
                  />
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
                      <div className="power-row" role="group" aria-label="Effort and repo commit approval">
                        <span className="power-label"><Icon name="zap" size={11} /> effort</span>
                        <div className="power-bar">
                          {EFFORT_LIST.map((e) => (
                            <button
                              key={e.key}
                              type="button"
                              className={`power-opt ${e.key === "ultracode" ? "ultra" : ""} ${effort === e.key ? "on" : ""}`}
                              title={`${e.label}: ${e.blurb}`}
                              aria-pressed={effort === e.key}
                              onClick={() => pickEffort(e.key)}
                            >
                              {e.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          className={`repo-state ${autoRepo ? "auto" : "asks"}`}
                          onClick={() => setTab("settings")}
                          title={autoRepo ? "repo auto-approve is ON: commits go through at once. click to change in settings." : "commits wait for your OK in Approvals. click to change in settings."}
                          aria-label={autoRepo ? "repo auto-approve is on" : "commits wait for approval"}
                        >
                          <span className={`pol-dot ${autoRepo ? "auto" : ""}`} /> repo {autoRepo ? "auto" : "asks"}
                        </button>
                      </div>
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
                  </>
                )}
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
        {tab === "discord" && <DiscordPanel />}
        {tab === "music" && <MusicPanel />}
        {tab === "apps" && <AppsPanel status={status} />}
        {tab === "plugins" && <PluginsPanel status={status} refreshStatus={refreshStatus} />}
        {tab === "memory" && <MemoryPanel />}
        {tab === "settings" && <SettingsPanel2 status={status} refreshStatus={refreshStatus} />}
      </div>

      {showHelp && (
        <HelpModal
          onClose={() => setShowHelp(false)}
          onCommand={(cmd) => {
            setShowHelp(false);
            if (cmd === "/new") {
              newChat();
              return;
            }
            if (cmd === "/clear") {
              clearMessages();
              return;
            }
            if (cmd === "/help") return;
            setInput(cmd + " ");
            setDismissPalette(false);
            setTab("chat");
            setTimeout(() => taRef.current?.focus(), 30);
          }}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
    </SpotifyProvider>
  );
}

/* ── question dock (questions plugin) ─────────────────── */
/** Replaces the chat box while the last bot message holds an unanswered question. */
function QuestionDock({
  question,
  botName,
  value,
  onChange,
  onPick,
  onSubmit,
  onSkip,
}: {
  question: AskQuestion;
  botName: string;
  value: string;
  onChange: (v: string) => void;
  onPick: (choice: string) => void;
  onSubmit: () => void;
  onSkip: () => void;
}) {
  return (
    <form
      className="question-dock"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit();
      }}
    >
      <div className="q-head">
        <span className="q-tag"><Icon name="chat" size={13} /> {botName} is asking you</span>
        <button type="button" className="q-skip" onClick={onSkip} title="Close this question and type something else">skip</button>
      </div>
      <div className="q-text">{question.question}</div>
      {question.choices.length > 0 && (
        <div className="q-choices" role="group" aria-label="Answer choices">
          {question.choices.map((c, i) => (
            <button type="button" key={c} className="q-choice" onClick={() => onPick(c)}>
              <span className="q-num">{i + 1}</span>
              <span>{c}</span>
            </button>
          ))}
        </div>
      )}
      {question.allowCustom && (
        <div className="q-custom">
          <input
            className="inp q-inp"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={question.choices.length ? "or type your own answer…" : "type your answer…"}
            maxLength={2000}
            autoFocus
            aria-label="Your answer"
          />
          <button type="submit" className="send q-send" disabled={!value.trim()} title="Send answer" aria-label="Send answer">
            <Icon name="arrowUp" size={18} strokeWidth={2.2} />
          </button>
        </div>
      )}
    </form>
  );
}

