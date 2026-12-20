import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { runBot, ensureStarterBot } from "@/lib/agent";
import { getSetting, get, col } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { botId, prompt, mode, model } = await body<{ botId?: string; prompt?: string; mode?: string; model?: string }>(req);
  const text = String(prompt || "").trim();
  if (!text) return bad("empty prompt");
  if (text.length > 30000) return bad("prompt too long (30000 max, with attached files)");
  try {
    const bots = col(uid, "bots");
    const wanted = botId || (await getSetting(uid, "activeBot", ""));
    const hit = wanted ? await get(bots, wanted) : null;
    // If the id is stale or no bot is picked, use the active/first bot (or make one).
    const bot = hit ? hit : await ensureStarterBot(uid);
    const r = await runBot(bot.id, text, {
      userId: uid,
      modeOverride: (mode || undefined) as any,
      modelOverride: (model || undefined) as any,
    });
    return ok({ reply: r.reply, steps: r.steps, images: r.images, model: r.model, provider: r.provider, learned: Boolean(r.learned), bot: { id: r.bot.id, name: r.bot.name } });
  } catch (e: any) {
    const msg = String(e?.message || "chat failed");
    if (msg === "bot not found") return bad("bot not found — make a bot first", 404);
    return bad(msg, 500);
  }
}
