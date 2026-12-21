// One bot turn: build the prompt, loop over tool calls, return the answer.
// The loop is bounded (maxSteps) so a Vercel function can't run forever.

import { chat, cleanReplyText, type ChatMsg, type ToolCall } from "./ai";
import { buildSystemPrompt, type ModeKey, type ModelKey, pickSmartModel } from "./personality";
import { runTool, toolDefs, DEFAULT_TOOL_NAMES, type ToolCtx } from "./tools";
import { col, get, insert, list, update, setSetting, getSetting } from "./store";
import { getAutoApprove, getProfile } from "./settings";
import { findLearned, getLearning, learningNote } from "./feedback";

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
  /** True when a liked (thumbs up) answer was reused without calling a model. */
  learned?: boolean;
  /** What the model was thinking while it worked (reasoning text). */
  thinking?: string;
}

/** Live events sent while a bot turn runs (used by the streaming chat API). */
export type AgentEvent =
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  | { type: "tool"; index: number; tool: string; args: string }
  | { type: "result"; index: number; tool: string; result: string };

/** Short honest reply when the model made tool calls but wrote no words. */
function fallbackReply(steps: RunResult["steps"]): string {
  const names = [...new Set(steps.map((s) => s.tool))];
  if (!names.length) return "…i ran out of steps. ask me again, shorter.";
  return `ran ${names.join(", ")}. i didn't write anything with it, my bad — check the tool calls above.`;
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

export async function runBot(botId: string, userText: string, opts: { userId: string; maxSteps?: number; modeOverride?: ModeKey; modelOverride?: ModelKey; save?: boolean; onEvent?: (ev: AgentEvent) => void; signal?: AbortSignal }): Promise<RunResult> {
  const userId = opts.userId;
  const emit = opts.onEvent;
  const bots = col(userId, "bots");
  const bot = (await get(bots, botId)) as BotDoc | null;
  if (!bot) throw new Error("bot not found");
  const maxSteps = opts.maxSteps ?? 5;
  // The discord tool is always on so existing bots get the website <-> Discord bridge too.
  const allow = [...new Set([...(bot.tools?.length ? bot.tools : [...DEFAULT_TOOL_NAMES]), "discord"])];
  const [mem, ghSetting, autoApprove, profile, learning] = await Promise.all([
    getSetting<any>(userId, "memory:owner", null),
    getSetting<any>(userId, "github", null),
    getAutoApprove(userId),
    getProfile(userId),
    getLearning(userId),
  ]);
  const facts: string[] = Array.isArray(mem?.facts) ? mem.facts : [];
  const gh = ghSetting;
  const aiName = profile.aiName || bot.name;
  const nameLine =
    `Your name is ${aiName}. Stay in character as Chromed, but this is your name for the team.` +
    (profile.callUser ? ` Call the user "${profile.callUser}" — that is the name they chose for you to call them.` : "");
  const learnNote = learningNote(learning);

  const system = buildSystemPrompt({
    name: bot.name,
    mode: opts.modeOverride || bot.mode,
    model: bot.model,
    customPrompt: bot.customPrompt,
    facts,
    repo: gh?.accessToken && bot.repo ? [bot.repo, bot.branch].filter(Boolean).join(" @") : undefined,
    email: process.env.EMAIL_INBOUND_ADDRESS || undefined,
    extra: [
      nameLine,
      learnNote,
      "You can control the user's Spotify with the spotify tool (status, play, pause, next, previous, play_query, search) when it is connected.",
      "The user's Discord bot is connected through the discord tool as their linked Discord account. If they share a Discord invite link (like \"hey, check out https://discord.gg/...\") or ask you to look at a server, call discord with action 'check' and the invite. The bot must already be in that server. If check says bot_in_server is false, give the user the add_bot_url so they can add the bot, then ask them to try again. Use 'overview', 'channels', 'roles', 'members', 'read_messages' or 'my_servers' to look around. After you look at a server, follow-up orders like \"now make a channel called bot-test\" use that same server automatically, so you can leave invite/server out. Use the server change actions (send_message, create_channel, edit_channel, move_channel, delete_channel, set_channel_permissions, create_role, edit_role, delete_role, assign_role, moderate_member, set_nickname, edit_server, create_invite, create_thread, purge_messages) only when the user asks for that change; they run only when the linked account is an administrator or the owner of that server. If a result says not_admin, tell the user they need the Administrator role in that server.",
      "To message someone on Discord (for example \"dm me and say hi\"), use the discord tool with action 'dm' and target 'me', and write a natural human message in message: short, casual, in character. If a result has ok:false, tell the user the message it gives. Never claim a Discord action worked unless the result says ok:true.",
      "When you use a tool, never paste raw JSON to the user. Summarize in your own voice.",
      "Always write a short message to the user in the same turn as your tool calls: one casual sentence in your own voice about what you are about to do or what you just found. Never send a turn with only tool calls and no words.",
      "Make tool calls only through the real tool call system. Never type fake tool tags like <tool_call>, <tool call>, <tool arg cmd> or raw JSON tool objects in your reply text. If you feel the urge to write a tag, call the tool instead.",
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
  let thinking = "";

  // A previous thumbs up on the exact same prompt: reuse the liked answer (faster, fewer tokens).
  const learnedHit = !opts.modeOverride && !opts.modelOverride ? findLearned(learning, userText, bot.id) : null;
  let usedLearned = false;
  if (learnedHit) {
    reply = learnedHit.reply;
    model = "learned";
    provider = "feedback";
    usedLearned = true;
  }

  try {
    for (let i = 0; !usedLearned && i <= maxSteps; i++) {
      const lastTry = i === maxSteps;
      // On the last step, stop offering tools so the model has to answer in text.
      const r = await chat(modelKey, messages, {
        temperature: (opts.modeOverride || bot.mode) === "insane" ? 0.9 : 0.75,
        maxTokens: 1500,
        tools: lastTry ? undefined : tools,
        signal: opts.signal,
        stream: emit
          ? {
              onReasoning: (d) => {
                thinking += d;
                emit({ type: "thinking", delta: d });
              },
              onContent: (d) => emit({ type: "text", delta: d }),
            }
          : undefined,
      });
      model = r.model;
      provider = r.provider;
      if (r.reasoning && !emit) thinking += (thinking ? "\n" : "") + r.reasoning;
      if (!r.tool_calls.length) {
        reply = cleanReplyText(r.content);
        break;
      }
      messages.push({ role: "assistant", content: r.content || null, tool_calls: r.tool_calls });
      for (const tc of r.tool_calls.slice(0, 4)) {
        const name = tc.function?.name || "tool";
        const rawArgs = tc.function?.arguments || "{}";
        const index = steps.length;
        emit?.({ type: "tool", index, tool: name, args: rawArgs.slice(0, 2000) });
        const result = await runTool(name, rawArgs, ctx);
        if (name === "generate_image") {
          try {
            const u = JSON.parse(result).url;
            if (u) images.push(u);
          } catch {}
        }
        steps.push({ tool: name, args: rawArgs.slice(0, 400), result: result.slice(0, 600) });
        emit?.({ type: "result", index, tool: name, result: result.slice(0, 600) });
        messages.push({ role: "tool", tool_call_id: tc.id, content: result });
      }
    }
    reply = cleanReplyText(reply);
    if (!reply) reply = fallbackReply(steps);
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

  return { bot, reply, steps, images, model, provider, error, learned: usedLearned, thinking: thinking.trim() || undefined };
}
