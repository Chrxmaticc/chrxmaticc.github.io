// Tools the bots can call. Each bot only gets the tools allowed by its role.
// Email and repo changes go through approvals unless auto-approve is on in Settings.

import type { ToolDef } from "./ai";
import * as ghApi from "./github";
import { sendEmail, recentEmail } from "./email";
import { webSearch, fetchUrl } from "./search";
import { imageUrl } from "./ai";
import { get, insert, update } from "./store";

export interface ToolCtx {
  botId?: string;
  botName: string;
  repo?: string;
  branch?: string;
  emailTo?: string;
  userId?: string;
  /** names of tools enabled for this run */
  allow?: string[];
  /** auto-approve flags from Settings */
  autoApprove?: { email?: boolean; repo?: boolean };
}

type Handler = (args: any, ctx: ToolCtx) => Promise<any>;

interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: Handler;
}

const obj = (properties: Record<string, any>, required: string[] = []) => ({ type: "object", properties, required });

const TOOLS: Tool[] = [
  {
    name: "web_search",
    description: "Search the web with DuckDuckGo. Returns titles, urls, snippets.",
    parameters: obj({ query: { type: "string", description: "search query" } }, ["query"]),
    async run(args) {
      return webSearch(String(args.query || ""), 6);
    },
  },
  {
    name: "fetch_url",
    description: "Fetch a web page and return its text.",
    parameters: obj({ url: { type: "string" } }, ["url"]),
    async run(args) {
      return fetchUrl(String(args.url || ""));
    },
  },
  {
    name: "generate_image",
    description: "Make an image from a text prompt. Returns an image URL the UI shows.",
    parameters: obj({
      prompt: { type: "string", description: "what to draw" },
      width: { type: "number" },
      height: { type: "number" },
    }, ["prompt"]),
    async run(args) {
      const url = imageUrl(String(args.prompt || ""), Number(args.width) || 1024, Number(args.height) || 1024);
      return { url, prompt: args.prompt };
    },
  },
  {
    name: "repo_tree",
    description: "List files in a GitHub repo (owner/name). Uses the active repo if none is given.",
    parameters: obj({ repo: { type: "string" }, branch: { type: "string" } }),
    async run(args, ctx) {
      const token = await ghApi.getToken();
      if (!token) return { error: "github is not connected — add a fine-grained personal access token in the GitHub panel" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      try {
        return await ghApi.repoTree(repo, args.branch || ctx.branch || "", token.accessToken);
      } catch (e: any) {
        return { error: e.message };
      }
    },
  },
  {
    name: "repo_read_file",
    description: "Read a file from a GitHub repo.",
    parameters: obj({ path: { type: "string" }, repo: { type: "string" }, branch: { type: "string" } }, ["path"]),
    async run(args, ctx) {
      const token = await ghApi.getToken();
      if (!token) return { error: "github is not connected" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      try {
        return await ghApi.readFile(repo, String(args.path), args.branch || ctx.branch || "", token.accessToken);
      } catch (e: any) {
        return { error: e.message };
      }
    },
  },
  {
    name: "repo_write_file",
    description: "Create or overwrite a file in a GitHub repo and commit it. Only use when the user asked to change the repo. Waits for approval unless auto-approve for repo changes is on.",
    parameters: obj({
      path: { type: "string" },
      content: { type: "string", description: "full file content" },
      message: { type: "string", description: "commit message" },
      repo: { type: "string" },
      branch: { type: "string" },
    }, ["path", "content"]),
    async run(args, ctx) {
      const token = await ghApi.getToken();
      if (!token) return { error: "github is not connected — add a fine-grained personal access token in the GitHub panel" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      const payload = {
        repo: String(repo),
        branch: String(args.branch || ctx.branch || ""),
        path: String(args.path),
        content: String(args.content ?? ""),
        message: String(args.message || `chore: update ${args.path} via chromed`),
      };
      if (!ctx.autoApprove?.repo) {
        const pending = await insert("approvals", {
          kind: "repo_write",
          botId: ctx.botId,
          bot: ctx.botName,
          status: "pending",
          payload,
        });
        await insert("activity", { bot: ctx.botName, kind: "approval", text: `commit to ${repo}/${payload.path} is waiting for your OK` });
        return { status: "pending_approval", id: pending.id, note: "Tell the user the repo change is waiting for their OK in the Approvals list." };
      }
      try {
        const r = await ghApi.writeFile(repo, payload.path, payload.content, payload.message, payload.branch, token.accessToken);
        await insert("activity", { bot: ctx.botName, kind: "repo", text: `committed ${args.path} to ${repo} (auto-approved)`, meta: r });
        return r;
      } catch (e: any) {
        return { error: e.message };
      }
    },
  },
  {
    name: "repo_list_commits",
    description: "List recent commits in a GitHub repo.",
    parameters: obj({ repo: { type: "string" }, branch: { type: "string" } }),
    async run(args, ctx) {
      const token = await ghApi.getToken();
      if (!token) return { error: "github is not connected" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      try {
        return await ghApi.listCommits(repo, args.branch || ctx.branch || "", token.accessToken);
      } catch (e: any) {
        return { error: e.message };
      }
    },
  },
  {
    name: "repo_issues",
    description: "List open issues in a GitHub repo.",
    parameters: obj({ repo: { type: "string" } }),
    async run(args, ctx) {
      const token = await ghApi.getToken();
      if (!token) return { error: "github is not connected" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      try {
        return await ghApi.listIssues(repo, token.accessToken);
      } catch (e: any) {
        return { error: e.message };
      }
    },
  },
  {
    name: "repo_create_issue",
    description: "Open a new issue in a GitHub repo. Waits for approval unless auto-approve for repo changes is on.",
    parameters: obj({ title: { type: "string" }, body: { type: "string" }, repo: { type: "string" } }, ["title"]),
    async run(args, ctx) {
      const token = await ghApi.getToken();
      if (!token) return { error: "github is not connected — add a fine-grained personal access token in the GitHub panel" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      const payload = { repo: String(repo), title: String(args.title), body: String(args.body || "") };
      if (!ctx.autoApprove?.repo) {
        const pending = await insert("approvals", {
          kind: "repo_issue",
          botId: ctx.botId,
          bot: ctx.botName,
          status: "pending",
          payload,
        });
        await insert("activity", { bot: ctx.botName, kind: "approval", text: `new issue "${payload.title}" in ${repo} is waiting for your OK` });
        return { status: "pending_approval", id: pending.id, note: "Tell the user the issue is waiting for their OK in the Approvals list." };
      }
      try {
        const r = await ghApi.createIssue(repo, payload.title, payload.body, token.accessToken);
        await insert("activity", { bot: ctx.botName, kind: "repo", text: `opened issue #${r.number} "${payload.title}" in ${repo} (auto-approved)`, meta: r });
        return r;
      } catch (e: any) {
        return { error: e.message };
      }
    },
  },
  {
    name: "send_email",
    description: "Send an email. Waits for the user's approval unless auto-approve for email is on in Settings.",
    parameters: obj({
      to: { type: "string", description: "recipient email" },
      subject: { type: "string" },
      text: { type: "string", description: "plain text body" },
    }, ["to", "subject", "text"]),
    async run(args, ctx) {
      if (!process.env.RESEND_API_KEY) {
        return { error: "email is not set up on the server (RESEND_API_KEY missing). Draft: " + JSON.stringify(args) };
      }
      const payload = { to: String(args.to), subject: String(args.subject || ""), text: String(args.text || "") };
      if (ctx.autoApprove?.email) {
        try {
          const r = await sendEmail(payload);
          await insert("activity", { bot: ctx.botName, kind: "email", text: `sent email to ${payload.to} (auto-approved)`, meta: r });
          return { status: "sent", id: r.id, to: r.to };
        } catch (e: any) {
          return { error: `auto-send failed: ${e.message}` };
        }
      }
      const pending = await insert("approvals", {
        kind: "email",
        botId: ctx.botId,
        bot: ctx.botName,
        status: "pending",
        payload,
      });
      await insert("activity", { bot: ctx.botName, kind: "approval", text: `email to ${args.to} is waiting for your OK` });
      return { status: "pending_approval", id: pending.id, note: "Tell the user the email draft is waiting for their OK in the Approvals list." };
    },
  },
  {
    name: "list_email",
    description: "Read recent incoming email.",
    parameters: obj({ max: { type: "number" } }),
    async run(args) {
      const rows = await recentEmail(Math.min(20, Number(args.max) || 8));
      if (!rows.length) return { emails: [], note: "No incoming mail yet. Incoming mail works when EMAIL_INBOUND_ADDRESS + Resend Inbound are set." };
      return { emails: rows };
    },
  },
  {
    name: "remember",
    description: "Save a durable fact about the user or the project.",
    parameters: obj({ fact: { type: "string" } }, ["fact"]),
    async run(args, ctx) {
      const fact = String(args.fact || "").trim().slice(0, 300);
      if (!fact) return { error: "empty fact" };
      const key = "memory:" + (ctx.userId || "owner");
      const cur = (await get("settings", key))?.value || { facts: [] as string[] };
      if (!cur.facts.includes(fact)) cur.facts.push(fact);
      cur.facts = cur.facts.slice(-80);
      await insert("settings", { value: cur }, key);
      return { saved: fact };
    },
  },
  {
    name: "delegate_task",
    description: "Queue a task for another bot on the team to do later, in its own chat.",
    parameters: obj({ bot_id: { type: "string" }, task: { type: "string" } }, ["bot_id", "task"]),
    async run(args, ctx) {
      const bot = await get("bots", String(args.bot_id));
      if (!bot) return { error: "bot not found" };
      const task = await insert("tasks", {
        botId: bot.id,
        botName: bot.name,
        title: String(args.task).slice(0, 200),
        prompt: String(args.task),
        status: "queued",
        from: ctx.botName,
      });
      await insert("activity", { bot: ctx.botName, kind: "task", text: `handed "${task.title}" to ${bot.name}` });
      return { queued: task.id, bot: bot.name };
    },
  },
];

export const ALL_TOOL_NAMES = TOOLS.map((t) => t.name);

export function toolDefs(names: string[]): ToolDef[] {
  return TOOLS.filter((t) => names.includes(t.name)).map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

export async function runTool(name: string, rawArgs: string, ctx: ToolCtx): Promise<string> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return JSON.stringify({ error: `unknown tool ${name}` });
  if (ctx.allow && !ctx.allow.includes(name)) return JSON.stringify({ error: `tool ${name} is not enabled for this bot` });
  let args: any = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    return JSON.stringify({ error: "bad JSON arguments" });
  }
  try {
    const out = await t.run(args, ctx);
    const s = typeof out === "string" ? out : JSON.stringify(out);
    return s.length > 6000 ? s.slice(0, 6000) + "…(truncated)" : s;
  } catch (e: any) {
    return JSON.stringify({ error: e?.message || "tool failed" });
  }
}

/** Run a pending approval: email send, repo commit, or new issue. */
export async function approveAction(approvalId: string) {
  const a = await get("approvals", approvalId);
  if (!a) throw new Error("approval not found");
  if (a.status !== "pending") return a;
  try {
    if (a.kind === "email") {
      const r = await sendEmail(a.payload);
      await insert("activity", { bot: a.bot, kind: "email", text: `sent email to ${a.payload.to}`, meta: r });
      return update("approvals", approvalId, { status: "sent", result: r });
    }
    if (a.kind === "repo_write") {
      const token = await ghApi.getToken();
      if (!token) throw new Error("github is not connected");
      const p = a.payload || {};
      const r = await ghApi.writeFile(String(p.repo), String(p.path), String(p.content ?? ""), String(p.message || ""), String(p.branch || ""), token.accessToken);
      await insert("activity", { bot: a.bot, kind: "repo", text: `committed ${p.path} to ${p.repo}`, meta: r });
      return update("approvals", approvalId, { status: "done", result: r });
    }
    if (a.kind === "repo_issue") {
      const token = await ghApi.getToken();
      if (!token) throw new Error("github is not connected");
      const p = a.payload || {};
      const r = await ghApi.createIssue(String(p.repo), String(p.title), String(p.body || ""), token.accessToken);
      await insert("activity", { bot: a.bot, kind: "repo", text: `opened issue #${r.number} "${p.title}" in ${p.repo}`, meta: r });
      return update("approvals", approvalId, { status: "done", result: r });
    }
    throw new Error("unknown approval kind");
  } catch (e: any) {
    const failed = await update("approvals", approvalId, { status: "failed", error: e?.message || "action failed" });
    await insert("activity", { bot: a.bot, kind: "approval", text: `approved action failed: ${e?.message || "unknown error"}` });
    return failed;
  }
}

/** Back-compat alias. */
export async function approveEmail(approvalId: string) {
  return approveAction(approvalId);
}
