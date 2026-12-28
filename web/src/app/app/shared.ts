// Shared types, constants and small helpers for the Chromed app UI.

import type { IconName } from "../icons";
import type { AskQuestion, SubBotView } from "@/lib/plugin-meta";

export type Tab = "chat" | "team" | "bots" | "approvals" | "activity" | "github" | "email" | "apps" | "plugins" | "memory" | "settings";
export type Strategy = "single" | "parallel" | "team";

export type ThemeKey = "white" | "black" | "mono" | "red" | "blue" | "green" | "purple" | "orange";
export type LayoutKey = "open" | "compact";

export interface Profile {
  callUser: string;
  aiName: string;
}

export interface Appearance {
  theme: ThemeKey;
  layout: LayoutKey;
}

export const DEFAULT_PROFILE: Profile = { callUser: "", aiName: "" };
export const DEFAULT_APPEARANCE: Appearance = { theme: "white", layout: "open" };

export const THEME_OPTIONS: { value: ThemeKey; label: string; swatch: string }[] = [
  { value: "white", label: "White", swatch: "#ffffff" },
  { value: "black", label: "Black", swatch: "#111111" },
  { value: "mono", label: "Black & white", swatch: "linear-gradient(135deg,#ffffff 50%,#050505 50%)" },
  { value: "red", label: "Red", swatch: "#ff5252" },
  { value: "blue", label: "Blue", swatch: "#5b9bff" },
  { value: "green", label: "Green", swatch: "#3ddc84" },
  { value: "purple", label: "Purple", swatch: "#b47cff" },
  { value: "orange", label: "Orange", swatch: "#ffa040" },
];

export const LAYOUT_OPTIONS: { value: LayoutKey; label: string; blurb: string }[] = [
  { value: "open", label: "Open", blurb: "roomier spacing, easy to read" },
  { value: "compact", label: "Compact", blurb: "tighter spacing, more on screen" },
];

export interface Bot {
  id: string;
  name: string;
  mode: string;
  model: string;
  customPrompt?: string;
  repo?: string;
  branch?: string;
  tools?: string[];
  emailTo?: string;
  schedule?: string;
  instruction?: string;
  enabled?: boolean;
  lastReply?: string;
  lastModel?: string;
  lastProvider?: string;
  lastRun?: number;
  lastError?: string | null;
}

export interface Step { tool: string; args: string; result: string }

export interface DiffLine { t: string; n: string }

/** An auto-approved repo edit shown in chat, with its old/new line diff and a revert button. */
export interface RepoEdit {
  path: string;
  repo?: string;
  url?: string;
  commit?: string;
  created?: boolean;
  added: number;
  removed: number;
  more?: number;
  diff: DiffLine[];
  revertId?: string;
}

export interface SubResult {
  botId?: string;
  name: string;
  reply: string;
  images?: string[];
  steps?: Step[];
  model?: string;
  provider?: string;
  error?: string;
  task?: string;
}

export interface ChatMsg {
  kind: "user" | "bot" | "team";
  text: string;
  botName?: string;
  botId?: string;
  /** The prompt that produced this reply. Needed for thumbs up / down feedback. */
  prompt?: string;
  model?: string;
  steps?: Step[];
  edits?: RepoEdit[];
  images?: string[];
  files?: string[];
  results?: SubResult[];
  /** A question from the ask_user plugin; the composer shows its answer menu. */
  question?: AskQuestion | null;
  /** Temporary helper bots from the spawn_sub_bots plugin. */
  subBots?: SubBotView[];
  /** Suggested next prompts from the follow-up chips plugin. */
  suggestions?: string[];
  error?: boolean;
  pending?: boolean;
  /** What the model was thinking while it worked (streamed live). */
  thinking?: string;
}

export interface Attachment { name: string; text: string }

export const FEATURES = [
  { key: "kilo", label: "Kilo free models" },
  { key: "openrouter", label: "OpenRouter fallback" },
  { key: "groq", label: "Groq fallback" },
  { key: "gemini", label: "Gemini fallback" },
  { key: "navy", label: "Navy fallback" },
  { key: "openai", label: "OpenAI fallback" },
  { key: "githubPat", label: "GitHub fine-grained PAT (env)" },
  { key: "emailSend", label: "Send email (Resend)" },
  { key: "emailInbound", label: "Read email (inbound)" },
  { key: "spotify", label: "Spotify app control" },
  { key: "discord", label: "Discord bot bridge" },
  { key: "browser", label: "Browser control" },
  { key: "database", label: "Postgres save" },
  { key: "cron", label: "Cron jobs" },
  { key: "admin", label: "Admin panel (ADMIN_PASSWORD)" },
] as const;

export const TOOL_LABELS: Record<string, string> = {
  web_search: "web search",
  fetch_url: "read a page",
  browser_task: "drive a real browser",
  browser_status: "check browser task",
  clone_website: "clone a website",
  find_site_repo: "find a site's GitHub repo",
  http_request: "HTTP requests",
  generate_image: "make images",
  run_terminal: "run terminal commands",
  run_code: "run code (JS)",
  calculator: "calculator",
  spotify: "Spotify music control",
  discord: "Discord bot control",
  repo_tree: "list repo files",
  ask_user: "ask you a question",
  spawn_sub_bots: "spawn temp sub-bots",
  repo_read_file: "read repo files",
  repo_write_file: "write files + commit",
  repo_list_commits: "see commits",
  repo_issues: "read issues",
  repo_create_issue: "open issues",
  send_email: "send email",
  list_email: "read inbox",
  remember: "remember facts",
  delegate_task: "hand work to another bot",
};
export const DEFAULT_TOOLS = ["web_search", "fetch_url", "browser_task", "browser_status", "generate_image", "run_terminal", "run_code", "calculator", "http_request", "spotify", "discord", "repo_tree", "repo_read_file", "remember"];

export const STRATEGY_OPTIONS = [
  { value: "single", label: "One bot", blurb: "just the active bot answers" },
  { value: "parallel", label: "All bots at once", blurb: "every enabled bot answers the same prompt" },
  { value: "team", label: "Team mode", blurb: "a planner splits the job, bots merge answers" },
];

export const SLASH: { cmd: string; hint: string; icon: IconName; usage: string }[] = [
  { cmd: "/image", hint: "make an image from a prompt", icon: "image", usage: "/image a chrome robot in the rain" },
  { cmd: "/search", hint: "search the live web", icon: "search", usage: "/search best free model gateways" },
  { cmd: "/repo", hint: "work on your connected GitHub repo", icon: "gitBranch", usage: "/repo fix the typo in readme.md" },
  { cmd: "/terminal", hint: "run shell commands on the server", icon: "terminal", usage: "/terminal ls -la && uname -a" },
  { cmd: "/music", hint: "control your Spotify (play, pause, skip)", icon: "play", usage: "/music play daft punk" },
  { cmd: "/discord", hint: "check a Discord server or DM someone", icon: "chat", usage: "/discord check out https://discord.gg/xxxx" },
  { cmd: "/browser", hint: "drive a real browser to use a website", icon: "globe", usage: "/browser go to news.ycombinator.com and list the top 5 posts" },
  { cmd: "/team", hint: "planner splits the job, bots merge answers", icon: "users", usage: "/team audit my repo and draft a release email" },
  { cmd: "/parallel", hint: "every bot answers at once", icon: "layers", usage: "/parallel roast my latest commit" },
  { cmd: "/mode", hint: "override the mode", icon: "zap", usage: "/mode insane" },
  { cmd: "/model", hint: "override the model", icon: "cpu", usage: "/model genius" },
  { cmd: "/new", hint: "start a fresh chat", icon: "plus", usage: "/new" },
  { cmd: "/clear", hint: "clear this chat", icon: "trash", usage: "/clear" },
  { cmd: "/help", hint: "show shortcuts and commands", icon: "command", usage: "/help" },
];

export const EMPTY_BOT = {
  name: "",
  mode: "insane",
  model: "auto",
  customPrompt: "",
  repo: "",
  branch: "",
  tools: DEFAULT_TOOLS as string[],
  emailTo: "",
  schedule: "",
  instruction: "",
  enabled: true,
};

export async function api(path: string, opts: RequestInit = {}) {
  const res = await fetch(path, { ...opts, headers: { "content-type": "application/json", ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `http ${res.status}`);
  return data;
}

export async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      return true;
    } catch {
      return false;
    }
  }
}
