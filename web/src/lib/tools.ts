// Tools the bots can call. Each bot only gets the tools allowed by its role.
// Email and repo changes go through approvals unless auto-approve is on in Settings.
// Terminal, code, calculator and HTTP tools run in a per-account temp workspace.

import type { ToolDef } from "./ai";
import { clipToolOut } from "./aifix";
import * as ghApi from "./github";
import { lineDiff } from "./diff";
import { sendEmail, recentEmail } from "./email";
import { webSearch, fetchUrl, isBlockedHost } from "./search";
import { browserProvider, browserProviderLabel, startBrowserTask, waitForBrowserTask, parseBrowserRunId } from "./browser";
import { imageUrl } from "./ai";
import { col, get, insert, update, getSetting, setSetting } from "./store";
import { spotifyControl, type SpotifyAction } from "./spotify";
import { callBridge, getDiscordLink } from "./discord";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface ToolCtx {
  botId?: string;
  botName: string;
  repo?: string;
  branch?: string;
  emailTo?: string;
  userId: string;
  /** names of tools enabled for this run */
  allow?: string[];
  /** auto-approve flags from Settings */
  autoApprove?: { email?: boolean; repo?: boolean };
  /** Aborts when the user presses stop. */
  signal?: AbortSignal;
}

type Handler = (args: any, ctx: ToolCtx) => Promise<any>;

interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: Handler;
}

const obj = (properties: Record<string, any>, required: string[] = []) => ({ type: "object", properties, required });

/** Apply one exact find/replace edit to file text. hits is how many times find appears. */
export function applyFindReplace(src: string, find: string, replace: string, all = false): { hits: number; content: string } {
  const hits = String(src).split(find).length - 1;
  if (hits === 0) return { hits, content: src };
  const content = all ? src.split(find).join(replace) : src.replace(find, () => replace);
  return { hits, content };
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const WORK_ROOT = path.join("/tmp", "chromed-work");

/** Per-account working folder for terminal and code tools. */
function workDir(userId: string) {
  const safe = String(userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "anon";
  const dir = path.join(WORK_ROOT, safe);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function checkCommand(cmd: string): string | null {
  if (!cmd.trim()) return "empty command";
  if (cmd.length > 2000) return "command too long (2000 max)";
  const rules: [RegExp, string][] = [
    [/\bsudo\b|\bsu\s+-/, "sudo is not allowed"],
    [/\b(shutdown|reboot|poweroff|halt)\b/, "power commands are not allowed"],
    [/\bmkfs\b|\bdd\s+if=|\bparted\b|\bfdisk\b/, "disk commands are not allowed"],
    [/\brm\s+(-[a-zA-Z]+\s+)*\/(\s|$)/, "do not delete the root folder"],
    [/\/etc\/shadow|\/etc\/passwd/, "system files are off limits"],
    [/:[()]\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, "fork bombs are not allowed"],
  ];
  for (const [re, why] of rules) if (re.test(cmd)) return why;
  return null;
}

/** Run a program with a short timeout and a scrubbed environment (no server secrets). */
function runProc(bin: string, args: string[], cwd: string, timeoutMs: number) {
  return new Promise<{ exit: number | null; output: string; timedOut: boolean }>((resolve) => {
    execFile(
      bin,
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 256 * 1024,
        killSignal: "SIGKILL",
        env: {
          PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
          HOME: cwd,
          TMPDIR: "/tmp",
          LANG: "C.UTF-8",
          TERM: "dumb",
          NODE_ENV: process.env.NODE_ENV || "production",
        },
      },
      (err: any, stdout: string, stderr: string) => {
        const output = `${stdout || ""}${stderr || ""}`.trim();
        const timedOut = Boolean(err && (err.killed || err.signal === "SIGKILL"));
        const exit = err ? (typeof err.code === "number" ? err.code : null) : 0;
        resolve({ exit, output: output.slice(-8000), timedOut });
      }
    );
  });
}

const TOOLS: Tool[] = [
  {
    name: "web_search",
    description: "Search the web for real results: Google first (when GOOGLE_API_KEY + GOOGLE_CSE_ID are set), then DuckDuckGo, Bing, SearXNG, and a keyless music lookup (iTunes + Deezer) that returns the song, artist and album. Wikipedia links go to the end of the list. Returns titles, urls, snippets, and the source engine. count is optional (1-10 results, default 6). Use this for facts about songs, albums, artists, people, news and events before you answer. If the result has an error and no results, the search failed (engines blocked or down): tell the user that, and never say a song, album, artist or thing does not exist because a search failed.",
    parameters: obj(
      {
        query: { type: "string", description: "search query" },
        count: { type: "number", description: "optional number of results (1-10, default 6)" },
      },
      ["query"]
    ),
    async run(args) {
      const n = Math.min(10, Math.max(1, Math.round(Number(args.count) || 6)));
      return webSearch(String(args.query || ""), n);
    },
  },
  {
    name: "fetch_url",
    description: "Open a web page (for example a link from web_search results) and return its title and text. Use it when a search snippet is not enough, or to check a fact on the page itself. max_chars is optional (500-30000, default 8000).",
    parameters: obj(
      {
        url: { type: "string", description: "http(s) URL" },
        max_chars: { type: "number", description: "optional text length limit (500-30000, default 8000)" },
      },
      ["url"]
    ),
    async run(args) {
      return fetchUrl(String(args.url || ""), Number(args.max_chars) || 8000);
    },
  },
  {
    name: "browser_task",
    description:
      "Drive a real cloud browser to use a website like a person: open any URL, search, click, type, scroll, fill forms and read the page, then report the result. " +
      "Use this when the user wants something DONE on a website, not just read. Give one clear natural-language task with the full URL and every detail it needs (for example: 'Go to https://example.com, search for X, open the first result and tell me the price'). " +
      "The browser runs in its own fresh profile and is not signed in as the user and has no saved passwords or cards. Never enter passwords, API keys or payment details; if a task needs a login, tell the user to do that step or use Apps instead. " +
      "For simply reading one page, use fetch_url instead (faster). This tool waits up to wait_seconds (default 60, max 150) for the task to finish. If it returns status 'running', call browser_status with its run_id until it is completed. Never say a browser action worked unless the result says status 'completed'.",
    parameters: obj(
      {
        task: { type: "string", description: "complete natural-language task for the browser, including the site URL" },
        wait_seconds: { type: "number", description: "optional seconds to wait for the result (4-150, default 60)" },
      },
      ["task"]
    ),
    async run(args, ctx) {
      const task = String(args.task || "").trim().slice(0, 2000);
      if (!task) return { error: "missing task" };
      const provider = browserProvider();
      if (!provider) {
        return {
          error:
            "browser control is not set up on this server yet. Tell the user to add BROWSER_USE_API_KEY (or BROWSERBASE_API_KEY or HYPERBROWSER_API_KEY) on Vercel, then redeploy.",
        };
      }
      const started = await startBrowserTask(task, provider);
      if (!started.ok) return { error: started.error };
      const runId = `${started.provider}:${started.runId}`;
      const waitMs = Math.min(150000, Math.max(4000, Number(args.wait_seconds) * 1000 || 60000));
      const state = await waitForBrowserTask(started.provider, started.runId, waitMs, ctx.signal);
      const liveUrl = state.liveUrl || started.liveUrl;
      if (state.done) {
        if (state.error) {
          return {
            status: "error",
            provider: browserProviderLabel(started.provider),
            run_id: runId,
            error: state.error,
            ...(liveUrl ? { live_url: liveUrl } : {}),
            note: "the browser task did not finish. Tell the user what failed. Do not claim it worked.",
          };
        }
        return {
          status: "completed",
          provider: browserProviderLabel(started.provider),
          run_id: runId,
          result: String(state.result || "").slice(0, 12000),
          ...(liveUrl ? { live_url: liveUrl } : {}),
        };
      }
      return {
        status: "running",
        provider: browserProviderLabel(started.provider),
        run_id: runId,
        ...(liveUrl ? { live_url: liveUrl } : {}),
        note: `the browser is still working on the task. Call browser_status with run_id "${runId}" to wait for the completed result before you answer. Do not say it failed or finished yet.`,
      };
    },
  },
  {
    name: "browser_status",
    description:
      "Check a browser task started by browser_task. Pass its run_id (for example 'browser-use:abc-123') and optionally wait_seconds (default 60, max 150). Returns status 'running' or 'completed' with the result. Call this until the task is completed before you give the final answer.",
    parameters: obj(
      {
        run_id: { type: "string", description: "run_id returned by browser_task" },
        wait_seconds: { type: "number", description: "optional seconds to wait for the result (4-150, default 60)" },
      },
      ["run_id"]
    ),
    async run(args, ctx) {
      const parsed = parseBrowserRunId(String(args.run_id || ""));
      if (!parsed) return { error: "bad run_id. use the exact run_id from browser_task (like browser-use:abc or browserbase:abc or hyperbrowser:abc)." };
      const waitMs = Math.min(150000, Math.max(4000, Number(args.wait_seconds) * 1000 || 60000));
      const state = await waitForBrowserTask(parsed.provider, parsed.runId, waitMs, ctx.signal);
      const runId = `${parsed.provider}:${parsed.runId}`;
      if (state.done) {
        if (state.error) {
          return {
            status: "error",
            provider: browserProviderLabel(parsed.provider),
            run_id: runId,
            error: state.error,
            note: "the browser task did not finish. Tell the user what failed. Do not claim it worked.",
          };
        }
        return {
          status: "completed",
          provider: browserProviderLabel(parsed.provider),
          run_id: runId,
          result: String(state.result || "").slice(0, 12000),
          ...(state.liveUrl ? { live_url: state.liveUrl } : {}),
        };
      }
      return {
        status: "running",
        provider: browserProviderLabel(parsed.provider),
        run_id: runId,
        note: "the browser is still working. Call browser_status again with the same run_id, or tell the user it is still running and give the run_id.",
      };
    },
  },
  {
    name: "http_request",
    description: "Send an HTTP request (GET, POST, PUT, PATCH, DELETE) to any public URL and return the status and response text. Use it for APIs, webhooks, and forms.",
    parameters: obj(
      {
        url: { type: "string", description: "http(s) URL" },
        method: { type: "string", description: "GET, POST, PUT, PATCH, DELETE or HEAD" },
        headers: { type: "object", description: "optional request headers" },
        body: { type: "string", description: "optional body (JSON string or text)" },
      },
      ["url"]
    ),
    async run(args) {
      try {
        const u = new URL(String(args.url || ""));
        if (!/^https?:$/.test(u.protocol)) return { error: "only http(s) URLs" };
        if (isBlockedHost(u.hostname)) return { error: "blocked address" };
        const method = String(args.method || "GET").toUpperCase();
        if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(method)) return { error: "bad method" };
        const inputHeaders: Record<string, unknown> = typeof args.headers === "object" && args.headers ? args.headers : {};
        const headers: Record<string, string> = { "user-agent": UA };
        for (const [k, v] of Object.entries(inputHeaders)) {
          if (!k || /[\r\n]/.test(k) || /[\r\n]/.test(String(v))) return { error: "bad header" };
          headers[k.toLowerCase()] = String(v);
        }
        const rawBody = args.body;
        const body =
          rawBody === undefined || rawBody === null || method === "GET" || method === "HEAD"
            ? undefined
            : typeof rawBody === "string"
            ? rawBody
            : JSON.stringify(rawBody);
        if (body && !headers["content-type"]) headers["content-type"] = "application/json";
        const res = await fetch(u, { method, headers, body, signal: AbortSignal.timeout(15000), redirect: "follow" });
        const text = await res.text();
        return {
          url: res.url || String(u),
          status: res.status,
          contentType: res.headers.get("content-type") || "",
          text: text.slice(0, 5000),
          truncated: text.length > 5000,
        };
      } catch (e: any) {
        return { error: e?.message || "request failed" };
      }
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
    name: "run_terminal",
    description: "Run a shell command in a private Linux terminal on the server. Each account has its own temp folder that keeps files between calls. 15 second limit. Use it to inspect or write files and run programs.",
    parameters: obj({
      command: { type: "string", description: "shell command to run" },
      timeout_ms: { type: "number", description: "optional timeout in milliseconds (1000-30000)" },
    }, ["command"]),
    async run(args, ctx) {
      const cmd = String(args.command || "").trim();
      const blocked = checkCommand(cmd);
      if (blocked) return { error: blocked, exit: null };
      const cwd = workDir(ctx.userId);
      const timeout = Math.min(30000, Math.max(1000, Number(args.timeout_ms) || 15000));
      const r = await runProc("/bin/sh", ["-c", cmd], cwd, timeout);
      await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "terminal", text: `$ ${cmd}`.slice(0, 160), meta: { exit: r.exit } });
      return {
        command: cmd,
        exit: r.exit,
        timed_out: r.timedOut,
        output: r.output || "(no output)",
      };
    },
  },
  {
    name: "run_code",
    description: "Run JavaScript (Node.js) code and return the output. console.log prints output. Good for math, data work, and quick scripts.",
    parameters: obj({
      code: { type: "string", description: "JavaScript code. console.log prints output." },
      timeout_ms: { type: "number", description: "optional timeout in milliseconds (1000-30000)" },
    }, ["code"]),
    async run(args, ctx) {
      const code = String(args.code || "");
      if (!code.trim()) return { error: "empty code" };
      if (code.length > 20000) return { error: "code too long (20000 max)" };
      const cwd = workDir(ctx.userId);
      const file = path.join(cwd, `code-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.js`);
      fs.writeFileSync(file, code);
      const timeout = Math.min(30000, Math.max(1000, Number(args.timeout_ms) || 10000));
      try {
        const r = await runProc(process.execPath, [file], cwd, timeout);
        return {
          language: "javascript",
          exit: r.exit,
          timed_out: r.timedOut,
          output: r.output || "(no output)",
        };
      } finally {
        try {
          fs.unlinkSync(file);
        } catch {}
      }
    },
  },
  {
    name: "calculator",
    description: "Do exact math. Supports numbers, + - * / % ** and parentheses.",
    parameters: obj({ expression: { type: "string", description: "e.g. (22 * 7) / 3" } }, ["expression"]),
    async run(args) {
      const expr = String(args.expression || "").trim();
      if (!expr) return { error: "empty expression" };
      if (expr.length > 300) return { error: "expression too long" };
      if (!/^[0-9+\-*/().%\s]+$/.test(expr)) return { error: "only numbers and + - * / % ** ( ) are allowed" };
      try {
        const value = Function(`"use strict"; return (${expr});`)();
        if (typeof value !== "number" || !Number.isFinite(value)) return { error: "not a number" };
        return { expression: expr, value };
      } catch (e: any) {
        return { error: e?.message || "bad math" };
      }
    },
  },
  {
    name: "repo_tree",
    description: "List files in a GitHub repo (owner/name). Uses the active repo if none is given.",
    parameters: obj({ repo: { type: "string" }, branch: { type: "string" } }),
    async run(args, ctx) {
      const token = await ghApi.getToken(ctx.userId);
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
      const token = await ghApi.getToken(ctx.userId);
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
    description:
      "Edit, create or overwrite a file in a GitHub repo and commit it. Only use when the user asked to change the repo. To change an existing file: call repo_read_file first, then call this with path, find (the exact text to replace), replace (the new text) and NO content. The small edit is applied for you — never rewrite the whole file for a small change. Use content only for a new file or a full rewrite. Waits for approval unless auto-approve for repo changes is on.",
    parameters: obj({
      path: { type: "string" },
      content: { type: "string", description: "full file content — only for a new file or a full rewrite; do not send with find/replace" },
      find: { type: "string", description: "exact text from the current file to replace (copy it from repo_read_file; send with replace and no content)" },
      replace: { type: "string", description: "new text that takes the place of find" },
      all: { type: "boolean", description: "replace every match of find (default false: find must match exactly once)" },
      message: { type: "string", description: "commit message" },
      repo: { type: "string" },
      branch: { type: "string" },
    }, ["path"]),
    async run(args, ctx) {
      const token = await ghApi.getToken(ctx.userId);
      if (!token) return { error: "github is not connected — add a fine-grained personal access token in the GitHub panel" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      const path = String(args.path);
      const branch = String(args.branch || ctx.branch || "");
      const hasFind = typeof args.find === "string" && args.find !== "";
      let content: string;
      if (hasFind) {
        if (typeof args.replace !== "string") return { error: "replace is required with find: send the new text that should take the place of find." };
        if (typeof args.content === "string" && args.content.trim() !== "") return { error: "send either find + replace or content, not both." };
        let cur: any;
        try {
          cur = await ghApi.readFile(repo, path, branch, token.accessToken);
        } catch (e: any) {
          return { error: `could not read ${path} to edit it: ${e.message}` };
        }
        if (cur.truncated) return { error: `${path} is bigger than 20000 chars, so find/replace only works inside the first 20000 chars. Pick a find text from the part repo_read_file showed, or send content for a full rewrite.` };
        const res = applyFindReplace(String(cur.content || ""), args.find, args.replace, Boolean(args.all));
        if (!res.hits) return { error: `find text not found in ${path}. Call repo_read_file and copy the exact text (same spaces and line breaks) into find.` };
        if (res.hits > 1 && !args.all) return { error: `find text appears ${res.hits} times in ${path}. Use a longer find text that matches exactly once (or set all to true).` };
        content = res.content;
      } else {
        if (typeof args.content !== "string") return { error: "missing required arguments: send content (full file content) or find + replace (small edit)." };
        content = args.content;
      }
      const payload = {
        repo: String(repo),
        branch,
        path,
        content,
        message: String(args.message || `chore: update ${args.path} via chromed`),
      };
      // Read the old file in full first: needed for the safety check, the pre-commit diff and one-click revert.
      let existing: { content: string } | null = null;
      try {
        existing = await ghApi.readFileRaw(repo, payload.path, payload.branch, token.accessToken);
      } catch (e: any) {
        const msg = String(e?.message || "");
        if (/\b404\b|not found|not a file/i.test(msg)) existing = null;
        else return { error: `could not read ${payload.path} before editing it: ${msg || "read failed"}` };
      }
      const before = existing ? existing.content : "";
      let review = "";
      if (existing) {
        if (before === payload.content) {
          return { error: `no change: the new content for ${payload.path} is identical to the current file, so nothing was committed. Change something first.` };
        }
        // Refuse placeholders, cut-off rewrites and tiny stubs. Big deletions wait for the user to check the diff.
        const risk = ghApi.checkWriteSafety(payload.path, before, payload.content);
        if (risk.block) return { error: risk.block };
        review = risk.review || "";
      }
      const df = lineDiff(before, payload.content, 30);
      const preview = { added: df.added, removed: df.removed, more: df.more, diff: df.diff, existed: Boolean(existing), review: Boolean(review) };
      if (!ctx.autoApprove?.repo || review) {
        const pending = await insert(col(ctx.userId, "approvals"), {
          kind: "repo_write",
          botId: ctx.botId,
          bot: ctx.botName,
          status: "pending",
          payload: { ...payload, preview },
        });
        await insert(col(ctx.userId, "activity"), {
          bot: ctx.botName,
          kind: "approval",
          text: review ? `big change to ${repo}/${payload.path} is waiting for your OK (${review})` : `commit to ${repo}/${payload.path} is waiting for your OK`,
        });
        return {
          status: "pending_approval",
          id: pending.id,
          review: Boolean(review),
          added: df.added,
          removed: df.removed,
          diff: df.diff,
          note: review
            ? `This change removes a lot of the file (${review}), so it waits for the user's OK in the Approvals list with the diff. Tell the user to check the diff in Approvals before it commits. Do not say it is committed.`
            : "Tell the user the repo change is waiting for their OK in the Approvals list.",
        };
      }
      try {
        const r = await ghApi.writeFile(repo, payload.path, payload.content, payload.message, payload.branch, token.accessToken);
        const meta = { ...r, repo: String(repo), branch: payload.branch, path: payload.path, existed: Boolean(existing), before, reverted: false };
        const act: any = await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "repo", text: `committed ${args.path} to ${repo} (auto-approved)`, meta });
        return {
          ...r,
          repo: String(repo),
          auto_approved: true,
          created: !existing,
          added: df.added,
          removed: df.removed,
          more: df.more,
          diff: df.diff,
          revert_id: String(act?.id || ""),
          note: "committed. The chat shows the old/new line diff with a one-click revert button.",
        };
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
      const token = await ghApi.getToken(ctx.userId);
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
      const token = await ghApi.getToken(ctx.userId);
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
      const token = await ghApi.getToken(ctx.userId);
      if (!token) return { error: "github is not connected — add a fine-grained personal access token in the GitHub panel" };
      const repo = args.repo || ctx.repo;
      if (!repo) return { error: "no repo selected" };
      const payload = { repo: String(repo), title: String(args.title), body: String(args.body || "") };
      if (!ctx.autoApprove?.repo) {
        const pending = await insert(col(ctx.userId, "approvals"), {
          kind: "repo_issue",
          botId: ctx.botId,
          bot: ctx.botName,
          status: "pending",
          payload,
        });
        await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "approval", text: `new issue "${payload.title}" in ${repo} is waiting for your OK` });
        return { status: "pending_approval", id: pending.id, note: "Tell the user the issue is waiting for their OK in the Approvals list." };
      }
      try {
        const r = await ghApi.createIssue(repo, payload.title, payload.body, token.accessToken);
        await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "repo", text: `opened issue #${r.number} "${payload.title}" in ${repo} (auto-approved)`, meta: r });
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
          const r = await sendEmail(ctx.userId, payload);
          await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "email", text: `sent email to ${payload.to} (auto-approved)`, meta: r });
          return { status: "sent", id: r.id, to: r.to };
        } catch (e: any) {
          return { error: `auto-send failed: ${e.message}` };
        }
      }
      const pending = await insert(col(ctx.userId, "approvals"), {
        kind: "email",
        botId: ctx.botId,
        bot: ctx.botName,
        status: "pending",
        payload,
      });
      await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "approval", text: `email to ${args.to} is waiting for your OK` });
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
      const key = "memory:owner";
      const cur = (await getSetting<{ facts?: string[] } | null>(ctx.userId, key, null)) || { facts: [] };
      if (!cur.facts) cur.facts = [];
      if (!cur.facts.includes(fact)) cur.facts.push(fact);
      cur.facts = cur.facts.slice(-80);
      await setSetting(ctx.userId, key, cur);
      return { saved: fact };
    },
  },
  {
    name: "delegate_task",
    description: "Queue a task for another bot on the team to do later, in its own chat.",
    parameters: obj({ bot_id: { type: "string" }, task: { type: "string" } }, ["bot_id", "task"]),
    async run(args, ctx) {
      const bot = await get(col(ctx.userId, "bots"), String(args.bot_id));
      if (!bot) return { error: "bot not found" };
      const task = await insert(col(ctx.userId, "tasks"), {
        botId: bot.id,
        botName: bot.name,
        title: String(args.task).slice(0, 200),
        prompt: String(args.task),
        status: "queued",
        from: ctx.botName,
      });
      await insert(col(ctx.userId, "activity"), { bot: ctx.botName, kind: "task", text: `handed "${task.title}" to ${bot.name}` });
      return { queued: task.id, bot: bot.name };
    },
  },
  {
    name: "spotify",
    description:
      "Control the user's connected Spotify account. Actions: status (what is playing), play, pause, next, previous, play_query (search and play a song), queue (search and add a song to the queue), search, play_uri (uri), seek (value in ms), volume (value 0-100), shuffle (value true/false), repeat (value off/context/track), devices, transfer (device_id, moves playback there). Use this when the user asks to play, pause, skip, search or change music. If Spotify is not connected, tell the user to connect it in Music or Apps. Users can also run /music commands in chat for direct Spotify control.",
    parameters: obj(
      {
        action: {
          type: "string",
          enum: [
            "status", "play", "pause", "next", "previous", "play_query", "queue", "search", "play_uri",
            "seek", "volume", "shuffle", "repeat", "devices", "transfer",
          ],
        },
        query: { type: "string", description: "song name or artist to search for (for play_query, queue and search)" },
        uri: { type: "string", description: "Spotify track URI for play_uri" },
        value: { description: "value for seek (milliseconds), volume (0-100), shuffle (true/false) or repeat (off/context/track)" },
        device_id: { type: "string", description: "Spotify device id for transfer" },
      },
      ["action"]
    ),
    async run(args, ctx) {
      const action = String(args.action || "status") as SpotifyAction;
      return await spotifyControl(ctx.userId, action, args.query ? String(args.query) : undefined, {
        value: args.value,
        uri: args.uri ? String(args.uri) : undefined,
        deviceId: args.device_id ? String(args.device_id) : undefined,
        play: action === "transfer" ? true : undefined,
      });
    },
  },
  {
    name: "discord",
    description:
      "Use the user's linked Discord bot (Chrxmee/Chromed) and the servers it is in, as the user's linked Discord account. " +
      "Read actions: 'check' looks up a Discord invite link (invite) or server name (server) and says if the bot is already in that server, if the user's linked account is in it and if that account is an administrator; " +
      "'overview' shows one server's channels and roles; 'channels', 'roles', 'members' (query) and 'read_messages' (channel) read server info; 'my_servers' lists servers the linked account shares with the bot and which ones they admin. " +
      "'dm' sends a direct message (target: 'me' = the linked user, or a username/mention/id; message: the text). " +
      "Server changes (they only run when the linked account has the Administrator role or owns the server): " +
      "'send_message' (channel, content), 'create_channel' (name, type, category, topic), 'edit_channel' (channel, name, topic, slowmode...), 'move_channel' (channel, under/above), 'delete_channel', 'set_channel_permissions', " +
      "'create_role' (name, color, permissions), 'edit_role', 'delete_role', 'assign_role' (user, role, action add/remove), 'moderate_member' (user, action kick/ban/unban/timeout/untimeout, reason, duration), " +
      "'set_nickname', 'edit_server', 'create_invite', 'create_thread', 'purge_messages'. " +
      "Bot commands and the agent: 'commands' lists every Chromed bot slash command with its options. 'run_command' runs any of those commands in a chosen server, channel and as the linked account (command: command name without slash, args: prefix-style arguments such as 'message: \"hello\"' or 'clear'; required subcommand words come first, e.g. command: 'snipe', args: 'clear'). 'agent' runs the natural-language agent in the server (prompt, server, optional channel); use it for requests like 'create 41 chattable channels', making layouts, roles, permissions or posting messages. The agent needs the linked account to be admin/owner or have a role verified with /agent verify, and the agent must be turned on with /agent verify. " +
      "If the user shares a server invite and asks to check it out, use 'check' first. If check says bot_in_server is false, give the user the add_bot_url so they can add the bot. " +
      "Never claim something worked unless the result says ok:true. If the result says not_admin, agent_locked or no_discord_linked, explain that to the user.",
    parameters: obj(
      {
        action: {
          type: "string",
          enum: [
            "check", "overview", "channels", "roles", "members", "read_messages", "my_servers", "dm",
            "send_message", "create_channel", "edit_channel", "move_channel", "delete_channel", "set_channel_permissions",
            "create_role", "edit_role", "delete_role", "assign_role", "moderate_member", "set_nickname", "edit_server",
            "create_invite", "create_thread", "purge_messages", "commands", "run_command", "agent",
          ],
        },
        invite: { type: "string", description: "Discord invite link or code, e.g. https://discord.gg/abc123" },
        server: { type: "string", description: "server name or id when there is no invite" },
        channel: { type: "string", description: "channel name, #name or id" },
        query: { type: "string", description: "member search text" },
        limit: { type: "number", description: "how many items to return (members or messages)" },
        target: { type: "string", description: "for dm: 'me' = the linked user, or a username/mention/id; for set_channel_permissions: role, member or @everyone" },
        message: { type: "string", description: "the text to send for dm" },
        content: { type: "string", description: "the text to send for send_message" },
        name: { type: "string", description: "channel, role or server name" },
        type: { type: "string", description: "channel type: text, voice, category, announcement, stage or forum" },
        category: { type: "string" },
        topic: { type: "string" },
        nsfw: { type: "boolean" },
        slowmode: { type: "number" },
        user_limit: { type: "number" },
        bitrate: { type: "number" },
        position: { type: "number" },
        under: { type: "string" },
        above: { type: "string" },
        reason: { type: "string" },
        allow: { type: "array", items: { type: "string" }, description: "permission names to allow" },
        deny: { type: "array", items: { type: "string" }, description: "permission names to deny" },
        clear: { type: "boolean", description: "true removes the overwrite" },
        color: { type: "string", description: "role color, hex like #ff0000 or a color name" },
        hoist: { type: "boolean" },
        mentionable: { type: "boolean" },
        permissions: { type: "array", items: { type: "string" } },
        add_permissions: { type: "array", items: { type: "string" } },
        remove_permissions: { type: "array", items: { type: "string" } },
        role: { type: "string", description: "role name or id" },
        user: { type: "string", description: "member username, display name, mention or id" },
        nickname: { type: "string" },
        icon_url: { type: "string" },
        afk_channel: { type: "string" },
        system_channel: { type: "string" },
        max_age_hours: { type: "number" },
        max_uses: { type: "number" },
        count: { type: "number" },
        duration: { type: "string", description: "for timeout, e.g. 30m, 2h, 1d" },
        command: { type: "string", description: "for run_command: bot slash command name without the slash, e.g. 'snipe' or 'say'" },
        args: { type: "string", description: "for run_command: arguments in prefix style, e.g. 'clear' or 'message: \"hello\" channel: #general'" },
        prompt: { type: "string", description: "for agent: what the user wants changed in the server, in plain words" },
      },
      ["action"]
    ),
    async run(args, ctx) {
      const link = await getDiscordLink(ctx.userId);
      if (!link?.id) {
        return {
          ok: false,
          error: "no_discord_linked",
          message:
            "the user has not linked a Discord account yet. tell them: open Apps in Chromed, press Connect Discord, then run the /link command with the code in Discord (it works in any server or in a DM with the Chromed bot).",
        };
      }
      const action = String(args.action || "").trim();
      const actor = link.id;
      const READ = new Set(["check", "overview", "channels", "roles", "members", "read_messages", "my_servers"]);
      if (action === "commands") return await callBridge("commands", { actor }, 15000);
      if (action === "dm") {
        const message = String(args.message || args.content || "").trim();
        if (!message) return { ok: false, error: "empty_message", message: "write what to say in the DM (message)." };
        return await callBridge("dm", { actor, target: String(args.target || "me"), message });
      }
      let invite = String(args.invite || "").trim();
      let server = String(args.server || "").trim();
      // Follow-ups like "now make a channel called bot-test" reuse the last server looked at.
      if (action !== "my_servers" && !invite && !server) {
        const last = await getSetting<{ invite?: string; server?: string } | null>(ctx.userId, "discordServer", null);
        if (last?.invite) invite = last.invite;
        else if (last?.server) server = last.server;
      }
      const call = async (act: string, payload: Record<string, unknown>, timeoutMs?: number) => {
        const out = await callBridge(act, payload, timeoutMs);
        if (out?.ok && act !== "my_servers" && act !== "commands" && (invite || server)) {
          await setSetting(ctx.userId, "discordServer", {
            ...(invite ? { invite } : {}),
            ...(server ? { server } : {}),
            at: Date.now(),
          }).catch(() => {});
        }
        return out;
      };
      if (READ.has(action)) {
        const payload: Record<string, unknown> = { actor };
        if (invite) payload.invite = invite;
        if (server) payload.server = server;
        for (const k of ["channel", "query", "limit"]) {
          if (args[k] !== undefined && args[k] !== "") payload[k] = args[k];
        }
        return await call(action, payload);
      }
      if (action === "run_command") {
        const command = String(args.command || "").trim().replace(/^\//, "");
        const channel = String(args.channel || "").trim();
        if (!command) return { ok: false, error: "no_command", message: "say which bot command to run (command), for example 'help' or 'snipe'." };
        if (!channel) return { ok: false, error: "no_channel", message: "pick a channel first (channel: name, #name or id)." };
        return await call(
          "run_command",
          { actor, ...(invite ? { invite } : {}), ...(server ? { server } : {}), channel, command, args: String(args.args || args.text || "") },
          25000
        );
      }
      if (action === "agent") {
        const prompt = String(args.prompt || "").trim();
        const channel = String(args.channel || "").trim();
        if (!prompt) return { ok: false, error: "empty_prompt", message: "say what the agent should change in the server (prompt)." };
        return await call(
          "agent_run",
          { actor, ...(invite ? { invite } : {}), ...(server ? { server } : {}), ...(channel ? { channel } : {}), prompt },
          55000
        );
      }
      // Server changes: forward the tool args to the bot's admin agent tools.
      const a: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(args)) {
        if (!["action", "invite", "server"].includes(k) && v !== undefined && v !== "") a[k] = v;
      }
      return await call(action, { actor, ...(invite ? { invite } : {}), ...(server ? { server } : {}), args: a });
    },
  },
];

export const ALL_TOOL_NAMES = TOOLS.map((t) => t.name);

/** Tools a new bot gets unless the user changes them. */
export const DEFAULT_TOOL_NAMES = ["web_search", "fetch_url", "browser_task", "browser_status", "generate_image", "run_terminal", "run_code", "calculator", "http_request", "spotify", "discord", "repo_tree", "repo_read_file", "remember"];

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
    return clipToolOut(await t.run(args, ctx));
  } catch (e: any) {
    return JSON.stringify({ error: e?.message || "tool failed" });
  }
}

/** Run a pending approval: email send, repo commit, or new issue. */
export async function approveAction(userId: string, approvalId: string) {
  const approvals = col(userId, "approvals");
  const a = await get(approvals, approvalId);
  if (!a) throw new Error("approval not found");
  if (a.status !== "pending") return a;
  try {
    if (a.kind === "email") {
      const r = await sendEmail(userId, a.payload);
      await insert(col(userId, "activity"), { bot: a.bot, kind: "email", text: `sent email to ${a.payload.to}`, meta: r });
      return update(approvals, approvalId, { status: "sent", result: r });
    }
    if (a.kind === "repo_write") {
      const token = await ghApi.getToken(userId);
      if (!token) throw new Error("github is not connected");
      const p = a.payload || {};
      const r = await ghApi.writeFile(String(p.repo), String(p.path), String(p.content ?? ""), String(p.message || ""), String(p.branch || ""), token.accessToken);
      await insert(col(userId, "activity"), { bot: a.bot, kind: "repo", text: `committed ${p.path} to ${p.repo}`, meta: r });
      return update(approvals, approvalId, { status: "done", result: r });
    }
    if (a.kind === "repo_issue") {
      const token = await ghApi.getToken(userId);
      if (!token) throw new Error("github is not connected");
      const p = a.payload || {};
      const r = await ghApi.createIssue(String(p.repo), String(p.title), String(p.body || ""), token.accessToken);
      await insert(col(userId, "activity"), { bot: a.bot, kind: "repo", text: `opened issue #${r.number} "${p.title}" in ${p.repo}`, meta: r });
      return update(approvals, approvalId, { status: "done", result: r });
    }
    throw new Error("unknown approval kind");
  } catch (e: any) {
    const failed = await update(approvals, approvalId, { status: "failed", error: e?.message || "action failed" });
    await insert(col(userId, "activity"), { bot: a.bot, kind: "approval", text: `approved action failed: ${e?.message || "unknown error"}` });
    return failed;
  }
}
