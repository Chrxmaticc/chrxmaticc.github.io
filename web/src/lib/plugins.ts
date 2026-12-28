// Server side of the Chromed plugin system: saved toggles, prompt notes, tool defs and helpers.

import { chat, type ToolDef } from "./ai";
import { getSetting, setSetting, newId } from "./store";
import {
  DEFAULT_PLUGINS,
  isPluginKey,
  normalizePlugins,
  type AskQuestion,
  type PluginKey,
  type PluginState,
  type SubBotTask,
} from "./plugin-meta";

export {
  PLUGIN_LIST,
  PLUGIN_KEYS,
  DEFAULT_PLUGINS,
  isPluginKey,
  normalizePlugins,
  type PluginKey,
  type PluginState,
  type AskQuestion,
  type SubBotView,
  type SubBotTask,
} from "./plugin-meta";

export async function getPlugins(userId: string): Promise<PluginState> {
  return normalizePlugins(await getSetting<unknown>(userId, "plugins", null));
}

export async function setPlugins(userId: string, patch: Partial<Record<PluginKey, boolean>>): Promise<PluginState> {
  const cur = await getPlugins(userId);
  const next: PluginState = { ...cur, ...DEFAULT_PLUGINS };
  for (const key of Object.keys(patch || {})) {
    if (isPluginKey(key) && typeof patch[key] === "boolean") next[key] = patch[key] as boolean;
  }
  await setSetting(userId, "plugins", next);
  return next;
}

/* ── ask_user plugin ──────────────────────────────────── */

export const ASK_USER_TOOL: ToolDef = {
  type: "function",
  function: {
    name: "ask_user",
    description:
      "Ask the user one question and pause the turn until they answer. The chat box changes into answer buttons for your choices plus a box where they can type their own answer. " +
      "Give 2-6 short choices for a clear decision, or leave choices empty for a free-text question. " +
      "Use this only when a missing detail or a real choice changes what you do next. Do not use it for small talk, and do not use it if you can answer or act already. " +
      "After calling this tool, stop and wait for the user's answer. Do not call other tools in the same turn.",
    parameters: {
      type: "object",
      properties: {
        question: { type: "string", description: "the short question to show the user" },
        choices: {
          type: "array",
          items: { type: "string" },
          description: "optional 2-6 short answer buttons, e.g. [\"option a\", \"option b\"]",
        },
        allow_custom: { type: "boolean", description: "also show a box for their own answer (default true)" },
      },
      required: ["question"],
    },
  },
};

export function cleanAskQuestion(args: any): AskQuestion | { error: string } {
  const question = String(args?.question ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
  if (!question) return { error: "missing question: send a short question for the user." };
  const raw = Array.isArray(args?.choices) ? args.choices : [];
  const choices: string[] = [];
  for (const item of raw) {
    const text = String(item ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    if (text && !choices.includes(text)) choices.push(text);
    if (choices.length >= 6) break;
  }
  const allowCustom = args?.allow_custom === false && choices.length > 0 ? false : true;
  return { id: newId("q"), question, choices, allowCustom };
}

/** Text form of a question, used in the bot bubble and chat history. */
export function formatAskQuestion(q: AskQuestion): string {
  const parts: string[] = [q.question];
  if (q.choices.length) parts.push(q.choices.map((c, i) => `${i + 1}. ${c}`).join("\n"));
  return parts.join("\n\n");
}

/* ── spawn_sub_bots plugin ────────────────────────────── */

export const SPAWN_SUBBOTS_TOOL: ToolDef = {
  type: "function",
  function: {
    name: "spawn_sub_bots",
    description:
      "Create up to 4 temporary helper sub-bots and run their tasks in parallel. Each helper works on one self-contained task, reports a short answer, and is deleted at the end of this turn. " +
      "Use this only when a job really splits into independent parts that are faster or better done at the same time (for example: research several things, check several files or options, split a big build). " +
      "Do not use it for a single simple question or for work you can finish in one step. Helpers cannot see this chat, cannot ask the user questions and cannot spawn more helpers. " +
      "After you get their results, merge them into your own final answer in your own voice.",
    parameters: {
      type: "object",
      properties: {
        tasks: {
          type: "array",
          description: "1-4 helper tasks to run at the same time",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "short helper name, e.g. 'repo scout'" },
              task: { type: "string", description: "self-contained instructions for this helper" },
            },
            required: ["task"],
          },
        },
      },
      required: ["tasks"],
    },
  },
};

export function cleanSubBotTasks(args: any): { tasks: SubBotTask[] } | { error: string } {
  const raw = Array.isArray(args?.tasks) ? args.tasks : [];
  const tasks: SubBotTask[] = [];
  for (let i = 0; i < raw.length && tasks.length < 4; i++) {
    const item = raw[i];
    const task = String(typeof item === "string" ? item : item?.task ?? "")
      .trim()
      .slice(0, 1500);
    if (!task) continue;
    const rawName = typeof item === "object" && item ? String(item.name ?? "") : "";
    const name = rawName.replace(/\s+/g, " ").trim().slice(0, 32) || `helper ${tasks.length + 1}`;
    tasks.push({ name, task });
  }
  if (!tasks.length) return { error: "missing tasks: send tasks: [{ name, task }] with 1-4 clear helper jobs." };
  return { tasks };
}

/* ── follow-up chips plugin ───────────────────────────── */

export function parseSuggestions(raw: string): string[] {
  let text = String(raw || "")
    .replace(/```(?:json)?|```/gi, "")
    .trim();
  const out: string[] = [];
  const add = (v: unknown) => {
    const s = String(v ?? "")
      .replace(/^[\s\-*•\d.)"']+/, "")
      .replace(/["']+$/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (s.length >= 3 && !out.includes(s)) out.push(s);
  };
  try {
    const m = text.match(/\[[\s\S]*\]/);
    const arr = JSON.parse(m ? m[0] : text);
    if (Array.isArray(arr)) arr.forEach(add);
  } catch {
    for (const line of text.split(/\r?\n/)) add(line);
  }
  return out.slice(0, 3);
}

export async function generateFollowups(
  userText: string,
  reply: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<string[]> {
  const r = await chat(
    "speedster",
    [
      {
        role: "system",
        content:
          "You suggest what the user might send next in a chat. Reply with ONLY a JSON array of 3 short strings. " +
          "Each is a follow-up prompt under 70 characters, lowercase, specific to this answer, and actually useful. No numbering, no explanation.",
      },
      {
        role: "user",
        content: `user asked: ${String(userText || "").slice(0, 900)}\n\nassistant answered: ${String(reply || "").slice(0, 2400)}`,
      },
    ],
    { temperature: 0.65, maxTokens: 220, timeoutMs, retries: 0, signal }
  );
  return parseSuggestions(r.content);
}

/* ── prompt notes and safe-mode gate ──────────────────── */

export const READONLY_BLOCKED = new Set([
  "repo_write_file",
  "repo_create_issue",
  "send_email",
  "run_terminal",
  "run_code",
  "http_request",
  "browser_task",
  "browser_status",
  "spotify",
]);

const DISCORD_READ_ACTIONS = new Set(["check", "overview", "channels", "roles", "members", "read_messages", "my_servers"]);

/** True when Safe mode must block this tool call. */
export function safeModeBlocks(name: string, rawArgs: string): boolean {
  if (READONLY_BLOCKED.has(name)) return true;
  if (name === "discord") {
    try {
      const args = rawArgs ? JSON.parse(rawArgs) : {};
      return !DISCORD_READ_ACTIONS.has(String(args?.action || ""));
    } catch {
      return true;
    }
  }
  return false;
}

/** Extra system prompt lines for the plugins that are switched on. */
export function pluginPrompt(plugins: PluginState): string {
  const lines: string[] = [];
  if (plugins.questions) {
    lines.push(
      "Plugin 'questions' is ON: when a missing detail or a real decision blocks the job, call ask_user with one short question and 2-6 short choices (or no choices for a free-text answer). The chat box turns into answer buttons and a box for their own answer. Use it only when the answer changes what you do next, never for small talk or when you can answer already. After ask_user, stop and wait for the user's answer."
    );
  }
  if (plugins.subbots) {
    lines.push(
      "Plugin 'temp sub-bots' is ON: you can call spawn_sub_bots with 1-4 self-contained tasks. It creates temporary helper bots, runs them in parallel, and deletes them after they report back. Use it only when a job really splits into independent parts that benefit from parallel work. Do not use it for one simple question. Helpers cannot see this chat and cannot ask the user anything, so put all needed context in each task. Merge their findings into your own final answer in your own voice; never paste raw helper JSON."
    );
  }
  if (plugins.browser) {
    lines.push(
      "Plugin 'browser' is ON: you can drive a real cloud browser with browser_task. Use it when the user asks you to go to a website and do something (click, type, search, fill a form, scroll, check a page). Put the full goal, site URL and all details in one clear task. It runs in its own fresh browser with no saved logins, passwords or cards: never enter secrets or payment details. If browser_task returns status 'running', call browser_status with its run_id until it returns 'completed' or an error. Never claim a browser action worked unless the result says status 'completed'. For simply reading one page, fetch_url is faster."
    );
  }
  if (plugins.automemory) {
    lines.push(
      "Plugin 'auto memory' is ON: when the user shares a lasting preference, identity detail or project fact that will matter in later chats, call remember with one short fact. Never save passwords, tokens, keys, secrets or one-off details."
    );
  }
  if (plugins.readonly) {
    lines.push(
      "Plugin 'safe mode' is ON: you cannot commit repo files, open issues, send email, run terminal or code, make HTTP requests, drive the browser, control Spotify or change Discord. Do not try those tools. Answer with advice and use read-only tools only; if the user wants a blocked action, say to turn off Safe mode in Plugins first."
    );
  }
  return lines.join("\n");
}
