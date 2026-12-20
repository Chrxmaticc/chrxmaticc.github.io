import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { recordFeedback } from "@/lib/feedback";

export const dynamic = "force-dynamic";

/** Thumbs up / thumbs down on a bot reply. Body: { botId?, botName?, prompt, reply, rating: "up" | "down", comment?, model? } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{
    botId?: string;
    botName?: string;
    prompt?: string;
    reply?: string;
    rating?: string;
    comment?: string;
    model?: string;
  }>(req);
  const rating = b.rating === "down" ? "down" : b.rating === "up" ? "up" : "";
  if (!rating) return bad("rating must be up or down");
  const prompt = String(b.prompt || "").trim();
  const reply = String(b.reply || "").trim();
  if (!prompt || !reply) return bad("missing prompt or reply");
  if (rating === "down" && !String(b.comment || "").trim()) {
    return bad("write what was wrong so the AI can learn from it");
  }
  const doc = await recordFeedback(a.userId, a.user.email, {
    botId: b.botId,
    botName: b.botName,
    prompt,
    reply,
    rating,
    comment: b.comment,
    model: b.model,
  });
  return ok({ ok: true, id: doc.id, rating: doc.rating });
}
