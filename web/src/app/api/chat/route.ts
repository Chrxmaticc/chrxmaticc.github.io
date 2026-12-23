import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { runBot, ensureStarterBot, type AgentEvent } from "@/lib/agent";
import { getSetting, get, col } from "@/lib/store";
import { isEffortKey } from "@/lib/effort";

export const dynamic = "force-dynamic";
// Up to 300s so High and Ultracode can work longer (Vercel Fluid compute allows 300s).
export const maxDuration = 300;

/**
 * Chat with a bot.
 * Body: { botId?, prompt, mode?, model?, effort?, stream? }
 * With stream:true the reply is sent as server-sent events:
 *   { type: "thinking", delta }        what the model is thinking right now
 *   { type: "text", delta }            reply text as it is written
 *   { type: "tool", index, tool, args } a tool call is starting
 *   { type: "result", index, tool, result } that tool call finished
 *   { type: "done", reply, steps, images, model, provider, thinking, bot }
 *   { type: "error", message }
 */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { botId, prompt, mode, model, effort, stream, history } = await body<{ botId?: string; prompt?: string; mode?: string; model?: string; effort?: string; stream?: boolean; history?: { kind?: string; text?: string }[] }>(req);
  const effortKey = isEffortKey(effort) ? effort : undefined;
  const text = String(prompt || "").trim();
  // Recent messages from the open saved chat, so a resumed chat keeps its context.
  const past = Array.isArray(history)
    ? history
        .filter((m) => m && (m.kind === "user" || m.kind === "bot") && String(m.text || "").trim())
        .slice(-24)
        .map((m) => ({ role: m.kind === "user" ? ("user" as const) : ("assistant" as const), content: String(m.text).slice(0, 6000) }))
    : undefined;
  if (!text) return bad("empty prompt");
  if (text.length > 30000) return bad("prompt too long (30000 max, with attached files)");
  try {
    const bots = col(uid, "bots");
    const wanted = botId || (await getSetting(uid, "activeBot", ""));
    const hit = wanted ? await get(bots, wanted) : null;
    // If the id is stale or no bot is picked, use the active/first bot (or make one).
    const bot = hit ? hit : await ensureStarterBot(uid);

    if (stream) {
      const enc = new TextEncoder();
      const rs = new ReadableStream<Uint8Array>({
        async start(controller) {
          let closed = false;
          const send = (ev: AgentEvent | Record<string, unknown>) => {
            if (closed) return;
            try {
              controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
            } catch {
              closed = true;
            }
          };
          try {
            const r = await runBot(bot.id, text, {
              userId: uid,
              modeOverride: (mode || undefined) as any,
              modelOverride: (model || undefined) as any,
              effort: effortKey,
              history: past,
              signal: req.signal,
              onEvent: (ev) => send(ev),
            });
            send({
              type: "done",
              reply: r.reply,
              steps: r.steps,
              edits: r.edits || [],
              images: r.images,
              model: r.model,
              provider: r.provider,
              learned: Boolean(r.learned),
              thinking: r.thinking || "",
              bot: { id: r.bot.id, name: r.bot.name },
            });
          } catch (e: any) {
            send({ type: "error", message: String(e?.message || "chat failed") });
          } finally {
            closed = true;
            try {
              controller.close();
            } catch {}
          }
        },
      });
      return new Response(rs, {
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        },
      });
    }

    const r = await runBot(bot.id, text, {
      userId: uid,
      modeOverride: (mode || undefined) as any,
      modelOverride: (model || undefined) as any,
      effort: effortKey,
      history: past,
    });
    return ok({ reply: r.reply, steps: r.steps, edits: r.edits || [], images: r.images, model: r.model, provider: r.provider, learned: Boolean(r.learned), thinking: r.thinking || "", bot: { id: r.bot.id, name: r.bot.name } });
  } catch (e: any) {
    const msg = String(e?.message || "chat failed");
    if (msg === "bot not found") return bad("bot not found — make a bot first", 404);
    return bad(msg, 500);
  }
}
