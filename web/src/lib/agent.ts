// One bot turn: build the prompt, loop over tool calls, return the answer.
// The loop is bounded (maxSteps) so a Vercel function can't run forever.

import { chat, type ChatMsg, type ToolCall } from "./ai";
import { buildSystemPrompt, type ModeKey, type ModelKey, pickSmartModel } from "./personality";
import { runTool, toolDefs, DEFAULT_TOOL_NAMES, type ToolCtx } from "./tools";
import { col, get, insert, list, update, setSetting, getSetting } from "./store";
import { getAutoApprove } from "./settings";

export interface BotDoc {
  id: string;
  name: string;
  emoji?: string;
  mode: ModeKey;
  model: ModelKey;
  customPrompt?: string;
  repo?: string;
  branch?: string;
  tools?: string[];
  emailTo?: string;
  schedule?: string; // "" | "hourly" | "daily" | "weekly"
  instruction?: string; // what it does on its schedule
  enabled?: boolean;
  status?: string;
  lastRun?: number;
  history?: ChatMsg[];
}

export interface RunResult {
  bot: BotDoc;
  reply: string;
  steps: { tool: string; args: string; result: string }[];
  images: string[];
  model: string;
  provider: string;
  error?: string;
}

/** Make sure the account has a bot, so chat never fails with "bot not found". */
export async function ensureStarterBot(userId: string): Promise<BotDoc> {
  const bots = col(userId, "bots");
  const activeId = await getSetting(userId, "activeBot", "");
  if (activeId) {
    const active = (await get(bots, activeId)) as BotDoc | null;
    if (active) return active;
  }
  const existing = (await list(bots, 1))[0] as BotDoc | undefined;
  if (existing) {
    await setSetting(userId, "activeBot", existing.id);
    return existing;
  }
  const bot = (await insert(bots, {
    name: "Chromed",
    mode: "insane",
    model: "auto",
    customPrompt: "",
    repo: "",
    branch: "",
    tools: [...DEFAULT_TOOL_NAMES],
    emailTo: "",
    schedule: "",
    instruction: "",
    enabled: true,
    history: [],
  })) as BotDoc;
  await setSetting(userId, "activeBot", bot.id);
  return bot;
}

export async function runBot(botId: string, userText: string, opts: { userId: string; maxSteps?: number; modeOverride?: ModeKey; modelOverride?: ModelKey; save?: boolean }): Promise<RunResult> {
  const userId = opts.userId;
  const bots = col(userId, "bots");
  const bot = (await get(bots, botId)) as BotDoc | null;
  if (!bot) throw new Error("bot not found");
  const maxSteps = opts.maxSteps ?? 5;
  const allow = bot.tools?.length ? bot.tools : [...DEFAULT_TOOL_NAMES];
  const [mem, ghSetting, autoApprove] = await Promise.all([
    getSetting<any>(userId, "memory:owner", null),
    getSetting<any>(userId, "github", null),
    getAutoApprove(userId),
  ]);
  const facts: string[] = Array.isArray(mem?.facts) ? mem.facts : [];
  const gh = ghSetting;

  const system = buildSystemPrompt({
    name: bot.name,
    mode: opts.modeOverride || bot.mode,
    model: bot.model,
    customPrompt: bot.customPrompt,
    facts,
    repo: gh?.accessToken && bot.repo ? [bot.repo, bot.branch].filter(Boolean).join(" @") : undefined,
    email: process.env.EMAIL_INBOUND_ADDRESS || undefined,
    extra: [
      `Your name is ${bot.name}. Stay in character as Chromed, but this is your name for the team.`,
      "When you use a tool, never paste raw JSON to the user. Summarize in your own voice.",
      "If the user asked you to run a command, send email, or change repo files, do it with tools.",
      `Approval settings: email auto-approve is ${autoApprove.email ? "ON (send at once, no approval step)" : "OFF (email waits for the user's OK)"}. Repo changes auto-approve is ${autoApprove.repo ? "ON (commit and open issues at once)" : "OFF (repo changes wait for the user's OK)"}. When a tool returns pending_approval, tell the user it is waiting in the Approvals list. Never claim an action ran when it is only pending.`,
      bot.instruction ? `Your standing job: ${bot.instruction}` : "",
    ].filter(Boolean).join("\n"),
  });

  const ctx: ToolCtx = {
    botId: bot.id,
    botName: bot.name,
    repo: bot.repo,
    branch: bot.branch,
    emailTo: bot.emailTo,
    userId,
    allow,
    autoApprove,
  };
  const tools = toolDefs(allow);

  const history: ChatMsg[] = Array.isArray(bot.history) ? bot.history.slice(-16) : [];
  const messages: ChatMsg[] = [{ role: "system", content: system }, ...history, { role: "user", content: userText }];

  const chosenModel: ModelKey = opts.modelOverride || bot.model || "auto";
  const modelKey = chosenModel === "auto" ? pickSmartModel(userText) : chosenModel;
  const steps: RunResult["steps"] = [];
  const images: string[] = [];
  let reply = "";
  let model = "";
  let provider = "";
  let error: string | undefined;

  try {
    for (let i = 0; i <= maxSteps; i++) {
      const lastTry = i === maxSteps;
      // On the last step, stop offering tools so the model has to answer in text.
      const r = await chat(modelKey, messages, {
        temperature: (opts.modeOverride || bot.mode) === "insane" ? 0.9 : 0.75,
        maxTokens: 1500,
        tools: lastTry ? undefined : tools,
      });
      model = r.model;
      provider = r.provider;
      if (!r.tool_calls.length) {
        reply = r.content;
        break;
      }
      messages.push({ role: "assistant", content: r.content || null, tool_calls: r.tool_calls });
      for (const tc of r.tool_calls.slice(0, 4)) {
        const name = tc.function?.name;
        const rawArgs = tc.function?.arguments || "{}";
        const result = await runTool(name, rawArgs, ctx);
        if (name === "generate_image") {
          try {
            const u = JSON.parse(result).url;
            if (u) images.push(u);
          } catch {}
        }
        steps.push({ tool: name, args: rawArgs.slice(0, 400), result: result.slice(0, 600) });
        messages.push({ role: "tool", tool_call_id: tc.id, content: result });
      }
    }
    if (!reply) reply = "…i ran out of steps. ask me again, shorter.";
  } catch (e: any) {
    error = e?.message || "run failed";
    reply = `it broke — ${error}`;
  }

  if (opts.save !== false) {
    const nextHistory: ChatMsg[] = [
      ...history,
      { role: "user" as const, content: userText },
      { role: "assistant" as const, content: reply },
    ].slice(-24);
    await update(bots, botId, {
      history: nextHistory,
      lastRun: Date.now(),
      lastReply: reply,
      lastSteps: steps,
      lastModel: model,
      lastProvider: provider,
      lastError: error || null,
    });
    await insert(col(userId, "activity"), { bot: bot.name, kind: "chat", text: userText.slice(0, 120), meta: { model, provider, error: error || null } });
  }

  return { bot, reply, steps, images, model, provider, error };
}
