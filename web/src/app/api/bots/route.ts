import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { list, insert, get, update, remove, setSetting, getSetting, col } from "@/lib/store";
import { ALL_TOOL_NAMES } from "@/lib/tools";
import { ensureStarterBot } from "@/lib/agent";

export const dynamic = "force-dynamic";

// clone_website and find_site_repo live in their own modules but are always available to bots.
const ALLOWED_TOOLS = [...ALL_TOOL_NAMES, "clone_website", "find_site_repo"];

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  // Don't ship full chat history to the list.
  const bots = (await list(col(uid, "bots"), 100))
    .filter((b: any) => !b.temp)
    .map(({ history, ...rest }) => ({ ...rest, history: undefined }));
  const activeBot = await getSetting(uid, "activeBot", "");
  return ok({ bots, activeBot, toolNames: ALLOWED_TOOLS });
}

export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const b = await body<any>(req);
  const name = String(b.name || "").trim().slice(0, 40);
  if (!name) return bad("give the bot a name");
  const tools = Array.isArray(b.tools) ? b.tools.filter((t: string) => ALLOWED_TOOLS.includes(t)) : [];
  const bot = await insert(col(uid, "bots"), {
    name,
    mode: b.mode || "insane",
    model: b.model || "auto",
    customPrompt: String(b.customPrompt || "").slice(0, 4000),
    repo: String(b.repo || "").slice(0, 120),
    branch: String(b.branch || "").slice(0, 80),
    tools,
    emailTo: String(b.emailTo || "").slice(0, 200),
    schedule: ["hourly", "daily", "weekly"].includes(b.schedule) ? b.schedule : "",
    instruction: String(b.instruction || "").slice(0, 1000),
    enabled: b.enabled !== false,
    history: [],
  });
  if (!(await getSetting(uid, "activeBot", ""))) await setSetting(uid, "activeBot", bot.id);
  return ok({ bot: { ...bot, history: undefined } });
}

export async function PATCH(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const b = await body<any>(req);
  if (b.activeBot) {
    if (!(await get(col(uid, "bots"), b.activeBot))) return bad("bot not found", 404);
    await setSetting(uid, "activeBot", b.activeBot);
    return ok({ activeBot: b.activeBot });
  }
  if (!b.id) return bad("missing bot id");
  if (b.tools) b.tools = b.tools.filter((t: string) => ALLOWED_TOOLS.includes(t));
  if (b.action === "clearHistory") {
    const bot = await update(col(uid, "bots"), b.id, { history: [], lastReply: "", lastSteps: [] });
    return ok({ bot: bot ? { ...bot, history: undefined } : null });
  }
  const patch: any = {};
  for (const k of ["name", "mode", "model", "customPrompt", "repo", "branch", "tools", "emailTo", "schedule", "instruction", "enabled"]) {
    if (b[k] !== undefined) patch[k] = b[k];
  }
  const bot = await update(col(uid, "bots"), b.id, patch);
  if (!bot) return bad("bot not found", 404);
  return ok({ bot: { ...bot, history: undefined } });
}

export async function DELETE(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { id } = await body<{ id?: string }>(req);
  if (!id) return bad("missing bot id");
  await remove(col(uid, "bots"), id);
  if ((await getSetting(uid, "activeBot", "")) === id) {
    const next = (await list(col(uid, "bots"), 1))[0];
    await setSetting(uid, "activeBot", next?.id || "");
  }
  return ok({ ok: true });
}

/** Make sure the account has at least one bot (used after signup). */
export async function PUT() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const bot = await ensureStarterBot(a.userId);
  return ok({ bot: { ...bot, history: undefined } });
}
