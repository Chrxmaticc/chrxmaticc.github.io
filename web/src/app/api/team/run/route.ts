import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { runTeam, teamAll } from "@/lib/team";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { prompt, strategy } = await body<{ prompt?: string; strategy?: "team" | "parallel" }>(req);
  const text = String(prompt || "").trim();
  if (!text) return bad("empty prompt");
  if (text.length > 30000) return bad("prompt too long (30000 max, with attached files)");

  if (strategy === "team") {
    const r = await teamAll(uid, text);
    return ok({
      final: r.final,
      plan: r.plan,
      results: r.results.map((x) => ({ botId: x.bot?.id, name: x.bot?.name, reply: x.reply, images: x.images, steps: x.steps, model: x.model, provider: x.provider, error: x.error })),
    });
  }
  const results = await runTeam(uid, text);
  return ok({
    results: results.map((x) => ({ botId: x.bot?.id, name: x.bot?.name, reply: x.reply, images: x.images, steps: x.steps, model: x.model, provider: x.provider, error: x.error })),
  });
}
