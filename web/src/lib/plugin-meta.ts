// Plugin metadata shared by the server and the Chromed app UI.
// Keep this file free of Node imports so the client can use it too.

export type PluginKey = "questions" | "subbots" | "followups" | "browser" | "automemory" | "readonly";

export interface PluginConf {
  key: PluginKey;
  name: string;
  tag: string;
  icon: string;
  blurb: string;
  detail: string;
  defaultOn: boolean;
}

export const PLUGIN_LIST: PluginConf[] = [
  {
    key: "questions",
    name: "Questions",
    tag: "ask",
    icon: "chat",
    blurb: "bots can ask you a question",
    detail:
      "Adds the ask_user tool. When a bot needs a decision or a missing detail, the chat box turns into answer buttons plus a box for your own answer. Pick one or type your own and the chat continues.",
    defaultOn: true,
  },
  {
    key: "subbots",
    name: "Temp sub-bots",
    tag: "spawn",
    icon: "users",
    blurb: "bots can make short-lived helpers",
    detail:
      "Adds the spawn_sub_bots tool. A bot can spin up to 4 temporary helper bots for separate parts of a job. They run in parallel, report back, and are deleted at the end of the turn.",
    defaultOn: true,
  },
  {
    key: "followups",
    name: "Follow-up chips",
    tag: "next",
    icon: "layers",
    blurb: "clickable next prompts after a reply",
    detail:
      "After a reply, a quick extra pass suggests 3 short follow-up prompts. They show as chips under the message; tap one to send it.",
    defaultOn: false,
  },
  {
    key: "browser",
    name: "Browser control",
    tag: "browse",
    icon: "globe",
    blurb: "drive a real browser on any website",
    detail:
      "Adds browser_task and browser_status. A cloud browser opens sites, clicks, types, scrolls, fills forms and reads pages for the task you give it. It uses its own fresh browser, not your personal logins. Needs BROWSER_USE_API_KEY, BROWSERBASE_API_KEY or HYPERBROWSER_API_KEY on Vercel.",
    defaultOn: true,
  },
  {
    key: "automemory",
    name: "Auto memory",
    tag: "learn",
    icon: "brain",
    blurb: "saves lasting facts it learns about you",
    detail:
      "Bots use the remember tool for lasting preferences, project facts and setup details. Bots read these facts in later chats. Secrets and one-off details are not saved.",
    defaultOn: true,
  },
  {
    key: "readonly",
    name: "Safe mode",
    tag: "lock",
    icon: "shield",
    blurb: "blocks side effects and shell tools",
    detail:
      "Blocks repo commits, issues, email, terminal, code, HTTP requests, browser control, Spotify controls and Discord changes. Bots can still read, search, fetch pages, make images and answer. Use it when you only want advice.",
    defaultOn: false,
  },
];

export const PLUGIN_KEYS: PluginKey[] = PLUGIN_LIST.map((p) => p.key);

export type PluginState = Record<PluginKey, boolean>;

export const DEFAULT_PLUGINS: PluginState = PLUGIN_LIST.reduce((acc, p) => {
  acc[p.key] = p.defaultOn;
  return acc;
}, {} as PluginState);

export function isPluginKey(v: unknown): v is PluginKey {
  return typeof v === "string" && (PLUGIN_KEYS as string[]).includes(v);
}

/** Fill missing keys with defaults and drop unknown or non-boolean values. */
export function normalizePlugins(raw: unknown): PluginState {
  const out: PluginState = { ...DEFAULT_PLUGINS };
  if (raw && typeof raw === "object") {
    const r = raw as Record<string, unknown>;
    for (const k of PLUGIN_KEYS) {
      if (typeof r[k] === "boolean") out[k] = r[k] as boolean;
    }
  }
  return out;
}

/** A question from a bot that waits for the user's answer in the chat box. */
export interface AskQuestion {
  id: string;
  question: string;
  choices: string[];
  allowCustom: boolean;
}

/** One temporary helper bot started by spawn_sub_bots. */
export interface SubBotView {
  id: string;
  name: string;
  task: string;
  status: "running" | "done" | "error";
  reply?: string;
  error?: string;
  steps?: { tool: string; args: string; result: string; ms?: number }[];
  model?: string;
  provider?: string;
  ms?: number;
}

export interface SubBotTask {
  name: string;
  task: string;
}
